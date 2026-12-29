"""Les generiques d'AniZone sans telecharger sa video (30/12/2026).

AniZone refuse les machines de GitHub, mais notre base a deja ses sous-titres. Megaplay
en a aussi, et nous l'avons mesure. Les memes repliques donnent le decalage entre les
deux videos, juste AVANT et juste APRES chaque generique : s'il est le meme des deux
cotes, le generique mesure chez Megaplay tombe a cette place chez AniZone, meme si les
durees different (SnK ep 2 : -16,48 s). Un montage coupe entre les deux se voit, et on
s'abstient : pas de timing plutot qu'un timing faux.

    python soustitres.py --anime-list .. --out .. [--parts .. --tranche k/N] --max-minutes 60
    python soustitres.py ... --verifie 300     rien d'ecrit : compare aux vraies mesures

Ecrit des lignes `partiel` (cf. lot.read_anime) avec `deduit_de`. Un essai sans reponse
laisse une ligne `st_essai`, que tout le reste ignore, relue apres ESSAI_JOURS.
"""
from __future__ import annotations

import argparse
import collections
import datetime as dt
import json
import re
import statistics
import subprocess
import sys
import time
from pathlib import Path

import lot

VOISINES, VOISIN_S = 6, 300.0  # repliques regardees de chaque cote, et jusqu'ou
MIN_REPLIQUES = 3
ACCORD_S = 0.15      # entre repliques, et entre les deux cotes du generique
FIN_FICHIER_S = 120  # un ED sans replique apres lui doit finir la video
ESSAI_JOURS = 30
PAUSE_S = 0.5
PANNES_MAX = 5


def secondes(x: str) -> float:
    return sum(float(v) * 60 ** i for i, v in enumerate(reversed(x.replace(",", ".").split(":"))))


def norme(s: str) -> str:
    return re.sub(r"[\W_]", "", re.sub(r"\{[^}]*\}|<[^>]*>|\\[Nnh]", "", s).lower())


def repliques(b: str) -> list[tuple[float, str]]:
    """[(debut, texte)] d'un .ass ou d'un .vtt / .srt."""
    out = []
    if "Dialogue:" in b:
        for l in b.splitlines():
            f = l[9:].split(",", 9) if l.startswith("Dialogue:") else []
            if len(f) > 9:
                out.append((secondes(f[1]), norme(f[9])))
        return out
    for bloc in re.split(r"\n\s*\n", b.replace("\r", "")):
        if m := re.search(r"([\d:.,]+) --> [\d:.,]+[^\n]*\n([\s\S]*)", bloc):
            out.append((secondes(m[1]), norme(m[2])))
    return out


def decalages(az: list[dict], mp: list[dict]) -> list[tuple[float, float]]:
    """[(instant chez megaplay, decalage vers anizone)] : la paire de pistes de meme
    langue qui a le plus de repliques communes, texte unique de chaque cote."""
    meilleur: list = []
    for m in mp:
        M = repliques(m["b"])
        cm = collections.Counter(x for _, x in M)
        for a in az:
            if a["l"] != m["l"]:
                continue
            A = repliques(a["b"])
            ca, ou = collections.Counter(x for _, x in A), {x: t for t, x in A}
            p = sorted((t, ou[x] - t) for t, x in M if len(x) >= 6 and cm[x] == 1 and ca.get(x) == 1)
            if len(p) > len(meilleur):
                meilleur = p
    return meilleur


def cote(L: list[float]) -> float | None:
    """Le decalage d'un cote, si au moins deux repliques sur trois le confirment."""
    if len(L) < MIN_REPLIQUES:
        return None
    m = statistics.median(L)
    n = sum(abs(x - m) <= ACCORD_S for x in L)
    return m if n >= MIN_REPLIQUES and 3 * n >= 2 * len(L) else None


def deduis(kind: str, g: dict, duree_mp: float, P: list[tuple[float, float]]) -> tuple[dict | None, str]:
    """(generique a l'heure d'anizone, cas) ; None : on s'abstient, `cas` dit pourquoi."""
    avant = [d for t, d in P if g["start"] - VOISIN_S <= t <= g["start"]][-VOISINES:]
    apres = [d for t, d in P if g["end"] <= t <= g["end"] + VOISIN_S][:VOISINES]
    a, b = cote(avant), cote(apres)
    if a is not None and b is not None:
        if abs(a - b) > ACCORD_S:
            return None, "montage different"
        cas, d = "deux cotes", a
    elif a is not None and len(apres) < MIN_REPLIQUES and kind == "ed" and duree_mp - g["end"] <= FIN_FICHIER_S:
        cas, d = "ed final", a
    elif b is not None and len(avant) < MIN_REPLIQUES and kind == "op":
        cas, d = "op initial", b
    else:
        return None, "pas assez de repliques"
    x = {"start": round(g["start"] + d, 3), "end": round(g["end"] + d, 3), "ref": g.get("ref"), "serve": True, "cas": cas}
    return (x, cas) if x["start"] > -0.5 else (None, "avant le debut")


# Cas servis : ceux que --verifie a trouves surs (cf. devlog/oped.md).
CAS_SERVIS = {"deux cotes"}


class Pont:
    def __init__(self):
        self.p = subprocess.Popen(["node", "bridge/soustitres.mjs"], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                  stderr=subprocess.DEVNULL, text=True, encoding="utf-8")

    def demande(self, q: dict) -> dict:
        self.p.stdin.write(json.dumps(q) + "\n")
        self.p.stdin.flush()
        l = self.p.stdout.readline()
        if not l:
            raise RuntimeError("pont arrete")
        return json.loads(l)


def genes(e: dict | None) -> dict:
    return {k: e[k] for k in ("op", "ed") if e and "detect_error" not in e and e.get(k) and e[k].get("serve") is not False}


def taches(entry: dict, recs: dict, essais: dict, verifie: bool) -> list[tuple[dict, int, dict]]:
    out = []
    for s in entry["seasons"]:
        if s["lang"] != "vostfr" or "anizone" not in lot.hosts_of(entry, s):
            continue
        for ep in range(s["ep_start"], s["ep_end"] + 1):
            ph = (recs.get((ep, "vostfr")) or {}).get("per_host") or {}
            a, m = ph.get("anizone"), ph.get("megaplay")
            if not genes(m) or not m.get("duration") or not lot.bon_panneau(s, "megaplay", m):
                continue
            if verifie:
                if genes(a) and "deduit_de" not in a and "copie_de" not in a:
                    out.append((s, ep, m))
            elif not lot.reussi(a) and essais.get(ep, "") < (dt.datetime.now() - dt.timedelta(days=ESSAI_JOURS)).isoformat():
                out.append((s, ep, m))
    return out


def lis_essais(path: Path) -> dict:
    out = {}
    for l in path.read_text(encoding="utf-8", errors="replace").splitlines() if path.exists() else []:
        if '"st_essai"' in l:
            try:
                d = json.loads(l)
                out[d["st_essai"]] = d["at"]
            except (ValueError, KeyError):
                pass
    return out


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--anime-list", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--parts")
    ap.add_argument("--tranche")
    ap.add_argument("--max-minutes", type=float, default=60)
    ap.add_argument("--verifie", type=int, default=0, metavar="N")
    a = ap.parse_args(argv)
    out, fin = Path(a.out), time.time() + a.max_minutes * 60
    lot.COMPACT = False
    anime = [e for e in lot.by_popularity(json.loads(Path(a.anime_list).read_text(encoding="utf-8"))) if e.get("anizone")]
    if a.tranche:
        k, n = (int(x) for x in a.tranche.split("/"))
        if a.parts:
            # Un anime que le lot n'a plus a faire n'est dans aucune part : le reste par mal_id.
            parts = [set(p) for p in json.loads(Path(a.parts).read_text(encoding="utf-8"))["parts"]]
            ailleurs = set().union(*parts)
            anime = [e for e in anime if e["mal_id"] in parts[k] or e["mal_id"] not in ailleurs and e["mal_id"] % n == k]
        else:
            anime = [e for e in anime if e["mal_id"] % n == k]
    pont, c, pannes, ecarts, pires = Pont(), collections.Counter(), 0, collections.defaultdict(list), []
    for entry in anime:
        if time.time() > fin or pannes >= PANNES_MAX or a.verifie and c["demandes"] >= a.verifie:
            break
        mal, path = entry["mal_id"], out / f"{entry['mal_id']}.jsonl"
        recs = lot.read_anime(path)
        T = taches(entry, recs, lis_essais(path), bool(a.verifie))
        if a.verifie:
            T = T[:: max(1, len(T) // 6)]  # des animes varies plutot qu'un seul en entier
        for s, ep, m in T:
            if time.time() > fin or pannes >= PANNES_MAX:
                break
            dec = s.get("dec") or {}
            c["demandes"] += 1
            r = pont.demande({"id": f"{mal}:{ep}", "mal": mal, "ep": ep, "slug": entry["anizone"],
                              "azep": ep + int(dec.get("anizone") or 0), "mpep": ep + int(dec.get("megaplay") or 0)})
            if r.get("panne"):
                pannes += 1
                c["panne : " + re.sub(r"\d{4,}", "N", r["panne"])[:60]] += 1
                time.sleep(30 * pannes)
                continue
            pannes = 0
            time.sleep(PAUSE_S)
            trouve = {}
            if r.get("non"):
                c["non : " + r["non"]] += 1
            else:
                P = decalages(r["az"], r["mp"])
                for kind, g in genes(m).items():
                    x, cas = deduis(kind, g, m["duration"], P)
                    c[f"{kind} {cas}"] += 1
                    if x and r["duree"]:
                        x["end"] = min(x["end"], r["duree"])
                    if x and a.verifie:
                        vrai = genes(recs[(ep, "vostfr")]["per_host"]["anizone"]).get(kind)
                        if vrai:
                            e = max(abs(x["start"] - vrai["start"]), abs(x["end"] - vrai["end"]))
                            ecarts[f"{kind} {cas}"].append(e)
                            if e > 0.5:
                                pires.append((entry["slug"], mal, ep, kind, cas, round(x["start"] - vrai["start"], 2), round(x["end"] - vrai["end"], 2)))
                    elif x and cas in CAS_SERVIS:
                        x["start"] = max(0.0, x["start"])
                        trouve[kind] = x
            if a.verifie:
                continue
            if trouve:
                e = {"duration": r["duree"], "clock_offset": None, "algo_version": m.get("algo_version"), "deduit_de": "megaplay", **trouve}
                # Un seul fichier pour toutes les langues d'anizone : la VF a les memes bornes.
                langs = ["vostfr"] + [z["lang"] for z in entry["seasons"] if z["lang"] == "vf" and "fr" in r["son"]
                                      and z["ep_start"] <= ep <= z["ep_end"]
                                      and not lot.reussi(((recs.get((ep, "vf")) or {}).get("per_host") or {}).get("anizone"))][:1]
                for lang in langs:
                    lot.append(path, {"partiel": True, "mal_id": mal, "episode": ep, "lang": lang, "at": lot.now(),
                                      "per_host": {"anizone": e}, "absent": {}})
                    c["ecrits " + lang] += 1
            else:
                lot.append(path, {"st_essai": ep, "at": lot.now()})
    print("arret :", "megaplay refuse" if pannes >= PANNES_MAX else "temps ecoule" if time.time() > fin else "fini")
    for k, v in c.most_common():
        print(f"  {v:6} {k}")
    for k, L in sorted(ecarts.items()):
        print(f"VERIF {k:16} n={len(L):4} " + " ".join(f">{t}s {sum(x > t for x in L)}" for t in (.2, .5, 1, 2, 5)))
    for p in pires[:60]:
        print("PIRE", json.dumps(p))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
