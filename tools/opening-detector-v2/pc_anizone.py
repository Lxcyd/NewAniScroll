"""AniZone mesure en fond par le PC de Luc (29/12/2026) : son CDN refuse GitHub (403).

    ./pc_anizone.sh start | etat | stop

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


def reste(e: dict) -> int:
    recs = lot.read_anime(OUT / f"{e['mal_id']}.jsonl")
    return lot.anime_count(e, recs, True)["lecteurs_restants"]


def main() -> int:
    signal.signal(signal.SIGTERM, arret)
    signal.signal(signal.SIGINT, arret)
    STOP.unlink(missing_ok=True)
    LISTE.parent.mkdir(exist_ok=True)
    lot.HOSTS_SEULS[:] = ["anizone"]
    git("pull", "-q", "--rebase", "origin", "oped-data", check=False)
    file = [(n, e) for e in lot.by_popularity(json.loads((DATA / "catalogue.json").read_text(encoding="utf-8")))
            if e.get("anizone") and not fini and (n := reste(e))]
    total, faits, debut, raison = sum(n for n, _ in file), 0, time.time(), "termine"

    def note(etat: str, titres: list[str] = ()) -> None:
        h = (time.time() - debut) / 3600
        ETAT.write_text(json.dumps({
            "etat": etat, "a": lot.now(), "a_faire_au_depart": total, "faits": faits, "heures": round(h, 2),
            "heures_restantes": round(h / faits * (total - faits), 1) if faits else None, "en_cours": list(titres)},
            ensure_ascii=False, indent=1), encoding="utf-8")

    while file and not fini:
        liste, n = [], 0
        while file and (not liste or n + file[0][0] <= PAR_LISTE):
            k, e = file.pop(0)
            liste.append(e)
            n += k
        LISTE.write_text(json.dumps(liste), encoding="utf-8")
        note("en cours", [e.get("title") or e["slug"] for e in liste])
        p = subprocess.Popen([sys.executable, "lot.py", "--anime-list", str(LISTE), "--out", str(OUT), "--hosts", "anizone",
                              "--retry-errors", "--no-archive", "--no-canary", "--sans-pause", "--compact", "--workers", "1"],
                             stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        refuse = False
        with open(D / "sortie.log", "w", encoding="utf-8") as f:
            for l in p.stdout:
                f.write(l)
                f.flush()
                refuse |= "[refus] anizone" in l
        p.wait()
        faits += n
        envoie()
        shutil.rmtree("cache", ignore_errors=True)  # references et empreintes de cette liste
        if refuse:
            raison = "AniZone refuse aussi le PC"
            subprocess.run(["notify-send", "AniScroll", raison + " : mesure arretee."], check=False)
            break
        if p.returncode and not fini:
            raison = f"lot.py sorti en code {p.returncode} (voir sortie.log)"
            break
    note("arrete" if fini else raison)
    STOP.unlink(missing_ok=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
