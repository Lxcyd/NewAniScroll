"""AniZone mesure en fond par le PC de Luc (29/12/2026) : son CDN refuse GitHub (403).

    ./pc_anizone.sh install | start | etat | stop | uninstall

Petites listes, les animes les plus populaires d'abord : lire tout le catalogue
(470 Mo) prend trop de memoire ici. Apres chaque liste, les lignes `partiel`
(cf. lot.read_anime) partent sur oped-data ; l'import de 06:30 UTC les met en base.
S'il est refuse aussi, il s'arrete et le dit : pas de contournement.
"""
from __future__ import annotations

import json
import os
import shutil
import signal
import subprocess
import sys
import time
from pathlib import Path

import lot

D = Path(os.environ["ANIZONE_DIR"])
DATA, LISTE, OUT = D / "data", D / "lot" / "liste.json", D / "data" / "catalogue"
ETAT, STOP = D / "etat.json", D / "data" / "catalogue.stop"
PAR_LISTE = 150  # episodes-langues : 15 a 40 min entre deux envois
ECHANTILLON = 3
fini = False


def arret(*_):
    global fini
    fini = True
    STOP.touch()  # lot.py finit l'episode en cours et sort


def git(*a, check=True):
    return subprocess.run(["git", "-C", str(DATA), *a], check=check, capture_output=True, text=True)


def envoie() -> None:
    git("add", "catalogue/*.jsonl")
    if git("diff", "--cached", "--quiet", check=False).returncode:
        git("commit", "-q", "-m", "lot OP/ED : AniZone depuis le PC")
    if not git("log", "--oneline", "origin/oped-data..HEAD").stdout:
        return
    for i in range(5):  # GitHub ecrit la meme branche ; les fichiers fusionnent (merge=union)
        if git("pull", "-q", "--rebase", "origin", "oped-data", check=False).returncode == 0 \
                and git("push", "-q", "origin", "HEAD:oped-data", check=False).returncode == 0:
            return
        git("rebase", "--abort", check=False)
        time.sleep(10 * (i + 1))
    print("envoi rate : il repartira avec la liste suivante", flush=True)


def a_faire(n: int) -> list[tuple[int, dict]]:
    """[(episodes, anime)] par popularite. n > 0 : l'echantillon seulement."""
    out = []
    for e in lot.by_popularity(json.loads((DATA / "catalogue.json").read_text(encoding="utf-8"))):
        if fini:
            break
        if not e.get("anizone"):
            continue
        recs = lot.read_anime(OUT / f"{e['mal_id']}.jsonl")
        if "sans_reference" in recs:
            continue
        k = sum(len(lot.echantillon(e, s, recs, "anizone", n)) for s in e["seasons"]) if n \
            else lot.anime_count(e, recs, True)["lecteurs_restants"]
        if k:
            out.append((k, e))
    return out


def passe(liste: list[dict], n: int) -> tuple[int, bool]:
    """(code de sortie de lot.py, refuse par AniZone)."""
    LISTE.write_text(json.dumps(liste), encoding="utf-8")
    p = subprocess.Popen([sys.executable, "lot.py", "--anime-list", str(LISTE), "--out", str(OUT), "--hosts", "anizone",
                          "--retry-errors", "--no-archive", "--no-canary", "--sans-pause", "--compact", "--workers", "1",
                          "--echantillon", str(n)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    refuse = False
    with open(D / "sortie.log", "w", encoding="utf-8") as f:
        for l in p.stdout:
            f.write(l)
            f.flush()
            refuse |= "[refus] anizone" in l
    p.wait()
    shutil.rmtree("cache", ignore_errors=True)  # references et empreintes de cette liste
    return p.returncode, refuse


def main() -> int:
    signal.signal(signal.SIGTERM, arret)
    signal.signal(signal.SIGINT, arret)
    STOP.unlink(missing_ok=True)
    LISTE.parent.mkdir(exist_ok=True)
    lot.HOSTS_SEULS[:] = ["anizone"]
    envoie()  # ce qu'une coupure de courant aurait laisse ici
    git("pull", "-q", "--rebase", "origin", "oped-data", check=False)
    raison, sautes = "termine", []
    # D'abord 3 episodes par anime : assez pour que le site reprenne les autres
    # d'un lecteur prouve identique (lib/skip/memeDuree.ts). Ensuite tout le reste.
    for n, nom in ((ECHANTILLON, "3 episodes par anime"), (0, "tout le reste")):
        file = a_faire(n)
        total, faits, debut, suite = sum(k for k, _ in file), 0, time.time(), 0

        def note(etat: str, titres: list[str] = ()) -> None:
            h = (time.time() - debut) / 3600
            ETAT.write_text(json.dumps({
                "etat": etat, "etape": nom, "a": lot.now(), "a_faire_dans_cette_etape": total, "faits": faits,
                "heures": round(h, 2), "heures_restantes": round(h / faits * (total - faits), 1) if faits else None,
                "sautes": sautes, "en_cours": list(titres)}, ensure_ascii=False, indent=1), encoding="utf-8")

        while file and not fini and raison == "termine":
            liste, k = [], 0
            while file and (not liste or k + file[0][0] <= PAR_LISTE):
                x, e = file.pop(0)
                liste.append(e)
                k += x
            note("en cours", [e.get("title") or e["slug"] for e in liste])
            code, refuse = passe(liste, n)
            # Tue ou plante (memoire) : un anime a la fois, et le fautif est saute.
            if code not in (0, 2) and not fini and not refuse:
                for e in liste:
                    code, refuse = passe([e], n)
                    if fini or refuse:
                        break
                    suite = 0 if code in (0, 2) else suite + 1
                    if suite:
                        sautes.append(e["mal_id"])
                    if suite >= 5:
                        raison = f"5 animes de suite en echec (code {code}, voir sortie.log)"
                        break
            faits += k
            envoie()
            if refuse:
                raison = "AniZone refuse aussi le PC"
                subprocess.run(["notify-send", "AniScroll", raison + " : mesure arretee."], check=False)
        note("arrete" if fini else raison)
        if fini or raison != "termine":
            break
    STOP.unlink(missing_ok=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
