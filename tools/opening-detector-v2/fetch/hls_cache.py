"""Fenetres HLS materialisees en local : segments paralleles, en cache, au plus bas debit.

Pourquoi (mesure du 28/09/2026, JJK ep3 VOSTFR, vidmoly-va) : ffmpeg lit un
HLS distant segment par segment, sur le rendu le plus LOURD du maitre (1080p,
1,9 Mb/s). Une fenetre de 12 min a pris ~8 min. Les memes 36 segments en 480p,
8 a la fois : ~15 s. Et chaque fenetre etait retelechargee : la passe 0-300 s
suivant une passe 0-720 s repayait tout, faute de cache autre que par fenetre
exacte.

Ce module :
  1. lit le maitre et choisit le rendu au PLUS BAS debit — l'empreinte image
     travaille en 32x18 et l'audio a 11 kHz, le 1080p n'apporte rien ;
  2. telecharge les segments couvrant la fenetre EN PARALLELE, un fichier par
     segment, en cache disque : toute fenetre ulterieure (autre passe, audio vs
     image, re-run) ne telecharge que ce qui manque ;
  3. concatene les segments en un .ts local. La concatenation binaire garde les
     PTS d'origine, donc l'horloge absolue `-copyts` du detecteur ne bouge pas
     (meme principe que `oped.megaplay`, dont les segments sont deballes ici).

Il REFUSE (renvoie None, l'appelant retombe sur ffmpeg direct) tout ce qu'une
concatenation binaire trahirait : segments chiffres (EXT-X-KEY), segments fMP4
(EXT-X-MAP), plages d'octets (EXT-X-BYTERANGE), audio en rendu separe
(EXT-X-MEDIA TYPE=AUDIO avec URI — frembed et ses pistes fr/ja).
"""

from __future__ import annotations

import hashlib
import os
import re
import shutil
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path

try:
    import urllib3
except ImportError:  # repli : une connexion par requete, comme avant
    urllib3 = None

from .megaplay import depng, is_megaplay
from .stats import fetched

_UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
       "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
SEG_DIR = Path(os.environ.get("OPED_HLS_CACHE", "cache/hls"))
BUDGET_BYTES = int(float(os.environ.get("OPED_HLS_CACHE_GB", "40")) * 1024 ** 3)
# Telechargements simultanes PAR fenetre, et plafond global par domaine : le
# batch lance plusieurs hotes et episodes en parallele, et un CDN qui voit 40
# connexions d'une meme IP finit par couper.
WORKERS = int(os.environ.get("OPED_HLS_WORKERS", "8"))
_PER_DOMAIN = int(os.environ.get("OPED_HLS_PER_DOMAIN", "12"))
_domain_sems: dict[str, threading.BoundedSemaphore] = {}
_domain_lock = threading.Lock()
THROTTLE_RETRIES = 6
# Attentes patientes sur 502/503/504 (5+10+20+40 s), en plus des essais normaux.
GATEWAY_RETRIES = 4
_BW = re.compile(r"BANDWIDTH=(\d+)")


@dataclass
class _Playlist:
    key: str                                   # identite stable du rendu
    segments: list[tuple[str, float, float]]   # (url, debut, fin) cumules
    init: str | None = None                    # EXT-X-MAP (fMP4) : a mettre en tete
    ext: str = ".ts"
    # AES-128 (anizone, 01/12/2026) : (url de la cle, IV) par segment, None = en clair
    crypt: list[tuple[str, bytes] | None] | None = None


_playlists: dict[tuple[str, str], _Playlist | None] = {}
_pl_lock = threading.Lock()


# CDN de Vidmoly (ansembed, vidmoly-va) : vmpx.online, vmbox.space, vmeas.cloud,
# vmnow.online, vmwesa.online, vmcld.space... Mesure du 02/10/2026 sur
# prx-vi-a-1.vmpx.online : UNE connexion gardee ouverte debite 10 Mo/s sans
# faiblir, mais les connexions NOUVELLES sont lachees des qu'on en ouvre trop
# (ConnectTimeout, puis des minutes de penitence) : c'etait le cas quand chaque
# segment ouvrait la sienne. Gardees ouvertes, 1, 2, 4 ou 8 connexions passent
# sans un refus et remplissent la ligne (10 Mo/s). A 2, le lot entier faisait
# la queue derriere elles (34 fils en attente, 54 episodes/h sur Mob Psycho) :
# certains fichiers ne donnent que ~2 Mo/s par connexion. 8 pour toute la
# famille et tous les episodes en cours.
_VIDMOLY = re.compile(r"(^|\.)vm[a-z0-9]+\.(online|space|cloud|net|to)$")
_FAMILY_CAP = {"vidmoly": int(os.environ.get("OPED_VIDMOLY_CONNS", "8"))}


# Piste son voulue d'un maitre multi-langue (anizone, 01/12/2026) : le pont
# l'accroche en fragment, `…/master.m3u8#audio=fr`. Un fragment ne part jamais
# sur le reseau (urllib l'ote) ; ffmpeg/ffprobe, eux, recoivent l'URL sans lui.
_AUDIO_HINT = re.compile(r"#audio=([a-z]{2,3})$")


def audio_hint(url: str) -> tuple[str, str | None]:
    """(url sans l'indice, langue voulue ou None)."""
    m = _AUDIO_HINT.search(url or "")
    return (url[:m.start()], m.group(1)) if m else (url, None)


_LANG_ALIAS = {"fra": "fr", "fre": "fr", "jpn": "ja", "eng": "en"}


def _lang_short(v: str | None) -> str:
    x = (v or "").lower()
    return _LANG_ALIAS.get(x) or x.split("-")[0]


def _is_m3u8(url: str) -> bool:
    u = audio_hint(url)[0]
    return u.startswith("http") and u.lower().split("?", 1)[0].endswith(".m3u8")


def _family(url: str) -> str:
    host = urllib.parse.urlsplit(url).hostname or ""
    return "vidmoly" if _VIDMOLY.search(host) else host


def _sem(url: str) -> threading.BoundedSemaphore:
    fam = _family(url)
    with _domain_lock:
        if fam not in _domain_sems:
            _domain_sems[fam] = threading.BoundedSemaphore(_FAMILY_CAP.get(fam, _PER_DOMAIN))
        return _domain_sems[fam]


# Plafond de debit global, en Mo/s, lu dans un fichier (OPED_RATE_FILE) pour
# etre change sans arreter le lot : sans lui le lot sature la ligne de la
# maison jour et nuit. Fichier absent ou vide : pas de plafond.
_RATE_FILE = os.environ.get("OPED_RATE_FILE")
_rate_lock = threading.Lock()
_rate = {"read": 0.0, "mbps": 0.0, "next": 0.0}


def _pace(n: int) -> None:
    """Appele apres avoir recu n octets : dort ce qu'il faut pour tenir le plafond."""
    if not _RATE_FILE:
        return
    with _rate_lock:
        now = time.monotonic()
        if now - _rate["read"] > 30:
            _rate["read"] = now
            try:
                _rate["mbps"] = float(Path(_RATE_FILE).read_text().strip().replace(",", ".") or 0)
            except (OSError, ValueError):
                _rate["mbps"] = 0.0
        if _rate["mbps"] <= 0:
            return
        _rate["next"] = max(_rate["next"], now) + n / (_rate["mbps"] * 1e6)
        wait = _rate["next"] - now
    if wait > 0.05:
        time.sleep(min(wait, 30.0))


# Delai d'une requete. 60 s jusqu'au 02/10/2026 : le CDN d'ansembed
# (prx-vi-a-1.vmpx.online) laisse par moments une connexion sans reponse, et
# chaque segment perdu tenait alors un fil 60 s — un episode passait de 16 s a
# plus de 100. Un segment sain arrive en 1 a 3 s ; mieux vaut abandonner tot
# et reessayer une fois de plus.
FETCH_TIMEOUT_S = float(os.environ.get("OPED_HLS_TIMEOUT", "25"))
TOTAL_TIMEOUT_S = float(os.environ.get("OPED_HLS_TOTAL_TIMEOUT", "180"))
# Une connexion s'etablit en moins d'une demi-seconde, ou pas du tout : le CDN
# de Vidmoly lache une partie des demandes de connexion, meme a deux de front
# (02/10/2026 : 18 Mo en 10 a 30 s, le temps passe a attendre 10 s une
# connexion qui ne viendra pas). On renonce vite et on redemande, sans compter
# cela comme un essai du segment.
CONNECT_TIMEOUT_S = 4.0
CONNECT_RETRIES = 8


# Connexions REUTILISEES (keep-alive). Jusqu'au 02/10/2026 chaque segment
# ouvrait sa propre connexion TLS (urllib) : 55 a 260 connexions neuves par
# lecteur-episode. Le CDN d'ansembed et de vidmoly-va (vmpx.online) laissait
# passer trois episodes (12 s chacun) puis ne repondait plus aux nouvelles
# connexions pendant plus de dix minutes (WinError 10060) — un limiteur de
# connexions par IP, que le lecteur d'un navigateur ne declenche pas : lui
# garde quelques connexions ouvertes. Meme chose ici.
_pool = urllib3.PoolManager(num_pools=32, maxsize=16, block=False) if urllib3 else None


class _HTTPStatus(Exception):
    def __init__(self, code: int, retry_after: str | None):
        super().__init__(f"HTTP Error {code}")
        self.code, self.retry_after = code, retry_after


# GitHub seulement : AniZone lu par un vrai Chrome (fetch/anizone_relais.mjs).
_RELAIS = os.environ.get("OPED_ANIZONE_RELAIS", "")
_ANIZONE = re.compile(r"(^|\.)(anizone\.[a-z]+|[a-z0-9]+-cdn\.xyz)$")
RELAIS_TIMEOUT_S = 180.0  # un changement de sortie Tor prend une minute


def _par_relais(url: str) -> str:
    if not _RELAIS or not _ANIZONE.search(urllib.parse.urlsplit(url).hostname or ""):
        return url
    return f"{_RELAIS}/?u={urllib.parse.quote(url, safe='')}"


def _get(url: str, headers: dict) -> bytes:
    direct, url = url, _par_relais(url)
    attente = FETCH_TIMEOUT_S if url == direct else RELAIS_TIMEOUT_S
    if _pool is None:
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=attente) as r:
                return r.read()
        except urllib.error.HTTPError as exc:
            raise _HTTPStatus(exc.code, exc.headers.get("Retry-After")) from None
    r = _pool.request("GET", url, headers=headers, preload_content=False,
                      timeout=urllib3.Timeout(connect=CONNECT_TIMEOUT_S, read=attente),
                      retries=urllib3.util.Retry(total=None, connect=0, read=0, status=0, other=0, redirect=5,
                                                 raise_on_status=False),
                      # Une reponse coupee avant sa fin doit ECHOUER : urllib3 1.26
                      # la rendait telle quelle, et le segment tronque donnait un
                      # .ts que ffmpeg refusait ensuite (Mob Psycho 100 VF,
                      # ansembed, 02/10/2026 : 9 lecteurs-episodes en panne).
                      enforce_content_length=True)
    try:
        if r.status >= 400:
            raise _HTTPStatus(r.status, r.headers.get("Retry-After"))
        # Delai TOTAL : le delai de lecture ne vaut que entre deux paquets, et
        # un serveur qui egrene un octet toutes les 20 s tiendrait le fil sans fin.
        end, chunks = time.monotonic() + TOTAL_TIMEOUT_S, []
        for chunk in r.stream(1 << 16):
            chunks.append(chunk)
            if time.monotonic() > end:
                raise TimeoutError(f"reponse non terminee apres {TOTAL_TIMEOUT_S:.0f} s")
        data = b"".join(chunks)
        want = r.headers.get("Content-Length")
        if want and want.isdigit() and r.headers.get("Content-Encoding") is None and len(data) != int(want):
            raise IOError(f"reponse tronquee : {len(data)} octets sur {want}")
        return data
    except BaseException:
        r.close()   # connexion a moitie lue : ne pas la rendre a la reserve
        raise
    finally:
        r.release_conn()


# Megaplay : son CDN (Cloudflare, nexabloom.top / zenithnode.icu au 02/12/2026)
# limite le NOMBRE DE REQUETES par IP, pas les connexions. Mesure du 02/12 :
# 16 segments en parallele = zero refus, 64 de front = 429 sur tout. Deux
# episodes entiers (son, ~700 requetes) en meme temps : sans frein 50 s et 65
# refus ; 14 req/s 51 s et ZERO refus ; 18 ou 24 req/s 60-64 s et 40-47 refus
# (chaque refus dort 5 s). On reste donc juste sous la barre. Un seul seau pour
# tout le processus (les workers du lot sont des fils), toutes zones megaplay
# confondues. Plus de debit = plus d'IP (tranches GitHub), pas plus de fils.
_MP_RPS = float(os.environ.get("OPED_MEGAPLAY_RPS", "14"))
_mp_lock = threading.Lock()
_mp_next = [0.0]


def _megaplay_slot() -> None:
    if _MP_RPS <= 0:
        return
    with _mp_lock:
        now = time.monotonic()
        slot = max(_mp_next[0], now)
        _mp_next[0] = slot + 1.0 / _MP_RPS
    if slot > now:
        time.sleep(slot - now)


def _fetch(url: str, referer: str | None, tries: int = 4) -> bytes:
    mp = is_megaplay(url, referer)
    headers = {"User-Agent": _UA}
    if referer:
        headers["Referer"] = referer
    last: Exception | None = None
    k = throttled = refused = gateway = 0
    while k < tries:
        try:
            if mp:
                _megaplay_slot()
            with _sem(url):
                with fetched() as got:
                    data = _get(url, headers)
                    got(len(data))
                _pace(len(data))
                return data
        except _HTTPStatus as exc:
            last = exc
            # 429 : le CDN demande de ralentir, ce n'est pas une panne. La v2 lit
            # des episodes COMPLETS (megaplay : 429 des le premier lot) ; on
            # attend (Retry-After sinon 5/10/20/40 s) sans consommer d'essai.
            if exc.code == 429 and throttled < THROTTLE_RETRIES:
                wait = exc.retry_after
                time.sleep(float(wait) if wait and wait.isdigit() else min(60.0, 5.0 * 2 ** throttled))
                throttled += 1
                continue
            # 502/503/504 : la passerelle du CDN n'a pas joint son origine.
            # Passager, mais plus long que les 9 s des essais ordinaires — le
            # 09/10, 214 lecteurs-episodes ansembed sont tombes sur un seul
            # segment en 502, et un segment perdu fait tomber l'episode entier.
            # On patiente donc (5/10/20/40 s) sans consommer d'essai, plafonne.
            if exc.code in (502, 503, 504) and gateway < GATEWAY_RETRIES:
                time.sleep(min(40.0, 5.0 * 2 ** gateway))
                gateway += 1
                continue
            k += 1
            time.sleep(1.5 * k)
        except Exception as exc:  # reseau : on reessaie avant d'abandonner
            last = exc
            if "ConnectTimeout" in repr(exc) and refused < CONNECT_RETRIES:
                refused += 1
                time.sleep(0.5)
                continue
            k += 1
            time.sleep(1.5 * k)
    raise RuntimeError(f"segment injoignable apres {tries} essais: {url[:120]} ({last})")


def _stable_key(url: str) -> str:
    """Identite d'un rendu SANS son jeton : le chemin survit a une nouvelle
    resolution (le jeton tourne toutes les 12 h), donc le cache aussi."""
    p = urllib.parse.urlsplit(url)
    return hashlib.sha1(f"{p.hostname}{p.path}".encode()).hexdigest()[:20]


def _load_playlist(master_url: str, referer: str | None, want: str) -> _Playlist | None:
    k = (master_url, want)
    with _pl_lock:
        if k in _playlists:
            return _playlists[k]
    pl = _parse(master_url, referer, want)
    with _pl_lock:
        _playlists[k] = pl
    return pl


def _attr(line: str, name: str) -> str | None:
    m = re.search(name + r'=("([^"]*)"|[^,]*)', line)
    return None if not m else (m.group(2) if m.group(2) is not None else m.group(1))


def _parse(master_url: str, referer: str | None, want: str) -> _Playlist | None:
    """`want` = "audio" (empreinte audio) ou "video" (empreinte image).

    Maitre a audio MUXE : les deux prennent le rendu video le plus leger (il
    porte le son). Maitre a audio SEPARE (EXT-X-MEDIA TYPE=AUDIO, frembed) :
    l'audio prend son propre rendu — quelques Ko par segment au lieu des 13 Mb/s
    du seul rendu video de frembed — et l'image le rendu video, muet."""
    master_url, lang = audio_hint(master_url)
    text = _fetch(master_url, referer).decode("utf-8", "replace")
    media_url = master_url
    if "#EXT-X-STREAM-INF" in text:
        lines = text.splitlines()
        audios = [l for l in lines
                  if l.startswith("#EXT-X-MEDIA") and "TYPE=AUDIO" in l and "URI=" in l]
        if want == "audio" and audios:
            wanted = [a for a in audios if lang and _lang_short(_attr(a, "LANGUAGE")) == lang]
            if lang and not wanted:
                return None  # la langue demandee manque : jamais une autre a sa place
            pick = (next(iter(wanted), None)
                    or next((a for a in audios if (_attr(a, "DEFAULT") or "").upper() == "YES"), None)
                    or next((a for a in audios if (_attr(a, "LANGUAGE") or "").lower().startswith("ja")), None)
                    or audios[0])
            media_url = urllib.parse.urljoin(master_url, _attr(pick, "URI"))
        else:
            best: tuple[int, str] | None = None
            for i, line in enumerate(lines):
                if not line.startswith("#EXT-X-STREAM-INF"):
                    continue
                codecs = re.search(r'CODECS="([^"]*)"', line)
                if codecs and not re.search(r"avc|hvc|hev|av01|vp0?9", codecs.group(1)):
                    continue  # rendu audio seul : l'empreinte image n'aurait rien a lire
                m = _BW.search(line)
                bw = int(m.group(1)) if m else 1 << 60
                nxt = next((x.strip() for x in lines[i + 1:] if x.strip() and not x.startswith("#")), None)
                if nxt and (best is None or bw < best[0]):
                    best = (bw, urllib.parse.urljoin(master_url, nxt))
            if not best:
                return None
            media_url = best[1]
        text = _fetch(media_url, referer).decode("utf-8", "replace")
    if "#EXT-X-BYTERANGE" in text:
        return None
    for line in text.splitlines():
        if line.startswith("#EXT-X-KEY") and _attr(line, "METHOD") not in ("NONE", "AES-128"):
            return None  # SAMPLE-AES & co : hors de portee
    init = None
    for line in text.splitlines():
        if line.startswith("#EXT-X-MAP"):
            if "BYTERANGE" in line:
                return None
            init = urllib.parse.urljoin(media_url, _attr(line, "URI") or "")
            break
    segs: list[tuple[str, float, float]] = []
    crypt: list[tuple[str, bytes] | None] = []
    key: tuple[str, bytes | None] | None = None
    seq = 0
    t, d = 0.0, None
    for line in text.splitlines():
        s = line.strip()
        if s.startswith("#EXT-X-MEDIA-SEQUENCE:"):
            try:
                seq = int(s.split(":", 1)[1])
            except ValueError:
                seq = 0
        elif s.startswith("#EXT-X-KEY"):
            if _attr(s, "METHOD") == "AES-128":
                iv = _attr(s, "IV")
                key = (urllib.parse.urljoin(media_url, _attr(s, "URI") or ""),
                       bytes.fromhex(iv[2:].rjust(32, "0")) if iv else None)
            else:
                key = None
        elif s.startswith("#EXTINF:"):
            try:
                d = float(s[8:].split(",")[0])
            except ValueError:
                d = None
        elif s and not s.startswith("#"):
            dd = d if d is not None else 4.0
            # Sans IV explicite : le numero de sequence du segment (RFC 8216 5.2)
            crypt.append(None if key is None else
                         (key[0], key[1] or (seq + len(segs)).to_bytes(16, "big")))
            segs.append((urllib.parse.urljoin(media_url, s), t, t + dd))
            t += dd
            d = None
    if not segs:
        return None
    # fMP4 : init + fragments concatenes = un MP4 fragmente valide, dont
    # chaque fragment garde son temps de decodage (tfdt) -> meme horloge.
    return _Playlist(key=_stable_key(media_url), segments=segs, init=init,
                     ext=".mp4" if init else ".ts",
                     crypt=crypt if any(crypt) else None)


def _publish(tmp: Path, dst: Path) -> None:
    """Remplace `dst` par `tmp`, sans echouer sur un fichier deja publie.

    Plusieurs workers peuvent fabriquer le MEME segment en meme temps. Sous
    Windows, `replace` est refuse (WinError 5) tant qu'un autre processus a la
    cible ouverte — typiquement un worker qui la relit pour assembler sa
    fenetre. Le 09/10, 16 episodes vidmoly-va sont tombes la-dessus alors que
    le segment etait deja la, complet. Donc : si la cible existe et n'est pas
    vide, l'autre a gagne la course, on jette notre copie ; sinon on reessaie
    (verrou d'antivirus ou d'indexeur, de quelques dizaines de ms)."""
    for attempt in range(6):
        try:
            tmp.replace(dst)
            return
        except PermissionError:
            if dst.exists() and dst.stat().st_size > 0:
                tmp.unlink(missing_ok=True)
                return
            time.sleep(0.05 * (2 ** attempt))
    tmp.replace(dst)  # dernier essai : l'erreur remonte, avec son vrai message


_keys: dict[str, bytes] = {}
_keys_lock = threading.Lock()


def _decrypt(data: bytes, key_url: str, iv: bytes, referer: str | None) -> bytes:
    """Segment AES-128-CBC (PKCS7) -> clair. La cle (16 octets) est lue une fois."""
    from cryptography.hazmat.primitives import padding
    from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
    with _keys_lock:
        k = _keys.get(key_url)
    if k is None:
        k = _fetch(key_url, referer)
        if len(k) != 16:
            raise RuntimeError(f"cle AES de {len(k)} octets: {key_url[:120]}")
        with _keys_lock:
            _keys[key_url] = k
    dec = Cipher(algorithms.AES(k), modes.CBC(iv)).decryptor()
    clear = dec.update(data) + dec.finalize()
    unpad = padding.PKCS7(128).unpadder()
    return unpad.update(clear) + unpad.finalize()


def _segment_file(pl: _Playlist, idx: int, url: str, referer: str | None,
                  megaplay: bool) -> Path:
    d = SEG_DIR / pl.key
    d.mkdir(parents=True, exist_ok=True)
    f = d / (f"{idx:05d}.seg" if idx >= 0 else "init.seg")
    if f.exists() and f.stat().st_size > 0:
        return f
    data = _fetch(url, referer)
    if megaplay:
        data = depng(data)
    if idx >= 0 and pl.crypt and pl.crypt[idx]:
        data = _decrypt(data, *pl.crypt[idx], referer)
    tmp = f.with_suffix(f".part{threading.get_ident()}")
    tmp.write_bytes(data)
    _publish(tmp, f)
    return f


def playlist_duration(master_url: str, *, referer: str | None = None,
                      want: str = "audio") -> float | None:
    """Duree totale (somme des EXTINF du rendu choisi), sans ffprobe. None si
    ce flux n'est pas materialisable."""
    # Jamais sur autre chose qu'une playlist : appele sur un MP4 sibnet, ceci
    # telechargeait les 275 Mo du fichier en le prenant pour du texte.
    if not _is_m3u8(master_url):
        return None
    pl = _load_playlist(master_url, referer, want)
    return pl.segments[-1][2] if pl else None


def local_window(master_url: str, start_abs: float, dur: float | None, *,
                 referer: str | None = None, want: str = "audio") -> str | None:
    """Chemin d'un fichier local couvrant [start_abs, start_abs+dur] (dur None =
    jusqu'a la fin), ou None si le flux ne se prete pas a une concatenation.

    Un segment de marge AVANT la fenetre : `-ss` a besoin d'une image-cle a ou
    avant le point de recherche, et un segment HLS commence sur une image-cle."""
    if os.environ.get("OPED_HLS_LOCAL", "1") == "0":
        return None  # interrupteur : retour au decodage ffmpeg direct
    if not _is_m3u8(master_url):
        return None
    pl = _load_playlist(master_url, referer, want)
    if pl is None:
        return None
    lo = max(0.0, start_abs)
    hi = float("inf") if dur is None else start_abs + dur
    idx = [i for i, (_, s0, s1) in enumerate(pl.segments) if s1 > lo and s0 < hi]
    if not idx:
        idx = [len(pl.segments) - 1]
    i0, i1 = max(0, idx[0] - 1), idx[-1]
    out = SEG_DIR / pl.key / f"win_{i0:05d}_{i1:05d}{pl.ext}"
    if out.exists() and out.stat().st_size > 0:
        return str(out)
    mp = is_megaplay(master_url, referer)
    jobs = [(i, pl.segments[i][0]) for i in range(i0, i1 + 1)]
    if pl.init:
        jobs.insert(0, (-1, pl.init))
    with ThreadPoolExecutor(max_workers=WORKERS) as pool:
        files = list(pool.map(lambda j: _segment_file(pl, j[0], j[1], referer, mp), jobs))
    tmp = out.with_suffix(f".part{threading.get_ident()}")
    with open(tmp, "wb") as w:
        for f in files:
            w.write(f.read_bytes())
    _publish(tmp, out)
    _prune()
    return str(out)


# ── MP4 direct (sibnet) ───────────────────────────────────────────────────────
# sibnet bride CHAQUE connexion : 0,29 Mo/s seule, 2,3 Mo/s a 8 plages en
# parallele (mesure le 28/09). ffmpeg, lui, lit en une connexion : une fenetre
# image de 98 s depassait le delai de 480 s. Un MP4 ne se decoupe pas par
# temps sans lire son index, donc on rapatrie le fichier ENTIER, par plages
# paralleles, une fois par (episode, hote) : ~2 min pour 275 Mo, puis toutes
# les fenetres (audio, image, planches) sont locales.
# uqload est exclu : son jeton ne vaut qu'une fois par IP.
MP4_CHUNK = 8 * 1024 * 1024
_MP4_EXCLUDE = ("uqload",)
_mp4_locks: dict[str, threading.Lock] = {}


def _content_length(url: str, referer: str | None) -> int | None:
    headers = {"User-Agent": _UA, "Range": "bytes=0-0"}
    if referer:
        headers["Referer"] = referer
    try:
        with _sem(url):
            with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=30) as r:
                cr = r.headers.get("Content-Range") or ""
                if r.status != 206 or "/" not in cr:
                    return None
                return int(cr.rsplit("/", 1)[1])
    except Exception:
        return None


def _range(url: str, referer: str | None, a: int, b: int) -> bytes:
    headers = {"User-Agent": _UA, "Range": f"bytes={a}-{b}"}
    if referer:
        headers["Referer"] = referer
    last: Exception | None = None
    for k in range(4):
        try:
            with _sem(url):
                with fetched() as got, urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=120) as r:
                    data = r.read()
                    got(len(data))
            if len(data) == b - a + 1:
                return data
            last = RuntimeError(f"plage incomplete {len(data)}/{b - a + 1}")
        except Exception as exc:
            last = exc
        time.sleep(2 * (k + 1))
    raise RuntimeError(f"plage {a}-{b} injoignable: {last}")


def local_mp4(url: str, *, referer: str | None = None) -> str | None:
    """Copie locale complete d'un MP4 distant, ou None (pas du MP4 http, hote
    exclu, serveur sans plages d'octets)."""
    if os.environ.get("OPED_HLS_LOCAL", "1") == "0":
        return None
    path = urllib.parse.urlsplit(url).path.lower()
    if not url.startswith("http") or not path.endswith(".mp4"):
        return None
    if any(h in (urllib.parse.urlsplit(url).hostname or "") for h in _MP4_EXCLUDE):
        return None
    key = _stable_key(url)
    d = SEG_DIR / key
    out = d / "full.mp4"
    with _domain_lock:
        lock = _mp4_locks.setdefault(key, threading.Lock())
    with lock:  # audio et image du meme episode demandent le meme fichier
        if out.exists() and out.stat().st_size > 0:
            return str(out)
        size = _content_length(url, referer)
        if not size:
            return None
        d.mkdir(parents=True, exist_ok=True)
        tmp = d / f"full.part{threading.get_ident()}"
        spans = [(a, min(a + MP4_CHUNK, size) - 1) for a in range(0, size, MP4_CHUNK)]
        with open(tmp, "wb") as w:
            w.truncate(size)
        wlock = threading.Lock()

        def get(span):
            data = _range(url, referer, *span)
            with wlock, open(tmp, "r+b") as w:
                w.seek(span[0])
                w.write(data)

        with ThreadPoolExecutor(max_workers=WORKERS) as pool:
            list(pool.map(get, spans))
        _publish(tmp, out)
    _prune()
    return str(out)


# Flux en cours de lecture, par fichier : la VF peut ecouter le fichier que la VO
# mesure au meme moment (run.proven_span). Le DERNIER lecteur efface.
_held: dict[str, int] = {}
_late: dict[str, set[str]] = {}
_held_lock = threading.Lock()


def hold(url: str) -> None:
    with _held_lock:
        k = _stable_key(url)
        _held[k] = _held.get(k, 0) + 1


def release(url: str) -> int:
    """Rend un flux pris par `hold` (ou jamais pris) ; efface ses fichiers
    quand plus personne ne le lit."""
    k = _stable_key(url)
    with _held_lock:
        n = _held.get(k, 1) - 1
        _late.setdefault(k, set()).add(url)
        if n > 0:
            _held[k] = n
            return 0
        _held.pop(k, None)
        urls = _late.pop(k)
    return sum(_free(u) for u in urls)


def _free(url: str) -> int:
    """Supprime tout ce qui a ete telecharge pour ce flux (segments, fenetres,
    MP4 complet) et rend le nombre d'octets liberes. Le lot catalogue l'appelle
    des qu'un lecteur-episode est ecrit : ~100 Mo par lecteur-episode, 13 To
    sur le catalogue, ne peuvent pas attendre la purge a l'anciennete."""
    with _pl_lock:
        keys = {pl.key for (u, _), pl in _playlists.items() if u == url and pl}
        for k in [k for k in _playlists if k[0] == url]:
            del _playlists[k]
    keys.add(_stable_key(url))
    freed = 0
    for key in keys:
        d = SEG_DIR / key
        if not d.is_dir():
            continue
        for f in d.iterdir():
            try:
                freed += f.stat().st_size
            except OSError:
                pass
        shutil.rmtree(d, ignore_errors=True)
    with _domain_lock:
        _mp4_locks.pop(_stable_key(url), None)
    return freed


_prune_lock = threading.Lock()


def _prune() -> None:
    """Budget disque : les fichiers les plus anciens partent d'abord. Tout est
    regenerable depuis le flux ; le lot du 07/08 avait rempli le disque (68 Go)
    faute de purge."""
    with _prune_lock:
        # Un instantane (chemin, taille, date) pris UNE fois, en ignorant les
        # fichiers temporaires et ceux qui disparaissent entre la liste et la
        # lecture : d'autres threads renomment leurs `.part*` pendant ce temps.
        # Relire `stat()` plus bas levait FileNotFoundError, remontait dans le
        # thread qui avait pourtant reussi son telechargement et lui faisait
        # perdre son calage image (9 cellules du lot gt10 du 28/09).
        snap = []
        try:
            for p in SEG_DIR.rglob("*"):
                if ".part" in p.name:
                    continue
                try:
                    st = p.stat()
                except OSError:
                    continue
                if p.is_file():
                    snap.append((p, st.st_size, st.st_mtime))
        except OSError:
            # Un dossier supprime pendant le parcours (release d'un autre
            # lecteur-episode, lot catalogue) : la purge attendra le prochain appel.
            return
        total = sum(s for _, s, _ in snap)
        if total <= BUDGET_BYTES:
            return
        # Jamais un fichier recent : il peut etre en cours de lecture par un
        # autre thread (28/09 : une purge a efface une fenetre sous les pieds du
        # calage image -> FileNotFoundError).
        young = time.time() - 1800
        for p, size, mtime in sorted(snap, key=lambda x: x[2]):
            if mtime > young:
                break
            try:
                p.unlink()
            except OSError:
                continue
            total -= size
            if total <= BUDGET_BYTES * 0.8:
                break
