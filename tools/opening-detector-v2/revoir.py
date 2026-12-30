"""Reprise des resultats d'avant la version 104 (30/12/2026).

Le lot ne refaisait JAMAIS un episode mesure : la correction du 30/12 (partie
propre d'une reference avec scene, forme d'onde qui tranche, fin de film) ne
servait qu'aux nouveautes. Ici : qui est repris, et comment on garde l'ancien.

Regle d'or : UNE REPRISE NE PERD RIEN. Panne, video disparue, generique que la
nouvelle mesure ne retrouve pas, borne qui bouge sans raison : l'ancien reste.
"""
from __future__ import annotations

import copy
import os

import decide
from match import film_end

VERSION = 104
# "" : personne ; "films" : les films ; "tout" : films et series.
ETAPE = os.environ.get("OPED_REVOIR", "tout")
ESSAIS = 2                # lancements rates avant de garder l'ancien pour de bon
BOUGE_S = 0.5             # borne deja servie : elle reste ; au-dela, l'ecart est note
MEME_FICHIER_S = 0.5
MEME_HORLOGE_S = 0.02
# Page d'un film chez voir-anime, mal lue jusqu'au 30/12/2026 (resolve.mjs).
PAGE_MAL_LUE = "not in voir-anime page"
PAGE_LUE_DEPUIS = "2026-12-31T00:00:00"
CAUSES_PROCHES = {"couverture", "trou", "derive"}


def un_seul_episode(entry: dict) -> bool:
    return film_end.is_film(entry, film_end.FILM_MIN_S + 1)


def a_jour(e: dict | None) -> bool:
    return bool(e) and (max(e.get("algo_version") or 0, e.get("revu") or 0) >= VERSION)


def _recouvre(a: dict, b: dict) -> bool:
    commun = min(a["end"], b["end"]) - max(a["start"], b["start"])
    return commun >= 0.5 * max(1e-6, min(a["end"] - a["start"], b["end"] - b["start"]))


def mauvais_nom(e: dict) -> bool:
    """La meme chanson reconnue OP et ED au meme endroit, rangee du mauvais cote
    (One Piece 460-516). Les candidats sont en temps du fichier : a une seconde
    pres, comme la regle de recouvrement."""
    for k, autre in (("op", "ed"), ("ed", "op")):
        t = e.get(k)
        if not t or e.get(autre) or not e.get("duration"):
            continue
        place = "op" if (t["start"] + t["end"]) / 2 < e["duration"] / 2 else "ed"
        if place == autre and any(c["kind"] == autre and not c.get("reasons") and _recouvre(c, t)
                                  and abs((c["end"] - c["start"]) - (t["end"] - t["start"])) <= 0.1 * (t["end"] - t["start"])
                                  for c in e.get("candidates") or []):
            return True
    return False


def causes(e: dict) -> dict[str, str]:
    """{type manquant: cause}, pour les causes que la version 104 traite."""
    out = {}
    for k in ("op", "ed"):
        if e.get(k):
            continue
        for c in e.get("candidates") or []:
            r = set(c.get("reasons") or [])
            if c["kind"] == k and "reference_avec_dialogue" in r:
                out[k] = "scene"
            elif c["kind"] == k and r and r <= CAUSES_PROCHES:
                out.setdefault(k, "proche")
    return out


# Ne pas insister. Essai du 30/12 : dans un anime, la reprise recupere presque
# tout ou rien (meme reference, meme defaut). Apres VAIN_MESURES mesures sans un
# seul gain sur VAIN_EPISODES episodes, le reste de la tranche (les themes
# changent en cours de serie) garde son resultat.
VAIN_MESURES, VAIN_EPISODES, TRANCHE = 6, 3, 26
_vains: dict[int, set[tuple]] = {}


def note_vains(mal: int, recs: dict) -> None:
    n: dict[tuple, list] = {}
    for cle, r in list(recs.items()):
        if not isinstance(cle, tuple):
            continue
        for e in list((r.get("per_host") or {}).values()):
            for k, cause in (e.get("cherchait") or {}).items():
                x = n.setdefault((k, cause, cle[0] // TRANCHE), [0, set(), False])
                x[0] += 1
                x[1].add(cle[0])
                x[2] = x[2] or bool(e.get(k))
    _vains[mal] = {q for q, (m, eps, gain) in n.items() if not gain and m >= VAIN_MESURES and len(eps) >= VAIN_EPISODES}


def manque(entry: dict, ep: int, e: dict) -> bool:
    """Une partie propre se prouve par l'AUTRE langue (decide.clean_span) : sans
    elle, une reference avec scene n'a rien a gagner (0 sur 24 a l'essai)."""
    deux = len({s["lang"] for s in entry["seasons"]}) > 1
    vains = _vains.get(entry["mal_id"], ())
    return any((cause != "scene" or deux) and (k, cause, ep // TRANCHE) not in vains for k, cause in causes(e).items())


def a_revoir(entry: dict, ep: int, h: str, e: dict) -> bool:
    """AniZone attend la fin de son catalogue (mesures comptees par jour)."""
    if not ETAPE or h == "anizone" or a_jour(e):
        return False
    if film_end.is_film(entry, e.get("duration") or 0):
        return True
    return ETAPE == "tout" and (mauvais_nom(e) or manque(entry, ep, e))


def absence_a_revoir(entry: dict, rec: dict | None, h: str, vu: str) -> bool:
    if not ETAPE or h != "vidmoly-va" or vu >= PAGE_LUE_DEPUIS or not un_seul_episode(entry):
        return False
    if PAGE_MAL_LUE not in ((rec or {}).get("absent") or {}).get(h, ""):
        return False
    durees = [e["duration"] for e in (rec.get("per_host") or {}).values() if e.get("duration")]
    return not durees or max(durees) > film_end.FILM_MIN_S


def rate(vieux: dict, run_id: str, pourquoi: str, definitif: bool = False) -> dict:
    """La reprise n'a pas abouti : l'ancien resultat, et combien de lancements
    ont rate. `definitif` : le lecteur n'a plus cet episode, inutile d'insister."""
    n = vieux.get("revu_rates", 0) + (vieux.get("revu_run") != run_id)
    e = {**vieux, "revu_rates": n, "revu_run": run_id, "revu_pourquoi": pourquoi[:160]}
    if definitif or n >= ESSAIS:
        e["revu"] = VERSION
    return e


def _propre(e: dict) -> dict:
    return {k: v for k, v in e.items() if k not in ("revu_rates", "revu_run", "revu_pourquoi")}


def fusion(vieux: dict, neuf: dict) -> dict:
    """Le nouveau resultat, sans perdre ce que l'ancien servait. Ce qui a ete
    garde est ecrit dans `garde` : {type: [raison, debut, fin refuses]}."""
    sert = lambda e, k: bool(e.get(k)) and e[k].get("serve") is not False
    meme = (abs((vieux.get("duration") or 0) - (neuf.get("duration") or 0)) <= MEME_FICHIER_S
            and abs((vieux.get("clock_offset") or 0) - (neuf.get("clock_offset") or 0)) <= MEME_HORLOGE_S)
    renomme = decide.SAME_SONG in (neuf.get("notes") or []) or mauvais_nom(vieux)
    out, garde = copy.deepcopy(neuf), {}
    if c := causes(vieux):
        out["cherchait"] = c
    for k, autre in (("op", "ed"), ("ed", "op")):
        if not sert(vieux, k):
            continue
        a, b = vieux[k], neuf.get(k)
        if not sert(neuf, k):
            if renomme and neuf.get(autre) and _recouvre(a, neuf[autre]):
                continue  # meme chanson, rangee du bon cote
            garde[k] = ["perdu"]
        elif meme:
            debut, fin = abs(a["start"] - b["start"]), abs(a["end"] - b["end"])
            fin_de_film = k == "ed" and b.get("film_end") == "fin"
            if debut > BOUGE_S or fin > BOUGE_S and not fin_de_film:
                garde[k] = ["bouge", b["start"], b["end"]]
            else:
                # Essai du 30/12 : selon le lecteur compare, Your Name bougeait de
                # 0,25 s. Rien n'y est meilleur : l'ancienne borne reste, sauf la
                # fin d'un film.
                out[k] = copy.deepcopy(a)
                if fin_de_film:
                    out[k].update({x: b[x] for x in ("end", "from_end_end", "film_end") if x in b})
    if not garde:
        return out
    # Les bornes sont a l'horloge d'UN fichier : si le lecteur en sert un autre,
    # on ne melange pas les deux, l'ancien resultat reste entier.
    if not meme:
        return {**_propre(vieux), "revu": VERSION, "garde": {**garde, "fichier": [neuf.get("duration")]}}
    for k in garde:
        out[k] = copy.deepcopy(vieux[k])
    for k, autre in (("op", "ed"), ("ed", "op")):
        if k in garde and autre not in garde and out.get(autre) and _recouvre(out[k], out[autre]):
            garde[autre] = ["sur un garde", out[autre]["start"], out[autre]["end"]]
            if sert(vieux, autre):
                out[autre] = copy.deepcopy(vieux[autre])
            else:
                del out[autre]
    out["garde"] = garde
    return out
