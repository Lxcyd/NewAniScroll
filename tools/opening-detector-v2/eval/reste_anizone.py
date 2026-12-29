"""Combien d'episodes-langues AniZone restent a mesurer ? Un nombre, sur la sortie.

    python -m eval.reste_anizone <catalogue.json> <dossier catalogue>

GitHub ne mesure AniZone (par Tor) que s'il en reste peu : les nouveautes. Le
catalogue entier est fait par le PC de Luc (pc_anizone.py), 29/12/2026.
"""
import json
import sys
from pathlib import Path

import lot


def compte(liste: list[dict], dossier: Path) -> int:
    lot.HOSTS_SEULS[:] = ["anizone"]
    n = 0
    for e in liste:
        if not (e.get("anizone") or any(s.get("anizone") for s in e["seasons"])):
            continue
        recs = lot.read_anime(dossier / f"{e['mal_id']}.jsonl")
        if "sans_reference" in recs:
            continue
        for s, ep in lot.episodes_of(e):
            rec = recs.get((ep, s["lang"]))
            r = lot.reste(e, s, ep, rec)
            pourquoi = (((rec or {}).get("per_host") or {}).get("anizone") or {}).get("detect_error", "")
            # Refuse a GitHub : a faire aussi. « Pas encore en base » : non, rien a lire.
            n += bool(r["todo"]) or (bool(r["attente"]) and "refuse cette machine" in pourquoi)
    return n


if __name__ == "__main__":
    print(compte(json.loads(Path(sys.argv[1]).read_text(encoding="utf-8")), Path(sys.argv[2])))
