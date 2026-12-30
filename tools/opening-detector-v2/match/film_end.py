"""Fin d'un FILM : ce qui reste apres l'outro en fait-il encore partie ?

Regle de Luc (30/12/2026) : un film ne contient plus rien apres son generique,
sauf une scene post-credits. S'il reste 60 s ou moins, l'outro va donc jusqu'a
la fin du fichier — SAUF si une scene s'y trouve. Tout doute (images illisibles,
son qui revient) garde la fin de la chanson.
"""
from __future__ import annotations

import subprocess

import numpy as np

from fetch import SAMPLE_RATE as SR
from fetch.audio import _container_start, _hls_flags, _input_headers, decode_audio_abs
from fetch.hls_cache import audio_hint, local_mp4, local_window
from fetch.megaplay import is_megaplay, materialize_window

FILM_MIN_S = 1800.0
REST_MAX_S = 60.0
W, H = 160, 90
# Fond uni (noir, carton, credits sur fond noir) : part de pixels proches de la
# valeur dominante de l'image.
FLAT_BAND, FLAT_SHARE = 8, 0.80
# Image fixe (logo, dessin final) : ecart moyen avec l'image precedente, 1 s avant.
STILL_DIFF = 2.0
# Son : silence, puis retour, en part du niveau de la chanson.
QUIET, BACK = 0.03, 0.10


def is_film(entry: dict, dur: float) -> bool:
    """Un seul episode, plus de 30 minutes."""
    eps = {e for s in entry["seasons"]
           for e in (s.get("episodes") or range(s["ep_start"], s["ep_end"] + 1))}
    return len(eps) == 1 and dur > FILM_MIN_S


def wants_end(film: bool, rest: float) -> bool:
    return film and 1.0 < rest <= REST_MAX_S


def scene_in(frames: np.ndarray) -> bool:
    """Images a 1 par seconde (n, H, W) : y a-t-il une scene ? Une image est
    calme si son fond est uni ou si elle ne bouge pas."""
    calm = []
    for i, f in enumerate(frames):
        g = f.astype(np.int16)
        top = int(np.bincount(f.ravel(), minlength=256).argmax())
        flat = float((np.abs(g - top) <= FLAT_BAND).mean()) >= FLAT_SHARE
        near = [frames[j].astype(np.int16) for j in (i - 1, i + 1) if 0 <= j < len(frames)]
        still = any(float(np.abs(g - n).mean()) <= STILL_DIFF for n in near)
        calm.append(flat or still)
    # Une seule image qui bouge : un fondu ou un changement de carton.
    return any(not a and not b for a, b in zip(calm, calm[1:])) or (len(calm) == 1 and not calm[0])


def sound_back(level: np.ndarray, body: float) -> bool:
    """Niveaux par 0,1 s apres la chanson : le son revient-il apres un silence ?"""
    rel = level / max(body, 1e-9)
    quiet = np.flatnonzero(rel <= QUIET)
    return bool(len(quiet)) and int((rel[quiet[0]:] > BACK).sum()) >= 5


def _frames(url: str, start: float, end: float, referer) -> np.ndarray:
    # De la marge avant : la recherche atterrit parfois trop tard (match.image),
    # et a moins de 10 s de la fin megaplay ne rend aucune image.
    a = max(0.0, start - 12.0)
    src, ref = url, referer
    local = local_window(url, a, end - a, referer=referer, want="video") or local_mp4(url, referer=referer)
    if local is None and is_megaplay(url, referer):
        local = materialize_window(url, a, end - a, referer=referer)
    seek = a
    if local is not None:
        src, ref, seek = local, None, max(0.0, a - _container_start(local))
    else:
        src = audio_hint(url)[0]
    out = subprocess.run(
        ["ffmpeg", "-v", "error", *_input_headers(src, ref), *_hls_flags(src), "-ss", str(seek),
         "-t", str(end - a), "-i", src, "-an", "-vf", f"fps=1,scale={W}:{H}:flags=area,format=gray",
         "-f", "rawvideo", "-"], capture_output=True, timeout=300)
    n = len(out.stdout) // (W * H)
    return np.frombuffer(out.stdout[: n * W * H], np.uint8).reshape(n, H, W)[int(round(start - a)):]


def verdict(stream: dict, start: float, end: float) -> str:
    """« fin » : rien d'autre que la fin du generique jusqu'a `end` ; sinon la
    raison de ne pas prolonger. Temps absolus du flux."""
    url, referer = stream["url"], stream.get("referer")
    try:
        frames = _frames(url, start, end, referer)
    except Exception:
        return "images_illisibles"
    if len(frames) < 0.6 * (end - start) - 2:
        return "images_illisibles"
    if scene_in(frames):
        return "scene_image"
    try:
        pcm, t0 = decode_audio_abs(url, start - 20.0, None, sample_rate=SR, referer=referer)
    except Exception:
        return "son_illisible"
    w = SR // 10
    lv = np.sqrt((pcm[: len(pcm) // w * w].reshape(-1, w) ** 2).mean(axis=1))
    k = int(round((start - t0) * 10))
    if k < 50:
        return "son_illisible"
    return "scene_son" if sound_back(lv[k:], float(np.median(lv[:k - 20]))) else "fin"
