"""Bilan d'un passage du lot sur GitHub : quels lecteurs sont casses.

    python -m eval.ci_report <dossier out/catalogue> --since <ISO> --status <x.status.json> --json bilan.json

Lit les lignes ecrites depuis `--since` (champ `at`) et l'etat du lot. Un
lecteur est CASSE quand, sur ce passage, il a echoue au moins MIN_ESSAIS fois
et sur au moins la moitie de ses essais, ou s'il finit en pause (disjoncteur).
Il est RETABLI s'il a reussi au moins MIN_ESSAIS fois avec moins de 20 %
d'echecs. Entre les deux : rien a dire. Les absences (« pas propose pour cette
saison ») ne comptent pas : ce ne sont pas des pannes.

Le workflow fusionne les bilans de ses tranches et ouvre / ferme un ticket
GitHub par lecteur (mail a Luc) : le lot, lui, ne s'arrete jamais pour un seul
lecteur (lot.py --sans-pause, disjoncteur par lecteur).
"""
from __future__ import annotations

import argparse
import collections
import json
from pathlib import Path

MIN_ESSAIS = 5
# Pas une panne : la donnee n'existe pas encore (anizone : episode pas encore
# range par le cron anizone-seed). Compte a part, jamais « casse ».
ATTENTE = ("pas encore dans anizone_ep", "refuse cette machine")
# Pas une panne du LECTEUR : la famille Vidmoly rend 503 ou 404 pour une video
# effacee. Vrai seulement si un episode temoin a repondu pendant ce passage
# (`lecteurs_vivants` de l'etat, cf. lot.Lot.note).
VIDEO_MORTE = "aucune source apres"
CASSE_TAUX = 0.5
RETABLI_TAUX = 0.2


def bilan(out_dir: Path, since: str, status: Path | None) -> dict:
    ok = collections.Counter()
    err = collections.Counter()
    msgs: dict[str, collections.Counter] = collections.defaultdict(collections.Counter)
    lignes = muettes = 0
    attente = collections.Counter()
    mortes = collections.Counter()
    st = {}
    if status and status.exists():
        st = json.loads(status.read_text(encoding="utf-8"))
    vivants = st.get("lecteurs_vivants") or {}
    for f in sorted(out_dir.glob("*.jsonl")):
        vu: dict = {}  # (episode, langue, lecteur) -> derniere entree lue
        for l in f.open(encoding="utf-8"):
            try:
                d = json.loads(l)
            except ValueError:
                continue
            if "episode" not in d:
                continue
            cle = (d["episode"], d.get("lang"))
            neuf = (d.get("at") or "") >= since
            lignes += neuf
            es = [e.get("detect_error") for e in (d.get("per_host") or {}).values()]
            muettes += neuf and bool(es) and all(es)
            for h, e in (d.get("per_host") or {}).items():
                avant = vu.get(cle + (h,))
                vu[cle + (h,)] = e
                # Une reprise recopie les lecteurs deja faits : seul compte ce
                # qui a CHANGE pendant ce passage.
                if not neuf or e == avant or "copie_de" in e:
                    continue
                why = e.get("detect_error")
                if why and any(m in why for m in ATTENTE):
                    attente[h] += 1
                    continue
                if why and h in vivants and VIDEO_MORTE in why:
                    mortes[h] += 1
                    continue
                if why is None:
                    ok[h] += 1
                elif why != "lecteur_en_pause":
                    err[h] += 1
                    msgs[h][why[:140]] += 1
    en_pause = set((st.get("lecteurs_en_pause") or {}).keys())
    lecteurs = {}
    # Une pause due a la seule attente (anizone sans seed) n'est pas une casse.
    en_pause = {h for h in en_pause if err[h] or not attente[h]}
    for h in set(ok) | set(err) | en_pause | set(attente) | set(mortes):
        n = ok[h] + err[h]
        taux = err[h] / n if n else 0.0
        if (err[h] >= MIN_ESSAIS and taux >= CASSE_TAUX) or h in en_pause:
            etat = "casse"
        elif ok[h] >= MIN_ESSAIS and taux < RETABLI_TAUX:
            etat = "ok"
        else:
            etat = "indecis"
        lecteurs[h] = {"etat": etat, "ok": ok[h], "pannes": err[h], "en_pause": h in en_pause,
                       "attente": attente[h], "mortes": mortes[h], "erreurs": [m for m, _ in msgs[h].most_common(3)]}
    alertes = [a for a in st.get("alertes") or [] if a[:19] >= since[:19]]
    return {"since": since, "lignes": lignes, "muettes": muettes, "lecteurs": lecteurs, "alertes": alertes,
            "progres": st.get("progres") or 0, "restant": st.get("a_reprendre") or 0,
            "etat": st.get("etat"), "raison": st.get("raison")}


def fusion(bilans: list[dict]) -> dict:
    """Les tranches d'un meme passage -> un bilan (comptes sommes, etat recalcule)."""
    tot: dict[str, dict] = {}
    alertes = []
    somme = {k: sum(b.get(k) or 0 for b in bilans) for k in ("lignes", "muettes", "progres", "restant")}
    for b in bilans:
        alertes += b.get("alertes", [])
        for h, x in b.get("lecteurs", {}).items():
            t = tot.setdefault(h, {"ok": 0, "pannes": 0, "attente": 0, "mortes": 0, "en_pause": False, "erreurs": []})
            t["attente"] += x.get("attente", 0)
            t["mortes"] += x.get("mortes", 0)
            t["ok"] += x["ok"]
            t["pannes"] += x["pannes"]
            t["en_pause"] |= x["en_pause"]
            t["erreurs"] = (t["erreurs"] + [m for m in x["erreurs"] if m not in t["erreurs"]])[:3]
    for h, t in tot.items():
        n = t["ok"] + t["pannes"]
        taux = t["pannes"] / n if n else 0.0
        t["etat"] = ("casse" if (t["pannes"] >= MIN_ESSAIS and taux >= CASSE_TAUX) or t["en_pause"]
                     else "ok" if t["ok"] >= MIN_ESSAIS and taux < RETABLI_TAUX else "indecis")
    return somme | {"bilans": len(bilans), "lecteurs": tot, "alertes": alertes}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("out_dir", nargs="?")
    ap.add_argument("--since", default="")
    ap.add_argument("--status")
    ap.add_argument("--json", required=True)
    ap.add_argument("--fusion", nargs="*", help="bilans de tranches a fusionner (au lieu de lire un dossier)")
    a = ap.parse_args()
    if a.fusion is not None:
        b = fusion([json.loads(Path(p).read_text(encoding="utf-8")) for p in a.fusion])
    else:
        b = bilan(Path(a.out_dir), a.since, Path(a.status) if a.status else None)
    Path(a.json).write_text(json.dumps(b, ensure_ascii=False, indent=1), encoding="utf-8")
    for h, x in sorted(b["lecteurs"].items()):
        print(f"{h:<11} {x['etat']:<8} ok {x['ok']:<5} pannes {x['pannes']:<5} attente {x.get('attente', 0):<4} videos mortes {x.get('mortes', 0):<4}"
              + (" EN PAUSE" if x["en_pause"] else "") + (f"  {x['erreurs'][0][:90]}" if x["erreurs"] else ""))
    print(f"lignes {b['lignes']}, dont sans aucun resultat {b['muettes']} ; "
          f"lecteurs-episodes regles {b['progres']}, restants {b['restant']}")
    for al in b["alertes"]:
        print("alerte", al)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
