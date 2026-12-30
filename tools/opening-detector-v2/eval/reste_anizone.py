"""Combien d'episodes AniZone ce passage GitHub peut-il mesurer ?

    python -m eval.reste_anizone <catalogue.json> <dossier catalogue> [--machines 3]

Rend `reste`, `quota`, `faits`, `frein`, `par_machine` (une ligne cle=valeur chacun).

Decision de Luc (29/12/2026) : tout se fait sur GitHub, par un vrai Chrome et Tor, a
rythme limite. 1 000 mesures par jour les deux premiers jours, 2 000 ensuite. Le maximum
d'avant le blocage du 16/12 etait de 1 681 en un jour, par 12 machines a la fois.
Seules les vraies mesures comptent : une VF recopiee ou une absence ne lit rien chez eux.
"""
import argparse
import datetime as dt
import json
from pathlib import Path

import lot

DEBUT = dt.date(2026, 12, 30)
QUOTA_DEBUT, JOURS_DEBUT = 1000, 2
QUOTA = 2000
QUOTA_FREIN = 500             # trop de refus : on ralentit de nous-memes
REFUS_PART, REFUS_MIN = 0.10, 10
PASSAGES = 4                  # par jour, un toutes les 6 h (worker-veille) : la charge s'etale


def quota_du(jour: dt.date) -> int:
    return QUOTA_DEBUT if (jour - DEBUT).days < JOURS_DEBUT else QUOTA


def activite(dossier: Path, maintenant: dt.datetime) -> tuple[int, int, int]:
    """(mesures d'aujourd'hui, mesures des 24 h, refus des 24 h), lus dans les lignes `partiel`."""
    jour, hier = maintenant.strftime("%Y-%m-%d"), (maintenant - dt.timedelta(days=1)).isoformat(timespec="seconds")
    auj = mes = ref = 0
    for f in dossier.glob("*.jsonl"):
        with open(f, encoding="utf-8", errors="replace") as lignes:
            for l in lignes:
                if '"partiel"' not in l[:40]:
                    continue
                try:
                    r = json.loads(l)
                except ValueError:
                    continue
                e, at = (r.get("per_host") or {}).get("anizone"), r.get("at") or ""
                if not e or at < min(hier, jour):
                    continue
                if lot.refus("anizone", e.get("detect_error", "")):
                    ref += at >= hier
                elif "detect_error" not in e and not e.get("copie_de"):
                    mes += at >= hier
                    auj += at >= jour
    return auj, mes, ref


def freine(mesures: int, refus: int) -> bool:
    return mesures + refus >= REFUS_MIN and refus > REFUS_PART * (mesures + refus)


def compte(liste: list[dict], dossier: Path) -> int:
    lot.HOSTS_SEULS[:] = ["anizone"]
    n = 0
    for e in liste:
        if not (e.get("anizone") or any(s.get("anizone") for s in e["seasons"])):
            continue
        recs = lot.read_anime(dossier / f"{e['mal_id']}.jsonl")
        if "sans_reference" in recs:
            continue
        n += sum(bool(lot.reste(e, s, ep, recs.get((ep, s["lang"])))["todo"]) for s, ep in lot.episodes_of(e))
    return n


def plan(reste: int, auj: int, mesures: int, refus: int, jour: dt.date, machines: int, heure: int = 0) -> dict:
    """La part perdue par une machine bloquee revient aux passages suivants du jour, deux
    parts au plus par passage, jamais au-dela du quota."""
    frein = freine(mesures, refus)
    quota = min(quota_du(jour), QUOTA_FREIN) if frein else quota_du(jour)
    part, passages = -(-quota // PASSAGES), max(1, PASSAGES - heure * PASSAGES // 24)
    passage = max(0, min(-(-(quota - auj) // passages), 2 * part)) if reste else 0
    return {"reste": reste, "quota": quota, "faits": auj, "frein": int(frein), "par_machine": -(-passage // machines)}


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("liste"), ap.add_argument("dossier"), ap.add_argument("--machines", type=int, default=3)
    a = ap.parse_args()
    t, d = dt.datetime.now(dt.timezone.utc).replace(tzinfo=None), Path(a.dossier)
    for k, v in plan(compte(json.loads(Path(a.liste).read_text(encoding="utf-8")), d), *activite(d, t), t.date(), a.machines, t.hour).items():
        print(f"{k}={v}")
