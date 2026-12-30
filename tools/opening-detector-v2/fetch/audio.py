"""Audio extraction + on-disk caching.

ffmpeg pulls mono PCM at SAMPLE_RATE. We cache the raw float32 samples as .npy
keyed by (source path, mtime, sample_rate) so a library of hundreds of episodes
is never re-decoded needlessly (spec: never recompute uselessly).
"""

from __future__ import annotations

import hashlib
import os
import re
import subprocess
from pathlib import Path

import numpy as np

from . import SAMPLE_RATE
from .errors import ProcessKilled, killed_by_os
from .megaplay import is_megaplay, materialize_window, playlist_duration
from .hls_cache import audio_hint, local_mp4, local_window, playlist_duration as hls_playlist_duration

# ashowinfo prints one `pts_time:<abs seconds>` per audio frame to stderr; with
# -copyts these are ABSOLUTE episode timestamps. We only need the first (the pts
# of output sample 0) to anchor the window on the shared absolute clock.
_ASHOWINFO_PTS_RE = re.compile(rb"pts_time:([\d.]+)")

# WALL-CLOCK CEILING on every ffmpeg/ffprobe call. Without one, a CDN that stops
# answering mid-segment hangs ffmpeg forever and `subprocess.run` waits with it —
# no exception, no log, no retry. That is not theoretical: the 2026-08-06 audit
# lot froze on a cold title with three live ffmpeg processes and the Python
# parent flat at +0.5 s CPU over 7 minutes, and had to be killed by hand. One
# stalled segment suspends the WHOLE batch, not just its episode, so on a
# multi-day backfill it is a near-certainty.
#
# The value is a ceiling, not a budget: a legitimate 300 s window decode over
# HLS measured at most ~94 s on the slowest host, so 480 s only ever fires on a
# genuine stall. Override with OPED_FFMPEG_TIMEOUT for a slow link.
FFMPEG_TIMEOUT_S = float(os.environ.get("OPED_FFMPEG_TIMEOUT", "480"))
# ffprobe on a LOCAL file — no network, so anything beyond a few seconds is a
# broken file, not a slow one.
FFPROBE_TIMEOUT_S = float(os.environ.get("OPED_FFPROBE_TIMEOUT", "60"))


def _run(cmd, *, timeout, what, text=False):
    """`subprocess.run` that cannot hang.

    A timeout is reported as RuntimeError — the same type an ffmpeg non-zero
    exit already raises here — so every existing caller treats a stalled host
    exactly like a failed one: the host is dropped, the episode keeps its other
    hosts, and the batch moves on instead of stopping dead.

    Cette tolérance a exactement UNE exception, et c'est le point de passage
    unique de tous les ffmpeg/ffprobe, donc elle vit ici : un ffmpeg TUÉ par le
    système n'est pas un hôte défaillant (voir `errors.ProcessKilled`). Le
    traiter comme tel enregistrerait une absence de générique là où il n'y a
    qu'une machine qui s'éteint — et cette ligne-là, une fois en base, ne se
    distingue plus d'une vraie.
    """
    try:
        proc = subprocess.run(cmd, capture_output=True, text=text, timeout=timeout)
    except subprocess.TimeoutExpired:
        raise RuntimeError(
            f"ffmpeg timeout after {timeout:.0f}s for {what!r} — host stalled, "
            f"skipping (see FFMPEG_TIMEOUT_S)"
        ) from None
    if killed_by_os(proc.returncode):
        raise ProcessKilled(
            f"ffmpeg tue par le systeme (rc={proc.returncode} / "
            f"0x{proc.returncode & 0xFFFFFFFF:08X}) sur {what!r} — "
            f"l'environnement s'eteint, ce n'est PAS un echec de l'hote"
        )
    return proc

# ffmpeg EXITS 0 after a partially-failed HTTP read: it reports the failure on
# stderr, fills what it could not fetch, and still writes a full-length stream.
# Checking only the return code and a non-empty buffer therefore accepts a
# degraded decode — which is then fingerprinted and CACHED, freezing the damage
# for every later run.
#
# Measured on charlotte ep2 / vidmoly-va: the cached 299.5 s window carried
# 19482 hashes against 23828 for a clean decode of the SAME window, and matched
# the OP at 563 votes / 42.5 s instead of 3501 votes / 33.1 s. Both decodes
# reported the full duration, so a length check cannot catch this — the audio
# was complete in extent and damaged in content. The host was dropped from the
# consensus and the failure looked like "vidmoly-va can't detect this episode".
#
# Raising instead of caching means the next run simply retries, exactly as
# theme_bank does for a truncated native reference decode. Deliberately narrow:
# only transport/decode failures, never the ordinary warnings ffmpeg prints on
# healthy streams.
_DECODE_ERROR_RE = re.compile(
    rb"Error in the pull function"
    rb"|Invalid data found when processing input"
    rb"|error while decoding"
    rb"|Connection reset|Broken pipe|Input/output error"
    rb"|Server returned 4|Server returned 5"
    rb"|Failed to (?:read|open)",
    re.IGNORECASE,
)


def _reject_degraded(stderr: bytes, src: str, what: str, *,
                     local_covered: bool = False, seconds: float = 0.0) -> None:
    """Raise when ffmpeg logged a transport/decode failure despite exiting 0.

    `local_covered` : la source est une fenetre LOCALE (oped/hls_cache) et le
    decodage couvre toute la fenetre demandee. Aucune erreur de TRANSPORT n'y
    est possible ; reste l'artefact connu d'une recherche `-ss` dans un .ts
    concatene, ou le premier paquet AAC apres le point de recherche est tronque
    (« Reserved bit set » -> « Invalid data found », UN paquet — mesure le
    28/09 sur JJK ep3 vidmoly-va, ou il faisait perdre l'ED entier). On en
    tolere 2 au plus ; un segment reellement corrompu en produit en serie et
    reste rejete.
    """
    hits = _DECODE_ERROR_RE.findall(stderr or b"")
    if not hits:
        return
    # Pas plus de 2, meme sur une longue fenetre : un paquet refuse emporte
    # jusqu'a 0,3 s de son et DECALE toute la suite d'autant (Mob Psycho 100 VF
    # ep8, ansembed : 3 paquets, 1 s en moins sur 180 s). Des bornes posees sur
    # ce son seraient fausses d'autant ; mieux vaut une panne, a reprendre le
    # jour ou le decodage comblera ces trous (aresample async=1, a valider).
    if local_covered and len(hits) <= 2:
        return
    hit = _DECODE_ERROR_RE.search(stderr or b"")
    err = stderr.decode("utf-8", "replace").strip()
    raise RuntimeError(
        f"ffmpeg exited 0 but reported a decode/transport failure for {src!r} "
        f"({what}) — refusing to cache a degraded decode. "
        f"Trigger: {hit.group(0).decode('utf-8', 'replace')!r}\nstderr:\n{err[-800:]}"
    )


def _cache_key(src: Path, sample_rate: int) -> str:
    st = src.stat()
    raw = f"{src.resolve()}|{st.st_size}|{int(st.st_mtime)}|{sample_rate}"
    return hashlib.sha1(raw.encode("utf-8")).hexdigest()[:16]


def load_audio(
    src: str | Path,
    *,
    sample_rate: int = SAMPLE_RATE,
    cache_dir: str | Path = "cache/audio",
    cache_key: str | None = None,
    referer: str | None = None,
    window: tuple[float | None, float | None] | None = None,
) -> np.ndarray:
    """Return mono float32 samples in [-1, 1], cached on disk.

    `src` may be a local file OR any URL ffmpeg can read (http/m3u8) — that is
    how the real-episode adapter feeds streamed audio in without downloading
    video.

    `window=(start_s, dur_s)` decodes ONLY that slice via ffmpeg input seeking
    (`-ss`/`-t` BEFORE `-i`), so for a streamed URL ffmpeg issues an HTTP Range
    request (mp4) or fetches only the covering HLS segments (m3u8) — it does NOT
    pull the whole ~24 min episode. This is the main speedup for OP/ED: the OP
    lives in the first minutes and the ED in the last, so two short windows
    replace a full-episode download. `start_s=None` means from the start;
    `start_s<0` seeks from END-OF-FILE (`-sseof`), ideal for the ED window.
    `dur_s=None` means "to the end". Input seeking is coarse (nearest keyframe),
    but the offset-histogram matcher recovers the absolute alignment anyway, so
    the residual seek error does not hurt precision.

    Caching:
      - local file -> keyed by path+size+mtime automatically.
      - URL        -> NOT cacheable by URL (signed tokens rotate), so pass an
        explicit stable `cache_key` (e.g. "snk/s1/vostfr/ep1"). Without one,
        URL audio is decoded fresh every call (the slow path).
      - a `window` is folded into the cache filename, so the OP window and the
        ED window of the same episode cache independently and never collide.
    """
    src = Path(src) if "://" not in str(src) else src
    is_url = not isinstance(src, Path)

    win_tag = ""
    if window is not None:
        start_s, dur_s = window
        win_tag = f".w{'' if start_s is None else round(start_s, 1)}_{'' if dur_s is None else round(dur_s, 1)}"

    cache_file = None
    if cache_key is not None:
        safe = cache_key.replace("/", "__").replace("\\", "__")
        cache_dir = Path(cache_dir)
        cache_dir.mkdir(parents=True, exist_ok=True)
        cache_file = cache_dir / f"{safe}{win_tag}.{sample_rate}.npy"
    elif not is_url:
        cache_dir = Path(cache_dir)
        cache_dir.mkdir(parents=True, exist_ok=True)
        cache_file = cache_dir / f"{_cache_key(src, sample_rate)}{win_tag}.npy"

    if cache_file is not None and cache_file.exists():
        return np.load(cache_file)

    samples = _ffmpeg_decode(str(src), sample_rate, referer=referer, window=window)

    if cache_file is not None:
        np.save(cache_file, samples)
    return samples


# Un saut (`-ss`) qui tombe mal fait refuser les paquets AAC qui suivent : le
# son commence alors ~1 s apres le point demande et la fenetre est refusee
# (Mob Psycho 100 VF ep8, ansembed : 3 paquets, debut a 10,20 au lieu de 9,24 ;
# ~7 % des fenetres d'ansembed et vidmoly-va la nuit du 03/10/2026). Le reste
# du son est intact et bien date. On redecode donc depuis RETRY_LEAD_S plus tot
# et on retire l'avance a l'echantillon, sur le temps absolu du premier.
# (Decoder sans saut puis decouper a ete essaye : megaplay perdait tous ses
# generiques et ansembed se decalait de 32 ms par rapport a la page validee.)
RETRY_LEAD_S = 5.0


def decode_audio_abs(
    src: str,
    start_abs: float,
    dur: float | None = None,
    *,
    sample_rate: int = SAMPLE_RATE,
    referer: str | None = None,
) -> tuple[np.ndarray, float]:
    """Voir `_decode_audio_abs`, avec un second essai plus tot en cas de refus."""
    try:
        return _decode_audio_abs(src, start_abs, dur, sample_rate=sample_rate, referer=referer)
    except RuntimeError as exc:
        if "decode/transport failure" not in str(exc) or start_abs < 0.5:
            raise
        lead = min(RETRY_LEAD_S, start_abs)
        samples, a0 = _decode_audio_abs(src, start_abs - lead, None if dur is None else dur + lead,
                                        sample_rate=sample_rate, referer=referer)
        if a0 > start_abs + 1.0:
            raise
        i = max(0, int(round((start_abs - a0) * sample_rate)))
        return samples[i:], a0 + i / sample_rate


def _decode_audio_abs(
    src: str,
    start_abs: float,
    dur: float | None = None,
    *,
    sample_rate: int = SAMPLE_RATE,
    referer: str | None = None,
) -> tuple[np.ndarray, float]:
    """Decode `[start_abs, start_abs+dur]` (or to EOF when `dur` is None) with
    ABSOLUTE timestamps, returning `(mono float32 samples, abs_start)`.

    `abs_start` is the true absolute episode time (seconds) of output sample 0.
    A keyframe/segment seek rounds `start_abs` (megaplay landed at 1260.0 for a
    requested 1254.99), so we recover the realized start from `ashowinfo` rather
    than trusting the requested value. `-copyts` keeps the muxer from rebasing
    timestamps to zero, so those pts are absolute.

    This is the audio half of the shared-clock foundation: the video decoder
    (`video_fingerprint.keyframe_hashes_abs`) uses the same `-copyts` + absolute
    `-ss`, so both timelines share one clock and
    `theme_t0_abs = abs_start + q_start_seconds` is directly comparable to the
    video match's absolute offset — no `-sseof` anchor guessing, no A/V drift.

    Megaplay's segments are PNG-decoy-wrapped, so ffmpeg reads its raw HLS as a
    lone `Video: png` stream with no audio and `-vn` yields 0 bytes. For megaplay
    we first materialise the window as a local, de-PNG'd .ts (see `oped.megaplay`)
    which keeps the same absolute PTS — the `-copyts -ss/-to` below then work on
    it unchanged, so the shared-clock contract still holds.
    """
    seek = start_abs
    remote_src = src
    # Tout HLS se lit desormais depuis une fenetre LOCALE (segments paralleles,
    # rendu le plus leger, cache par segment — cf. oped/hls_cache.py) ; megaplay
    # y passe aussi (deballage PNG inclus). Son ancien chemin reste en repli.
    local = local_window(src, start_abs, dur, referer=referer, want="audio") or local_mp4(src, referer=referer)
    if local is None and is_megaplay(src, referer):
        local = materialize_window(src, start_abs, dur, referer=referer)
    if local is None and audio_hint(src)[1]:
        # Maitre multi-langue (anizone) : ffmpeg prendrait la piste par DEFAUT,
        # pas celle de la langue du lot. Mieux vaut rien qu'une autre langue.
        raise RuntimeError(f"piste son {audio_hint(src)[1]!r} introuvable dans {audio_hint(src)[0][:100]}")
    if local is not None:
        src = local
        referer = None  # local file: no HTTP headers, no HLS demuxer flags
        # ffmpeg's input `-ss` is RELATIVE to the container's start_time (it adds
        # ic->start_time to the seek target, and `-seek_timestamp 1` does not
        # override that for mpegts — measured). The materialised .ts starts at the
        # first picked segment's PTS (~start_abs − _LEAD_S), not at 0, so passing
        # the absolute time seeks to roughly TWICE it, lands past EOF and decodes
        # zero frames. This only ever bit windows late in the episode — the ED —
        # which is why an OP-window materialisation (file starting at ~0) looked
        # fine. `-copyts` still keeps the OUTPUT pts absolute, so `ashowinfo`
        # below reports the true absolute anchor and the shared clock holds.
        seek = max(0.0, start_abs - _container_start(src))

    cmd = ["ffmpeg", "-hide_banner", "-loglevel", "info"]
    cmd += _input_headers(src, referer)
    cmd += _hls_flags(src)
    # -copyts + absolute -ss (before -i) → range-limited fetch AND absolute pts.
    # Bound the end with -to (ABSOLUTE, before -i): with -copyts the timeline is
    # absolute, so `-t <dur>` is measured against it and truncates to ~nothing on
    # HLS (megaplay: `-t 113` yielded 2 frames). `-to <start+dur>` gives the full
    # window. None dur → decode to EOF.
    cmd += ["-copyts", "-ss", str(seek)]
    if dur is not None:
        cmd += ["-to", str(seek + dur)]
    cmd += ["-i", src]
    cmd += [
        "-vn",
        "-af", f"aresample={sample_rate},ashowinfo",  # ashowinfo → per-frame abs pts
        "-ac", "1",
        "-ar", str(sample_rate),
        "-f", "f32le",
        "-",
    ]
    proc = _run(cmd, timeout=FFMPEG_TIMEOUT_S, what=src)
    if proc.returncode != 0:
        err = proc.stderr.decode("utf-8", "replace").strip()
        raise RuntimeError(f"ffmpeg (abs) failed for {src!r}:\n{err}")
    samples = np.frombuffer(proc.stdout, dtype="<f4").copy()
    if samples.size == 0:
        err = proc.stderr.decode("utf-8", "replace").strip()
        raise RuntimeError(
            f"ffmpeg returned 0 bytes of audio for {src!r} "
            f"(start_abs={start_abs}, dur={dur}). stderr:\n{err}"
        )
    m = _ASHOWINFO_PTS_RE.search(proc.stderr)
    abs_start = float(m.group(1)) if m else float(start_abs)
    covered = False
    if local is not None:
        # La fenetre peut deborder la fin de l'episode (fenetre ED) : on attend
        # alors la fin du FLUX, lue dans la playlist deja chargee (sans reseau).
        stream_end = hls_playlist_duration(remote_src, referer=None) if not is_megaplay(remote_src) else None
        want_end = start_abs + dur if dur is not None else stream_end
        if want_end is not None and stream_end:
            want_end = min(want_end, stream_end)
        # Jusqu'a la fin du flux, la piste son peut s'arreter avant la duree
        # annoncee par la playlist (Mob Psycho 100 VF, ansembed : 1,9 s plus
        # tot, et l'ED de 8 episodes sur 12 partait en panne). 3 s de marge la ;
        # un dernier segment manquant (10 a 20 s) reste refuse.
        # Piste son nettement plus courte que l'image (Silent Voice ansembed :
        # 22 s) : sa fin a elle fait foi, si l'IMAGE va bien au bout — sinon
        # c'est un segment qui manque.
        if want_end is not None and stream_end and want_end >= stream_end - 0.01:
            image, son = _track_end(src, "v:0"), _track_end(src, "a:0")
            if image and son and image >= stream_end - 3.0 and son < want_end:
                want_end = son
        slack = 3.0 if want_end is not None and stream_end and want_end >= stream_end - 0.01 else 1.0
        covered = (
            abs_start <= start_abs + 1.0
            and (want_end is None or abs_start + samples.size / sample_rate >= want_end - slack)
        )
    _reject_degraded(proc.stderr, str(src), f"start_abs={start_abs}, dur={dur}",
                     local_covered=covered, seconds=samples.size / sample_rate)
    return samples, abs_start


def _track_end(path: str, track: str) -> float | None:
    """Fin (PTS) d'une piste d'un fichier local, ou None."""
    try:
        out = subprocess.run(
            ["ffprobe", "-v", "error", "-select_streams", track, "-show_entries", "stream=start_time,duration",
             "-of", "csv=p=0", str(path)], capture_output=True, text=True, timeout=60).stdout.split()[0]
        a, b = (float(x) for x in out.strip(",").split(",")[:2])
        return a + b
    except (IndexError, ValueError, OSError, subprocess.SubprocessError):
        return None


def _container_start(path: str) -> float:
    """First timestamp of a LOCAL container, in seconds (0.0 if unknown).

    Only used to turn an absolute seek into the relative one ffmpeg's `-ss`
    actually wants; the probe is local, so it costs no network.
    """
    out = _run(
        ["ffprobe", "-v", "error", "-show_entries", "format=start_time",
         "-of", "default=nk=1:nw=1", path],
        timeout=FFPROBE_TIMEOUT_S, what=path, text=True,
    )
    try:
        return float(out.stdout.strip())
    except ValueError:
        return 0.0


def _is_hls_url(src: str) -> bool:
    """True if `src` points at an HLS playlist (.m3u8), ignoring query params.

    The `-allowed_extensions` / `-allowed_segment_extensions` /
    `-extension_picky` flags below are private options of ffmpeg's HLS
    demuxer (`hls,applehttp`). They do not exist for other demuxers (e.g.
    plain MP4, as served by sendvid) and ffmpeg hard-errors with
    "Option ... not found" if you pass them for a non-HLS input. So they must
    only be added when the source is actually an .m3u8 — never unconditionally.
    """
    return ".m3u8" in src.split("?", 1)[0].lower()


def _is_http(src: str) -> bool:
    return src.lower().startswith(("http://", "https://"))


def _input_headers(src: str, referer: str | None) -> list[str]:
    """`-headers` flags for the input, empty unless it is fetched over http.

    `-headers` belongs to ffmpeg's http protocol. Passing it for a LOCAL input
    is not merely useless, it is fatal: ffmpeg resolves the option against the
    file protocol, finds nothing and aborts with "Option headers not found"
    before it ever opens the input. The megaplay path already worked around
    this by nulling `referer` by hand after materialising its local .ts; this
    generalises that rule to every local input, which a split episode also is
    (bridge/resolve.mjs writes a local .ffconcat whose entries are remote).
    Those entries are then fetched by the demuxer's own http contexts, and
    measured against Vidmoly they need no Referer: the token is IP-bound.
    """
    if not _is_http(src):
        return []
    # User-Agent de navigateur sur TOUT flux distant : le CDN de frembed
    # (free.finepulfe.xyz) repond 403 au `Lavf/…` de ffmpeg et 200 a un
    # navigateur — mesure le 28/09, c'est ce qui faisait echouer chaque
    # ffprobe frembed.
    flags = ["-user_agent", _BROWSER_UA]
    if referer:
        flags += ["-headers", f"Referer: {referer}\r\n"]
    return flags


_BROWSER_UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
               "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")


def _is_ffconcat(src: str) -> bool:
    """True for the concat list a split episode resolves to.

    See `_hls_flags` for why a split episode is fed through the concat demuxer
    rather than as one merged playlist.
    """
    return src.split("?", 1)[0].lower().endswith(".ffconcat")


def _hls_flags(src: str) -> list[str]:
    """Demuxer-specific input flags — empty for a plain file or MP4 URL.

    Two shapes need them, and their flag sets are mutually exclusive:

    HLS (.m3u8). The extension flags relax ffmpeg's segment allowlist (some
    hosts serve segments under decoy extensions).

    Concat list (.ffconcat). This is how a SPLIT episode arrives — one broadcast
    episode the host uploaded as two files (lib/multipartEpisodes.js), written
    by bridge/resolve.mjs. It is deliberately not a merged .m3u8: ffmpeg's HLS
    demuxer does not rebase timestamps across an `#EXT-X-DISCONTINUITY`, so on
    the real Re:Zero streams every seek past the junction (`-ss 1600`, `2000`,
    `2900`) decoded ZERO bytes, while the concat demuxer returned the full
    window at each. Passing the HLS flags here would be fatal, not merely
    useless — the concat demuxer aborts with "Option allowed_extensions not
    found" — hence the either/or.

    The protocol whitelist covers both: whenever the input is a LOCAL file
    whose entries are remote, ffmpeg defaults to `file,crypto,data` and refuses
    the http(s) URIs inside it. Remote inputs keep ffmpeg's own defaults — no
    behaviour change for any host that was already working.
    """
    if _is_ffconcat(src):
        return ["-f", "concat", "-safe", "0",
                "-protocol_whitelist", "file,crypto,data,http,https,tcp,tls"]
    if not _is_hls_url(src):
        return []
    flags = ["-allowed_extensions", "ALL", "-allowed_segment_extensions", "ALL",
             "-extension_picky", "0"]
    if not _is_http(src):
        flags += ["-protocol_whitelist", "file,crypto,data,http,https,tcp,tls"]
    return flags


def _ffmpeg_decode(
    src: str,
    sample_rate: int,
    referer: str | None = None,
    window: tuple[float | None, float | None] | None = None,
) -> np.ndarray:
    """Decode `src` to mono float32 PCM via ffmpeg, read from stdout.

    Some hosts (embed4me, megaplay's mewstream/zapora CDN) 403 the m3u8
    unless a Referer header is sent; pass it via `referer`. Sibnet's noip
    URLs need nothing.

    Some HLS hosts (megaplay's zapora CDN) serve real media segments under a
    disguised extension (e.g. `.jpg` for actual audio/video segments, an
    anti-scraping trick). ffmpeg's default segment-extension allowlist
    rejects those with "Invalid data found" unless we relax it — but that
    relaxation is HLS-only, see `_is_hls_url`.

    When `window=(start_s, dur_s)` is given, seek options go BEFORE `-i` so the
    seek happens at the demuxer/network layer (fast, range-limited download)
    rather than after full decode. A negative `start_s` uses `-sseof` to seek
    relative to end-of-file — the cheap way to grab just the ED tail.
    """
    # Megaplay's PNG-decoy segments have to be de-wrapped locally (see
    # oped/megaplay.py) — ffmpeg reads the raw HLS as a lone `Video: png` with no
    # audio and `-vn` then errors with "Output file does not contain any stream".
    # `_ffmpeg_decode_abs` already did this; THIS path did not, so every window
    # decode (which is the one detect_anime actually calls) lost megaplay
    # whenever its rotating CDN served wrapped segments — silently, as a
    # per-host fetch failure rather than a wrong result. Measured on
    # erased/ep3 via megap.norami.top while SnK's CDN happened to serve
    # unwrapped segments, which is why the host looked healthy.
    if window is not None and is_megaplay(src, referer):
        start_s, dur_s = window
        # A negative start is `-sseof`, resolvable only by the demuxer we are
        # bypassing — anchor it on the playlist's own EXTINF total instead.
        if start_s is None:
            start_abs = 0.0
        elif start_s < 0:
            start_abs = max(0.0, playlist_duration(src, referer=referer) + start_s)
        else:
            start_abs = float(start_s)
        samples, _abs = decode_audio_abs(
            src, start_abs, dur_s, sample_rate=sample_rate, referer=referer
        )
        return samples

    if audio_hint(src)[1]:
        raise RuntimeError("decodage ffmpeg direct impossible sur un maitre multi-langue (piste son non choisie)")
    cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error"]
    cmd += _input_headers(src, referer)
    cmd += _hls_flags(src)
    if window is not None:
        start_s, dur_s = window
        if start_s is not None:
            # Input seeking: placed before -i so ffmpeg range-requests / skips
            # segments instead of decoding from 0.
            cmd += (["-sseof", str(start_s)] if start_s < 0 else ["-ss", str(start_s)])
        cmd += ["-i", src]
        if dur_s is not None:
            cmd += ["-t", str(dur_s)]
    else:
        cmd += ["-i", src]
    cmd += [
        "-vn",                      # audio only — never touch video
        "-ac", "1",                 # mono
        "-ar", str(sample_rate),    # downsample
        "-f", "f32le",              # raw float32 little-endian to stdout
        "-",
    ]
    proc = _run(cmd, timeout=FFMPEG_TIMEOUT_S, what=src)
    if proc.returncode != 0:
        err = proc.stderr.decode("utf-8", "replace").strip()
        raise RuntimeError(f"ffmpeg failed for {src!r}:\n{err}")
    samples = np.frombuffer(proc.stdout, dtype="<f4").copy()
    if samples.size == 0:
        err = proc.stderr.decode("utf-8", "replace").strip()
        raise RuntimeError(
            f"ffmpeg returned 0 bytes of audio for {src!r} (window={window!r}) "
            f"— stream likely unreachable/empty for this segment. stderr:\n{err}"
        )
    _reject_degraded(proc.stderr, str(src), f"window={window!r}")
    return samples
