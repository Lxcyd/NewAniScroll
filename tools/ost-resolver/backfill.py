#!/usr/bin/env python3
"""
Rattrapage : resout les OP/ED de TOUT le catalogue AnimeThemes, par lots.

    python backfill.py --limit 50           # 50 animes puis s'arrete
    python backfill.py --limit 50 --resume  # reprend ou on s'etait arrete
    python backfill.py --stats              # ou en est-on

Ecrit un JSONL incremental (une ligne par theme resolu), a passer ensuite a
tools/oped/import-oped-youtube.mjs.

POURQUOI PAR LOTS, ET PAS D'UNE TRAITE
Le parc fait ~4 900 animes et ~14 400 themes. A deux recherches par theme, un
passage complet represente ~29 000 requetes. Elles partent aujourd'hui vers une
instance Piped tenue benevolement : la lui envoyer d'un bloc serait en abuser,
et elle a deja rendu des 502 et des reponses vides sous une charge bien plus
faible (mesure). Le script avance donc par tranches, garde un journal de ce
qui est fait, et se reprend.

L'ALTERNATIVE, SI TU VEUX ALLER VITE
L'API YouTube officielle facture `search.list` 100 unites sur 10 000/jour, soit
100 recherches quotidiennes : 50 themes par jour, ~288 jours pour le parc. Le
rattrapage complet suppose donc soit une augmentation de quota accordee par
Google, soit ta propre instance Piped/Invidious. Le regime permanent, lui, ne
pose aucun probleme : ~14 nouveaux themes par semaine, contre 700 de budget.

REPRISE
`state.json` retient les ids AniList deja traites. Un anime traite n'est jamais
repris, meme s'il n'a rien donne — c'est la meme regle que la table : une
absence est un resultat, pas un trou a recreuser.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time

from resolve import (
    _graphql, fetch_themes, musicbrainz_artists, resolve_song, POLITE_DELAY,
)

ICI = os.path.dirname(os.path.abspath(__file__))
ETAT = os.path.join(ICI, "state.json")
SORTIE = os.path.join(ICI, "backfill.jsonl")

# Plus doux que le mode interactif : ce script tourne longtemps, sans personne
# devant. Ce qui est tolerable sur 15 titres ne l'est pas sur 5 000.
PAUSE_ENTRE_ANIMES = 3.0
# Autant d'animes de suite sans une seule reponse de la recherche : elle est en panne.
PANNES_MAX = 5


def charger_etat() -> dict:
    if os.path.exists(ETAT):
        with open(ETAT, encoding="utf-8") as fh:
            return json.load(fh)
    return {"faits": [], "curseur": None}


def sauver_etat(etat: dict) -> None:
    with open(ETAT, "w", encoding="utf-8") as fh:
        json.dump(etat, fh, ensure_ascii=False, indent=1)


def page_animes(curseur: str | None, taille: int = 100) -> tuple[list[dict], str | None]:
    """Une page du catalogue, avec l'id AniList (la cle de la table), et le curseur
    de la suivante (None : c'etait la derniere)."""
    d = _graphql(
        """query($apres: String, $n: Int!) { animeConnection(pagination: {first: $n, after: $apres},
          sort: [YEAR_DESC]) { pageInfo { hasNextPage endCursor }
          nodes { title { romaji } year resourcesV2 { site externalId } } } }""",
        {"apres": curseur, "n": taille},
    )  # les recents d'abord : ce qu'on cherche le plus
    # 30/12/2026 : AnimeThemes a renomme ses champs, l'erreur passait pour « catalogue
    # termine » et la tache est restee verte trois jours sans rien faire.
    if not (d or {}).get("animeConnection"):
        raise RuntimeError("AnimeThemes : page illisible (panne, ou API changee)")
    p = d["animeConnection"]
    out = []
    for a in p.get("nodes") or []:
        anilist = next(
            (r.get("externalId") for r in a.get("resourcesV2") or []
             if r.get("site") == "ANILIST" and r.get("externalId")),
            None,
        )
        if anilist:
            out.append({"name": (a.get("title") or {}).get("romaji"), "anilist_id": int(anilist),
                        "year": a.get("year")})
    info = p.get("pageInfo") or {}
    suite = info.get("endCursor") if info.get("hasNextPage") else None
    if suite and suite == curseur:
        raise RuntimeError("AnimeThemes : curseur bloque")
    return out, suite


def traiter(anime: dict, deja: set[str] | None = None) -> dict:
    """Resout un anime ; rend (compte par verdict, lignes).

    Les lignes sont ecrites d'un bloc par l'appelant, une fois l'anime FINI : la
    CI saute tout anime qui a deja un theme en base (`animes_faits`), un anime
    importe a moitie ne serait donc jamais complete."""
    themes = fetch_themes(anime["name"])
    themes = [t for t in themes if t.get("anilist_id") == anime["anilist_id"]]
    if deja:
        # Filtre au THEME, pas a l'anime : un ED ajoute plus tard sur une serie
        # deja traitee doit rester a faire.
        themes = [t for t in themes
                  if f"{t.get('anilist_id')}|{t.get('slot')}" not in deja]
    compte, lignes = {}, []

    for t in themes:
        t["artist_source"] = "animethemes" if t["artists"] else None
        if not t["artists"]:
            t["artists"] = musicbrainz_artists(t["title"], t["anime"])
            if t["artists"]:
                t["artist_source"] = "musicbrainz"

        r = resolve_song(t["title"], t["artists"], t["anime"],
                         artist_trusted=(t["artist_source"] != "musicbrainz"))
        r["artist_source"] = t["artist_source"]
        r.update({k: t.get(k) for k in
                  ("anime", "anilist_id", "slot", "title", "artists")})
        lignes.append(json.dumps(r, ensure_ascii=False) + "\n")
        compte[r["verdict"]] = compte.get(r["verdict"], 0) + 1

    return compte, lignes


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=25,
                    help="nombre d'animes a traiter avant de s'arreter")
    ap.add_argument("--resume", action="store_true",
                    help="repartir du journal plutot que du debut")
    ap.add_argument("--stats", action="store_true", help="etat et sortie")
    ap.add_argument("--skip-file", metavar="FICHIER",
                    help="paires 'ani_id|slug' deja traitees "
                         "(tools/oped/dump-resolved-ids.mjs). En CI c'est LA "
                         "source d'etat : le runner est jete, pas la table.")
    ap.add_argument("--out", metavar="FICHIER", help="JSONL de sortie")
    ap.add_argument("--max-minutes", type=float, default=0,
                    help="ne plus commencer d'anime apres ce delai (0 = sans limite)")
    args = ap.parse_args()
    fin = time.time() + args.max_minutes * 60 if args.max_minutes else float("inf")

    global SORTIE
    if args.out:
        SORTIE = args.out

    deja: set[str] = set()
    animes_faits: set[int] = set()
    if args.skip_file and os.path.exists(args.skip_file):
        with open(args.skip_file, encoding="utf-8") as fh:
            deja = set(json.load(fh))
        # Deux granularites, deux usages :
        #   - `animes_faits` fait AVANCER dans le parc sans re-interroger ce qui
        #     est fait (c'est ce qui rend une tranche quotidienne utile) ;
        #   - `deja` rattrape, au theme pres, un ED ajoute apres coup sur une
        #     serie deja traitee. Sans lui il resterait invisible pour toujours.
        animes_faits = {int(p.split("|")[0]) for p in deja if "|" in p}
        # Ceux dont une recherche n'avait pas repondu (API_FAIL) : a reprendre, sans
        # refaire leurs themes deja bons (ils restent dans `deja`).
        refaire = os.path.splitext(args.skip_file)[0] + ".refaire.json"
        if os.path.exists(refaire):
            with open(refaire, encoding="utf-8") as fh:
                a_refaire = {int(x) for x in json.load(fh)}
            animes_faits -= a_refaire
            print(f"{len(a_refaire)} anime(s) a reprendre (recherche restee sans reponse).")
        print(f"{len(deja)} theme(s) deja en base, sur {len(animes_faits)} anime(s).")

    etat = charger_etat() if args.resume or args.stats else {"faits": [], "curseur": None}
    faits = set(etat["faits"])

    if args.stats:
        n = 0
        if os.path.exists(SORTIE):
            with open(SORTIE, encoding="utf-8") as fh:
                lignes = [json.loads(l) for l in fh if l.strip()]
            n = len(lignes)
            from collections import Counter
            print("verdicts :", dict(Counter(l["verdict"] for l in lignes)))
        print(f"{len(faits)} anime(s) traite(s), {n} theme(s) resolu(s)")
        return 0

    total = {}
    traites = 0
    curseur = etat.get("curseur")
    pannes = 0

    with open(SORTIE, "a", encoding="utf-8") as sortie:
        while traites < args.limit and time.time() < fin:
            animes, suite = page_animes(curseur)

            for a in animes:
                if traites >= args.limit:
                    break
                if time.time() >= fin:
                    print("Temps ecoule : la suite au prochain passage.")
                    break
                if a["anilist_id"] in faits or a["anilist_id"] in animes_faits:
                    continue

                try:
                    compte, lignes = traiter(a, deja)
                except Exception as e:
                    print(f"  [ERREUR] {a['name']}: {e}")
                    continue

                sortie.writelines(lignes)
                sortie.flush()          # un plantage ne doit pas coûter le lot entier
                faits.add(a["anilist_id"])
                # Un anime sans theme ne coute qu'un appel et n'entre pas en base : compte
                # dans la tranche, il y revenait chaque nuit a la place d'un vrai.
                traites += 1 if lignes else 0
                if lignes:
                    pannes = pannes + 1 if set(compte) == {"API_FAIL"} else 0
                for k, v in compte.items():
                    total[k] = total.get(k, 0) + v
                resume = " ".join(f"{k}:{v}" for k, v in sorted(compte.items())) or "aucun theme"
                print(f"[{traites:4}/{args.limit}] {a['name'][:48]:48} {resume}")

                etat["faits"] = sorted(faits)
                etat["curseur"] = curseur
                sauver_etat(etat)
                if pannes >= PANNES_MAX:
                    break
                time.sleep(PAUSE_ENTRE_ANIMES)

            if pannes >= PANNES_MAX:
                print(f"\n{pannes} animes de suite sans reponse : recherche en panne, arret.")
                break
            if traites >= args.limit or time.time() >= fin:
                break
            if not suite:
                print("\nCatalogue termine.")
                break
            curseur = suite
            etat["curseur"] = curseur
            sauver_etat(etat)

    print(f"\n{traites} anime(s) traite(s) — verdicts {total}")
    print(f"Total cumule : {len(faits)} anime(s)")
    print(f"\nImporter avec :\n  node --env-file=.env.local "
          f"tools/oped/import-oped-youtube.mjs --in={SORTIE}")
    return 1 if total and set(total) == {"API_FAIL"} else 0


if __name__ == "__main__":
    sys.exit(main())
