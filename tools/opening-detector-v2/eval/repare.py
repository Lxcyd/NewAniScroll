"""Repare les lignes ecrites par l'ancien lot (avant le 13/12/2026), hors ligne.

    python -m eval.repare --anime-list <catalogue.json> --out <dossier catalogue>           # a blanc
    python -m eval.repare --anime-list <catalogue.json> --out <dossier catalogue> --write

L'ancien lot notait « lecteur_en_pause » et passait au suivant, y compris pour
des lecteurs qui ne pouvaient pas avoir l'episode. Ces lignes-la n'ont PAS
besoin d'etre reecrites : lot.reste et lot.normalise les lisent deja comme du
travail a faire (les recopier aurait ajoute 150 000 lignes a la branche).

Reste ce que la lecture ne peut pas deviner, les FAUSSES ABSENCES -> a refaire :
famille vidmoly « aucune source » (souvent un faux 404 par IP) et page lue sur
l'ancien domaine anime-sama.to.

AJOUT SEUL : une ligne corrigee est ajoutee, la derniere d'un episode fait foi.
Les resultats (lecteurs ecoutes) sont compares avant/apres : au moindre ecart,
rien n'est ecrit. Relancer ne fait rien de plus.
"""
from __future__ import annotations

import argparse
import collections
import json
from pathlib import Path

import lot

REPARE = "20261213"


def fausse_absence(h: str, why: str) -> bool:
    return (h in ("ansembed", "vidmoly-va") and "aucune source apres" in why) or \
        (h == "ansembed" and "episodes.js: direct failed" in why)


def corrige(entry: dict, season: dict, rec: dict) -> dict | None:
    """La ligne corrigee, ou None si elle est deja juste."""
    if rec.get("repare") == REPARE:
        return None
    poss = lot.hosts_of(entry, season)
    faux = [h for h, why in rec.get("absent", {}).items() if h in poss and fausse_absence(h, str(why))]
    if not faux:
        return None
    ph, absent = lot.normalise(entry, season, rec)
    for h in faux:
        del absent[h]
    return {**rec, "per_host": ph, "absent": absent, "repare": REPARE}


def resultats(rec: dict) -> str:
    return json.dumps({h: e for h, e in sorted(rec.get("per_host", {}).items()) if "detect_error" not in e}, sort_keys=True)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--anime-list", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--write", action="store_true")
    a = ap.parse_args()
    out = Path(a.out)
    lot.COMPACT = True
    avant, apres, n = collections.Counter(), collections.Counter(), collections.Counter()
    ajouts: list[tuple[Path, list[dict]]] = []
    for entry in json.load(open(a.anime_list, encoding="utf-8")):
        path = out / f"{entry['mal_id']}.jsonl"
        recs = lot.read_anime(path)
        avant.update(lot.anime_count(entry, recs))
        neufs = []
        for season, ep in lot.episodes_of(entry):
            rec = recs.get((ep, season["lang"]))
            fix = corrige(entry, season, rec) if rec else None
            if not fix:
                continue
            if resultats(lot.compact(fix)) != resultats(lot.compact(rec)):
                print(f"ECART {entry['mal_id']} ep{ep} {season['lang']} : rien n'est ecrit")
                return 1
            neufs.append(fix)
            recs[(ep, season["lang"])] = fix
            n["lignes corrigees"] += 1
        for r in recs.values():
            for e in (r.get("per_host") or {}).values():
                n["op"] += "op" in e
                n["ed"] += "ed" in e
        apres.update(lot.anime_count(entry, recs))
        if neufs:
            ajouts.append((path, neufs))
    print("avant :", dict(avant))
    print("apres :", dict(apres))
    print(dict(n))
    if not a.write:
        print("a blanc : rien n'est ecrit (--write)")
        return 0
    for path, neufs in ajouts:
        with open(path, "a", encoding="utf-8", newline="\n") as f:
            for r in neufs:
                f.write(json.dumps(lot.compact(r), ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"{len(ajouts)} fichiers completes")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
