"""Position de la reference au SON, a l'echantillon pres.

Chromaprint donne le decalage a une trame (0,124 s) pres, lisse sur 0,6 s :
Railgun S ep1 megaplay, il placait la chanson a 22:01.74 alors qu'elle
commence a 22:01.425 (Luc : « la musique commence avant tes timings »). Ici,
correlation croisee des FORMES D'ONDE, tranche par tranche du corps de la
reference : toutes les tranches de Railgun tombent a 3 ms pres.

Les tranches viennent du CORPS : la tete ou la queue peuvent etre recouvertes
par le son de la scene (UBW ep3, cf. decide._edge_fallback).
"""
from __future__ import annotations

import numpy as np
from scipy.signal import fftconvolve

from fetch import SAMPLE_RATE as SR
from fetch.audio import decode_audio_abs

PIECE_S = 8.0
SEARCH_S = 3.0         # autour du calage grossier (Chromaprint corrige par l'image)
# Railgun S ep1 frembed : Chromaprint a 2,2 s de la chanson (22:15.49 contre
# 22:17.693, 8 tranches a 1 ms pres).
MIN_CORR = 0.30        # correlation normalisee minimale d'une tranche
# Meme chanson, autre MIXAGE (Naruto, ED : version TV dans l'episode, autre
# version chez AnimeThemes) : la forme d'onde tombe au bon endroit sur les
# trois tranches, a 6 ms pres, mais ne ressemble qu'a 0,16-0,34 ; l'enveloppe
# (valeur absolue lissee 5 ms) ressemble a 0,60-0,95 et donne la meme position.
# Faute de calage, l'empreinte placait l'ED 0,41 s trop tard (Luc, 03/10/2026 :
# « l'ED debut a 0,5 s pres »). Une tranche faible est donc gardee si
# l'enveloppe ressemble ; la position reste celle de la forme d'onde si
# l'enveloppe la confirme a ENV_AGREE_S, sinon c'est celle de l'enveloppe.
WEAK_CORR = 0.10
ENV_CORR = 0.50
ENV_AGREE_S = 0.01
ENV_SMOOTH_S = 0.005
AGREE_S = 0.02         # les tranches doivent concorder a 20 ms
SOUND_WIN_S = 0.01     # 0,05 s depassait une image (0,042 s) : bord son a +/- 1 image
SOUND_REL = 0.10       # « son » : energie > 10 % de l'energie mediane de la reference


def _decode(src, referer, start: float, dur: float) -> tuple[np.ndarray, float]:
    """Le flux, ou une fenetre deja decodee (archive.Window) : le lot calcule
    ses bornes sur le son qu'il ARCHIVE, pour que le rejeu hors ligne rende
    exactement les memes."""
    if hasattr(src, "decode"):
        return src.decode(start, dur)
    return decode_audio_abs(src, start, dur, sample_rate=SR, referer=referer)


def _xcorr(ep: np.ndarray, seg: np.ndarray) -> tuple[int, float]:
    c = fftconvolve(ep, seg[::-1], mode="valid")
    n = np.sqrt(fftconvolve(ep ** 2, np.ones(len(seg)), mode="valid")) * np.sqrt((seg ** 2).sum())
    cc = c / np.maximum(n, 1e-9)
    k = int(cc.argmax())
    return k, float(cc[k])


def _envelope(a: np.ndarray) -> np.ndarray:
    k = max(1, int(ENV_SMOOTH_S * SR))
    e = np.convolve(np.abs(a), np.ones(k) / k, mode="same")
    return e - e.mean()


# Meme chanson, autre VITESSE (FMAB VF, OP1/ED1 : 0,1 % plus rapide, transfert
# 23,976 -> 24 i/s) : chaque tranche cale nettement mais leurs positions
# derivent de ~25 ms d'une tranche a l'autre et ne concordent plus a AGREE_S.
# Les trois tranches sur une meme droite donnent debut ET vitesse ; deux points
# feraient toujours une droite, d'ou les trois exiges.
RATE_MAX = 0.005
RATE_FIT_S = 0.01


def refine_offset(src: str, referer, coarse: float, ref: np.ndarray, starts=None) -> float | None:
    r = refine(src, referer, coarse, ref, starts)
    return None if r is None else r[0]


def refine(src: str, referer, coarse: float, ref: np.ndarray, starts=None) -> tuple[float, float] | None:
    """(t0, vitesse) : temps episode (horloge detecteur) de l'echantillon 0 de
    la reference, et duree episode d'une seconde de reference ; None si les
    tranches ne concordent pas (on garde alors Chromaprint).
    `starts` : debuts des tranches dans la reference, quand seul un bout de la
    chanson est propre dans l'episode (cf. decide._tail_fallback)."""
    dur = len(ref) / SR
    starts = [s for s in (starts or (15.0, dur / 2 - PIECE_S / 2, dur - 15.0 - PIECE_S))
              if 0 <= s and s + PIECE_S <= dur]
    found, at = [], []
    for s in starts:
        seg = ref[int(s * SR): int((s + PIECE_S) * SR)]
        if seg.std() < 1e-4:
            continue
        # Deux marges : un decodage refuse pour un paquet AAC tronque au point
        # de depart (cf. MUTE_BODY_S) repart d'ailleurs. Sans cela une tranche
        # perdue suffisait a retomber sur Chromaprint (SnK ep2 ansembed, ED :
        # exact un jour, 0,26 s plus loin le lendemain).
        for margin in (SEARCH_S, SEARCH_S + 1.5):
            try:
                pcm, a0 = _decode(src, referer, coarse + s - margin, PIECE_S + 2 * margin)
                break
            except Exception:
                continue
        else:
            continue
        if len(pcm) < len(seg):
            continue
        k, corr = _xcorr(pcm, seg)
        if corr < MIN_CORR and corr >= WEAK_CORR:
            k2, c2 = _xcorr(_envelope(pcm), _envelope(seg))
            if c2 < ENV_CORR:
                continue
            if abs(k2 - k) > ENV_AGREE_S * SR:
                # Forme d'onde trop faible pour situer (FMAB VF OP1 : 0,15,
                # a 15-33 ms de l'enveloppe a 0,8) : l'enveloppe fait foi, la
                # concordance entre tranches reste le garde-fou.
                k = k2
        elif corr < MIN_CORR:
            continue
        found.append(a0 + k / SR - s)
        at.append(s)
    if len(found) < 2:
        return None
    med = float(np.median(found))
    agree = [x for x in found if abs(x - med) <= AGREE_S]
    if len(agree) >= 2:
        return med, 1.0
    if len(found) < 3:
        return None
    s, p = np.array(at), np.array(found) + np.array(at)
    rate, t0 = np.polyfit(s, p, 1)
    if abs(rate - 1) > RATE_MAX or np.abs(p - (t0 + rate * s)).max() > RATE_FIT_S:
        return None
    return float(t0), float(rate)


# Preuve par la forme d'onde d'un theme que l'empreinte ne reconnait qu'a moitie
# (autre mixage : Silent Voice VF, ED, 92 %) ou qui derive (autre vitesse). TOUTE
# la chanson est decoupee en tranches : chacune doit tomber au meme endroit.
CONFIRM_AGREE_S = 0.02
CONFIRM_ENV = 0.70      # enveloppe mediane ; ENV_CORR pour la plus faible
CONFIRM_RATE_MAX = 0.002
CONFIRM_MIN = 5


def confirm(src, referer, coarse: float, ref: np.ndarray) -> tuple[float, float] | None:
    """(t0, vitesse) si toutes les tranches concordent, sinon None."""
    lead, last = sound_span(ref)
    step = PIECE_S
    starts = np.arange(lead + 1.0, last - PIECE_S - 1.0, step)
    try:
        pcm, a0 = _decode(src, referer, coarse - SEARCH_S - 0.5, len(ref) / SR + 2 * SEARCH_S + 1.0)
    except Exception:
        return None
    level = np.sqrt(np.mean(ref ** 2))
    at, pos, envs = [], [], []
    for s in starts:
        seg = ref[int(s * SR): int((s + PIECE_S) * SR)]
        if np.sqrt(np.mean(seg ** 2)) < 0.05 * level:
            continue  # presque muette : rien a situer
        i = max(0, int((coarse + s - SEARCH_S - a0) * SR))
        win = pcm[i: i + int((PIECE_S + 2 * SEARCH_S) * SR)]
        if len(win) < len(seg):
            return None
        k, c = _xcorr(_envelope(win), _envelope(seg))
        if c < ENV_CORR:
            return None
        at.append(s), pos.append(a0 + (i + k) / SR), envs.append(c)
    if len(at) < CONFIRM_MIN or np.median(envs) < CONFIRM_ENV:
        return None
    s, p = np.array(at), np.array(pos)
    t0 = float(np.median(p - s))
    if np.abs(p - s - t0).max() <= CONFIRM_AGREE_S:
        return t0, 1.0
    rate, t0 = np.polyfit(s, p, 1)
    if abs(rate - 1) > CONFIRM_RATE_MAX or np.abs(p - (t0 + rate * s)).max() > CONFIRM_AGREE_S:
        return None
    return float(t0), float(rate)


# Corps de chanson qui donne le niveau de reference de l'episode. Plusieurs
# longueurs : un decodage qui demarre sur un paquet AAC tronque est refuse
# (fetch.audio._reject_degraded) ; une autre longueur demarre ailleurs (SnK ep1
# VF ansembed : 8 s refuse, 12 s et 5 s passent).
MUTE_BODY_S = (8.0, 12.0, 5.0)
MUTE_WIN_S = 0.05
# La derniere note s'eteint encore quelques dixiemes sous le seuil de
# sound_span : SnK ep25 VF ansembed, 13 % puis 11 % du corps, puis plus rien.
# Une scene qui reprend, elle, depasse largement.
MUTE_PEAK = 0.25
# Vrai silence de l'episode : 0 a 3 % du corps (SnK OP1, Kimetsu OP1/ED1).
MUTE_FLOOR = 0.03


def mute_end(src: str, referer, final: float, file_end: float, env: dict | None = None) -> float | None:
    """Jusqu'ou l'episode reste MUET apres la derniere note, sans depasser la
    fin du fichier de reference. Cette queue muette fait partie du generique :
    le dernier carton reste a l'ecran sans musique (SnK OP1, 1,13 s — Luc,
    02/10/2026 : « on n'a pas les 1:31 d'OP, on coupe trop tot »).

    Muet jusqu'au bout : fin du fichier. Sinon, l'instant ou le son REVIENT
    apres un vrai silence : c'est la scene suivante. Tout-ou-rien avant le
    02/10 : Kimetsu OP1, queue de 2,42 s, le son revient a 1,4 s (ep1) ou 1,8 s
    (ep2) — la borne retombait sur la derniere note, 87,87 s d'OP contre 90,28
    a l'ep3 ; ED1, 4,6 s de silence sur 5,12 perdues de meme. Sans vrai
    silence, la borne reste a la derniere note. None : pas pu decoder.

    `env` recoit les niveaux mesures (queue en millieme du corps, par
    MUTE_WIN_S) : gardes dans la ligne de resultat du lot, ils permettent de
    regler ces seuils plus tard sans rouvrir le son."""
    if file_end - final < MUTE_WIN_S:
        return final
    for lead in MUTE_BODY_S:
        try:
            pcm, a0 = _decode(src, referer, final - lead, file_end - final + lead)
            break
        except Exception:
            continue
    else:
        return None
    w = int(MUTE_WIN_S * SR)

    def levels(a: float, b: float) -> np.ndarray:
        seg = pcm[max(0, int((a - a0) * SR)): max(0, int((b - a0) * SR))]
        n = len(seg) // w
        return np.sqrt((seg[: n * w].reshape(n, w) ** 2).mean(axis=1)) if n else np.zeros(0)

    body, tail = levels(max(a0, final - lead), final - 1.0), levels(final, file_end)
    if not len(body) or not len(tail) or np.median(body) <= 0:
        return None
    rel = tail / np.median(body)
    if env is not None:
        env.update(corps_s=lead, corps=round(float(np.median(body)), 5),
                   queue=[int(min(9999, round(1000 * x))) for x in rel])
    if np.percentile(rel, 90) <= SOUND_REL and rel.max() <= MUTE_PEAK:
        return file_end
    quiet = np.flatnonzero(rel <= MUTE_FLOOR)
    if not len(quiet):
        return final
    back = np.flatnonzero(rel[quiet[0]:] > SOUND_REL)
    if not len(back):
        return file_end
    # Remonter la montee du son jusqu'au silence : un fondu d'entree met
    # 0,2 s a passer le seuil (Kimetsu ep1 : 3, 7, 12, 18, 35 % par 0,1 s).
    k = int(quiet[0] + back[0])
    while rel[k - 1] > MUTE_FLOOR:
        k -= 1
    return final + k * w / SR


def sound_span(ref: np.ndarray) -> tuple[float, float]:
    """Premier et dernier instant ou la reference a du son (hors silence
    d'amorce et de queue du fichier)."""
    w = int(SOUND_WIN_S * SR)
    n = len(ref) // w
    e = np.sqrt((ref[: n * w].reshape(n, w) ** 2).mean(axis=1))
    on = np.flatnonzero(e > SOUND_REL * np.median(e))
    if not len(on):
        return 0.0, len(ref) / SR
    # w / SR, pas SOUND_WIN_S : la fenetre est un nombre ENTIER d'echantillons
    # (551 pour 551,25), et l'ecart se cumule — 0,04 s en fin de generique.
    return on[0] * w / SR, (on[-1] + 1) * w / SR
