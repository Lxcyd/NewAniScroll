"""Lot CATALOGUE : tout le catalogue, sur des semaines, sans rien pouvoir perdre.

    python lot.py --anime-list out/catalogue.json --out out/catalogue [--limit 20]

Lance par le superviseur lot.ps1, qui le relance s'il tombe. Ce que ce fichier
garantit (plan du 03/10/2026) :

- UN FICHIER PAR ANIME (out/catalogue/<mal>.jsonl), en ajout seul : une ligne
  par episode-langue ; une reprise ajoute une ligne, la derniere fait foi.
  Rien ici ne supprime un resultat.
- Reprise : relancer la meme commande. Un episode est fini quand CHAQUE lecteur
  possible (adapter.possibles) a un resultat, une absence prouvee, ou
  ESSAIS_MAX passages rates (« abandonne », motif garde). Cf. `reste`.
- Le son de chaque candidat est archive (archive.py) et les bornes sont
  calculees dessus : toute regle se rejoue hors ligne (eval/replay.py).
- Les telechargements sont supprimes des qu'un lecteur-episode est ecrit.
- Une panne n'est jamais une absence : `detect_error`, essais repetes (cf.
  ATTEMPTS), reprise en fin d'anime puis aux lancements suivants.
- Un lecteur en panne 10 fois d'affilee sur 3 animes differents est mis en
  pause (30 min, 1 h, 2 h). UNE PAUSE N'ECRIT RIEN : l'episode reste a faire et
  le lot y revient quand elle finit (13/12/2026 : elle ecrivait
  « lecteur_en_pause » et passait au suivant ; 67 000 episodes sautes).
- Sentinelles et temoins (eval/sentinels.py) : sortie en pause, code 3.
- Etat lisible a tout instant : out/catalogue.status.json et .txt.
- Aucun appel a aniscroll.com ; le Worker Cloudflare est contourne
  (bridge/resolve.mjs, OPED_DIRECT), plafond quotidien si repli.

Codes de sortie : 0 fini, 2 arret demande (fichier .stop, --max-minutes),
3 pause sur sentinelle (ne pas relancer sans regarder), autre : plantage.
"""
from __future__ import annotations

import argparse
import collections
import copy
import ctypes
import datetime as dt
import faulthandler
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import traceback
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FutureTimeout
from pathlib import Path

HERE = Path(__file__).resolve().parent
os.chdir(HERE)  # tous les caches sont relatifs au dossier du detecteur

# Avant d'importer la couche de telechargement : elle lit ces variables a
# l'import. Temporaires sur D: (13 To de passage, pas sur le SSD), repli C:.
TMP_ROOT = Path(os.environ.get("OPED_TMP", r"D:\oped-tmp"))
if "OPED_HLS_CACHE" not in os.environ:
    try:
        (TMP_ROOT / "hls").mkdir(parents=True, exist_ok=True)
        os.environ["OPED_HLS_CACHE"] = str(TMP_ROOT / "hls")
    except OSError:
        pass
os.environ.setdefault("OPED_DIRECT", "1")
# Plafond de debit, en Mo/s, modifiable pendant que le lot tourne : ecrire un
# nombre dans out/debit.txt (vide ou absent : pas de plafond). Relu toutes les 30 s.
os.environ.setdefault("OPED_RATE_FILE", str(HERE / "out" / "debit.txt"))

import archive  # noqa: E402
import decide  # noqa: E402
import revoir  # noqa: E402
import run  # noqa: E402
from eval import sentinels  # noqa: E402
from fetch import hls_cache, stats  # noqa: E402
from fetch.episode import stream_duration  # noqa: E402
from fetch.adapter_aniscroll import MULTI_HOSTS, SANS_PAGE_AS, possibles, resolve_episodes_multi  # noqa: E402
import lecteurs  # noqa: E402
from fetch.episode import CACHE as EP_CACHE  # noqa: E402
from fetch.errors import ProcessKilled  # noqa: E402
from refs import animethemes  # noqa: E402
from refs.bank import load as load_refs  # noqa: E402

# Essais d'un lecteur en panne : 2 sur le champ (15 s d'ecart), puis 2 passes
# de reprise en fin d'anime, a 2 essais chacune — 6 au plus, etales dans le
# temps. Mesure du 02/10/2026 (Railgun S, ansembed en 504) : attendre 60 puis
# 180 s DANS l'episode tenait un des 3 fils du lot et divisait le debit par
# trois, pour une panne que la reprise, quelques minutes plus tard, regle mieux.
ATTEMPTS = 2
WAITS_S = (15,)
RETRY_PASSES = 2
HOST_TIMEOUT_S = 900          # plafond d'un lecteur-episode, tous essais ffmpeg compris
BREAKER_FAILS = 10
BREAKER_ANIMES = 3            # ... et sur au moins 3 animes : un anime mort n'est pas un lecteur mort
BREAKER_REFAILS = 3           # juste apres une pause : 3 echecs suffisent pour en reprendre une
ESSAIS_MAX = 4                # lancements rates avant d'abandonner un lecteur sur un episode
ATTENTE = "attente: "         # donnee pas encore la (anizone_ep) : ni panne ni absence
ATTENTE_JOURS = 3             # ... redemandee au plus tous les 3 jours
BREAKER_PAUSE_S = (1800, 3600, 7200)
SANS_ADRESSE = ("pas de flux pour cet episode", "lecteur impossible")
REFUS_MAX = 5                 # --hosts : episodes DIFFERENTS refuses de suite avant l'arret complet
MIN_FREE_BYTES = 10 * 1024 ** 3
WORKER_DAILY_CAP = 5000
CANARY_EVERY_S = 2 * 3600
BACKUPS = [Path(p) for p in os.environ.get("OPED_BACKUPS", r"D:\oped-backup;H:\oped-backup").split(";") if p]

_io = threading.Lock()


def now() -> str:
    return dt.datetime.now().isoformat(timespec="seconds")


LOG: Path | None = None


def log(msg: str) -> None:
    line = f"{now()} {msg}"
    print(line, flush=True)
    if LOG:
        try:
            with open(LOG, "a", encoding="utf-8") as f:
                f.write(line + "\n")
        except OSError:
            pass


# ── Fichiers par anime ───────────────────────────────────────────────────────

def read_anime(path: Path) -> dict:
    """{(episode, langue): derniere ligne}. Une ligne illisible (arret brutal en
    pleine ecriture) est ignoree : l'episode sera refait.
    Une ligne `partiel` (--hosts, le PC de Luc) n'a que ses lecteurs : ses
    resultats completent la derniere ligne entiere, ou qu'ils soient dans le
    fichier — GitHub peut avoir ecrit apres, sans les connaitre."""
    out: dict = {}
    partiels: list[dict] = []
    if not path.exists():
        return out
    for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        try:
            r = json.loads(line)
        except ValueError:
            continue
        if r.get("sans_reference"):
            out["sans_reference"] = r
        elif r.get("partiel"):
            partiels.append(r)
        elif "episode" in r:
            out[(r["episode"], r["lang"])] = r
    for p in partiels:
        k = (p["episode"], p["lang"])
        r = out.get(k) or {x: v for x, v in p.items() if x not in ("partiel", "per_host", "absent")}
        ph, absent = dict(r.get("per_host", {})), dict(r.get("absent", {}))
        for h, e in p.get("per_host", {}).items():
            if "detect_error" not in e or not reussi(ph.get(h)):
                ph[h] = e
                absent.pop(h, None)
        for h, why in p.get("absent", {}).items():
            if not reussi(ph.get(h)):
                ph.pop(h, None)
                absent[h] = why
        # Date propre a ces lecteurs : `at` rajeunirait les absences des autres (cles_depuis).
        dates = {**r.get("at_partiel", {}), **{h: p.get("at") or "" for h in (*p.get("per_host", {}), *p.get("absent", {}))}}
        out[k] = {**r, "per_host": ph, "absent": absent, "at_partiel": dates}
    return out


def vu_le(rec: dict | None, h: str) -> str:
    return max((rec or {}).get("at") or "", ((rec or {}).get("at_partiel") or {}).get(h, ""))


def jamais_cherche(season: dict, rec: dict | None, h: str) -> bool:
    """Absence notee quand la fiche n'avait pas encore l'adresse de ce lecteur :
    `cles_depuis` le date. Sans date, seul le PC (--hosts) rouvre : un vrai essai
    d'anizone dit pourquoi il a echoue, « pas de flux » tout court = pas d'adresse."""
    depuis = (season.get("cles_depuis") or {}).get(h)
    return bool(depuis and vu_le(rec, h) < depuis) or \
        h in HOSTS_SEULS and (rec or {}).get("absent", {}).get(h, "").startswith(SANS_ADRESSE)


def reussi(e: dict | None) -> bool:
    return bool(e) and "detect_error" not in e


COMPACT = False  # --compact (lot sur GitHub, 02/12/2026)


# Champs d'un generique relus par quelqu'un : l'import en base (bornes, serve,
# source, votes, from_end_*, confirmed_by_video), les sentinelles (ref, music,
# audio_exact), eval.status, le site en local. Le reste (silences de tete et
# de queue, `env`, `img`...) n'est que du diagnostic.
_KEEP_HIT = {"start", "end", "serve", "source", "ref", "kind", "ref_dur", "coverage", "audio_exact",
             "music", "confirmed_by_video", "from_end_start", "from_end_end", "votes",
             "align_status", "low_confidence", "tail_only", "dirty_ref", "film_end"}
_KEEP_VRAI = {"clean_zone", "placed"}  # seulement quand ils disent quelque chose


def compact(rec: dict) -> dict:
    """Une ligne sans ses diagnostics (mesure sur les 14 208 lignes du lot :
    69 Mo -> ~30 Mo, ~2 Mo une fois compresse par git). On garde ce que lisent l'import en base
    (tools/oped/import-oped-host-skips.mjs), le site en local, les
    sentinelles, eval.status, la recopie VO/VF et le guidage d'une reprise
    (run.plan_from : start/end/kind/reasons des candidats).
    Ote : `env` des generiques (jamais relu), le detail des candidats et de
    `timing`, et `archive`/`fenetres` quand il n'y a pas d'archive (rien a
    rejouer sans elle)."""
    out = dict(rec)
    if isinstance(rec.get("absent"), dict):
        out["absent"] = {h: str(w)[:90] for h, w in rec["absent"].items()}
    ph = {}
    for h, e in (rec.get("per_host") or {}).items():
        e = dict(e)
        for s in ("op", "ed"):
            if isinstance(e.get(s), dict):
                e[s] = {k: v for k, v in e[s].items() if k in _KEEP_HIT or k in _KEEP_VRAI and v}
        if "candidates" in e:
            e["candidates"] = [{k: c.get(k) for k in ("start", "end", "kind", "reasons")}
                               for c in e["candidates"] or []]
        if isinstance(e.get("timing"), dict):
            t = e["timing"]
            e["timing"] = {"niveau": t.get("niveau"), "total_s": t.get("total_s"),
                           "reseau": {"octets": (t.get("reseau") or {}).get("octets", 0)}}
        if not e.get("archive"):
            e.pop("archive", None)
            e.pop("fenetres", None)
        if isinstance(e.get("detect_error"), str):
            e["detect_error"] = e["detect_error"][:200]
        ph[h] = e
    if "per_host" in rec:
        out["per_host"] = ph
    return out


def append(path: Path, rec: dict) -> None:
    if COMPACT:
        rec = compact(rec)
    path.parent.mkdir(parents=True, exist_ok=True)
    with _io, open(path, "a", encoding="utf-8") as f:
        f.write(json.dumps(rec, ensure_ascii=False, separators=(",", ":") if COMPACT else None) + "\n")
        f.flush()
        os.fsync(f.fileno())


def write_atomic(path: Path, text: str) -> None:
    tmp = path.with_name(path.name + f".part{os.getpid()}")
    tmp.write_text(text, encoding="utf-8")
    for _ in range(5):  # un lecteur de l'etat peut tenir le fichier une fraction de seconde
        try:
            tmp.replace(path)
            return
        except PermissionError:
            time.sleep(0.2)
    tmp.unlink(missing_ok=True)


def episodes_of(entry: dict) -> list[tuple[dict, int]]:
    out = []
    for season in entry["seasons"]:
        for ep in season.get("episodes") or range(season["ep_start"], season["ep_end"] + 1):
            out.append((season, ep))
    return out


def errors_of(rec: dict) -> list[str]:
    return [h for h, e in rec.get("per_host", {}).items() if "detect_error" in e]


def has_result(rec: dict | None) -> bool:
    return bool(rec) and any("detect_error" not in e for e in rec.get("per_host", {}).values())


def keys_of(entry: dict, season: dict) -> dict:
    """Les cles de chaque lecteur pour cette saison (cf. adapter.possibles).
    slug "-" = pas de page anime-sama (fiche ajoutee pour ses autres lecteurs) :
    jamais pris pour un slug voir-anime. Une saison peut porter son propre slug
    (suite rangee sous la fiche anime-sama de la saison 1)."""
    return {"slug": season.get("slug") or entry["slug"], "mal_id": entry["mal_id"],
            "va_slug": season.get("va_slug") or entry.get("va_slug") or (entry["slug"] if entry["slug"] != "-" else None),
            "frembed": season.get("frembed"), "anizone": season.get("anizone") or entry.get("anizone")}


def hosts_of(entry: dict, season: dict) -> list[str]:
    return possibles(MULTI_HOSTS, lang=season["lang"], **keys_of(entry, season))


def bon_panneau(season: dict, h: str, e: dict) -> bool:
    """Ce resultat a-t-il ete mesure sur la video que le site sert ? `exige` (export
    de la liste) nomme le panneau et le decalage d'une suite rangee en fin de
    dossier ; une entree sans `panneau` date d'avant, quand le lot ignorait le
    decalage et mesurait la partie 1 (~1 500 minutages faux, 28/12/2026)."""
    x = (season.get("exige") or {}).get(h)
    return not x or e.get("panneau") == x


def jumeau(entry: dict, lang: str | None, ep: int, recs: dict) -> dict | None:
    """La ligne de l'autre langue, sans ce qui vient d'un mauvais panneau."""
    rec = recs.get((ep, lang))
    s = next((s for s, n in episodes_of(entry) if s["lang"] == lang and n == ep), None) if rec else None
    if not s or not s.get("exige"):
        return rec
    return {**rec, "per_host": {h: e for h, e in rec.get("per_host", {}).items() if bon_panneau(s, h, e)}}


HOSTS_SEULS: list[str] = []  # --hosts : ce lancement ne fait que ces lecteurs


def laisses() -> set[str]:
    """OPED_LAISSE : lecteurs qu'une autre machine fait (AniZone : job `anizone`)."""
    return {h for h in os.environ.get("OPED_LAISSE", "").split(",") if h}


NOUVEAU_JOURS = 10


def nouveaute(entry: dict, recs: dict, path: Path) -> bool:
    """--hosts : passe avant le catalogue ? Un episode qui vient de sortir (il en manque
    peu, les autres sont mesures), ou un anime que le lot ne connait que depuis peu."""
    if "sans_reference" in recs:
        return False
    manque = faits = 0
    for s, ep in episodes_of(entry):
        r = recs.get((ep, s["lang"]))
        manque += bool(reste(entry, s, ep, r)["todo"])
        faits += any(reussi((r or {}).get("per_host", {}).get(h)) for h in HOSTS_SEULS)
    if not manque or manque > 26:
        return False
    if faits and manque <= 6:  # 3 episodes, VO et VF
        return True
    try:
        with open(path, encoding="utf-8") as f:
            ne = dt.datetime.fromisoformat(json.loads(f.readline())["at"])
    except FileNotFoundError:
        return True
    except (OSError, ValueError, KeyError):
        return False
    return (dt.datetime.now() - ne).days < NOUVEAU_JOURS


def refus(h: str, why: str) -> bool:
    """AniZone refuse la MACHINE (403 a tout ce qui vient de GitHub depuis le
    28/12/2026), pas l'episode : ni panne ni essai rate, le PC de Luc le fera."""
    return h == "anizone" and "HTTP Error 403" in why


def panne_du_blocage(h: str, e: dict | None) -> bool:
    """« Anime en panne » d'avant le 30/12/2026 : le blocage d'AniZone (16-29/12), le code 403
    coupe du message. 1 369 lecteurs-episodes abandonnes a tort sur 32 animes. Ensuite le code
    reste lisible (`episode`) et la regle ordinaire vaut."""
    return h == "anizone" and (e or {}).get("detect_error", "").startswith("anime_en_panne") \
        and e.get("run", "") < "20261230"


def deja_refuse(entry: dict, recs: dict) -> bool:
    """--hosts : un episode de cet anime attend depuis un refus de la machine ?"""
    return any(refus(h, e.get("detect_error", "")) or panne_du_blocage(h, e)
               for s, ep in episodes_of(entry)
               for h, e in ((recs.get((ep, s["lang"])) or {}).get("per_host") or {}).items() if h in HOSTS_SEULS)


def echantillon(entry: dict, season: dict, recs: dict, h: str, n: int) -> set[int]:
    """Les episodes a mesurer pour qu'une saison en ait `n` sur ce lecteur, bien
    repartis (debut, milieu, fin). Assez pour prouver qu'un autre lecteur a le
    meme fichier (lib/skip/memeDuree.ts du site) ; le reste vient apres."""
    eps = range(season["ep_start"], season["ep_end"] + 1)
    e = lambda ep: ((recs.get((ep, season["lang"])) or {}).get("per_host") or {}).get(h)
    manque = n - sum(reussi(e(ep)) for ep in eps)
    if manque <= 0:
        return set()
    # Un autre lecteur mesure cet episode : seul lui peut etre compare, et il existe.
    libres = [ep for ep in eps if h in reste(entry, season, ep, recs.get((ep, season["lang"])), True)["todo"]
              and has_result(recs.get((ep, season["lang"])))]
    k = min(manque, len(libres))
    return {libres[(2 * i + 1) * len(libres) // (2 * k)] for i in range(k)}


def reste(entry: dict, season: dict, ep: int, rec: dict | None, abandons: bool = False) -> dict[str, list[str]]:
    """Ce qui manque a un episode, par lecteur POSSIBLE :
    - todo    : a faire (jamais passe, ou en panne avec des essais restants) ;
    - attente : la donnee n'est pas encore la, rien a faire aujourd'hui ;
    - abandon : ESSAIS_MAX lancements rates."""
    out: dict[str, list[str]] = {"todo": [], "attente": [], "abandon": []}
    ph, absent = (rec or {}).get("per_host", {}), (rec or {}).get("absent", {})
    for h in hosts_of(entry, season):
        if (HOSTS_SEULS and h not in HOSTS_SEULS) or h in laisses():
            continue
        e = ph.get(h)
        if e and not bon_panneau(season, h, e):
            out["todo"].append(h)
            continue
        if e and "detect_error" not in e:
            if revoir.a_revoir(entry, ep, h, e):
                out["todo"].append(h)
            continue
        if not e and h in absent:
            if jamais_cherche(season, rec, h) or revoir.absence_a_revoir(entry, rec, h, vu_le(rec, h)):
                out["todo"].append(h)
            continue
        why = (e or {}).get("detect_error", "")
        if HOSTS_SEULS and (refus(h, why) or panne_du_blocage(h, e)):
            out["todo"].append(h)  # la machine etait refusee, pas l'episode : le job dedie le reprend
            continue
        if why.startswith(ATTENTE):
            try:
                age = dt.datetime.now() - dt.datetime.fromisoformat(vu_le(rec, h))
            except ValueError:
                age = dt.timedelta(days=999)
            out["todo" if abandons or age.days >= ATTENTE_JOURS else "attente"].append(h)
        elif (e or {}).get("essais", 0) >= ESSAIS_MAX and not abandons:
            out["abandon"].append(h)
        else:
            out["todo"].append(h)
    return out


def normalise(entry: dict, season: dict, rec: dict | None) -> tuple[dict, dict]:
    """(per_host, absent) d'une ligne, sans les fausses pauses : un lecteur
    impossible est absent, un lecteur en pause n'est simplement pas fait. Les
    resultats ne sont jamais touches, meme d'un lecteur retire depuis, sauf ceux
    d'un mauvais panneau (`bon_panneau`)."""
    ph = dict((rec or {}).get("per_host", {}))
    absent = dict((rec or {}).get("absent", {}))
    poss = hosts_of(entry, season)
    for h in list(absent):
        if h in poss and h not in ph and (jamais_cherche(season, rec, h)
                                          or revoir.absence_a_revoir(entry, rec, h, vu_le(rec, h))):
            del absent[h]  # cf. `reste` : une ligne reecrite ne doit pas la rajeunir
    for h, e in list(ph.items()):
        why = e.get("detect_error")
        if not bon_panneau(season, h, e):
            del ph[h]
            continue
        if why is None:
            continue
        if h not in poss or why == "lecteur_en_pause":
            del ph[h]
        elif "pas encore dans anizone_ep" in why and not why.startswith(ATTENTE):
            ph[h] = {"detect_error": ATTENTE + why}
        elif not why.startswith(ATTENTE) and "essais" not in e:
            ph[h] = {**e, "essais": 1}
    for h in MULTI_HOSTS:
        if h not in poss and h not in ph:
            absent.setdefault(h, "lecteur impossible (pas de cle pour cet episode)")
    return ph, absent


def anime_count(entry: dict, recs: dict, abandons: bool = False) -> dict:
    """Les episodes-langues d'un anime, ranges UNE fois chacun, et le nombre de
    lecteurs-episodes encore a faire (`lecteurs_restants`)."""
    c = dict.fromkeys(("total", "ecoutes", "sans_lecteur", "a_faire", "attente", "abandonnes", "lecteurs_restants"), 0)
    if "sans_reference" in recs:
        return c
    revoir.note_vains(entry["mal_id"], recs)
    for season, ep in episodes_of(entry):
        rec = recs.get((ep, season["lang"]))
        r = reste(entry, season, ep, rec, abandons)
        c["total"] += 1
        c["lecteurs_restants"] += len(r["todo"])
        c["ecoutes" if has_result(rec) else "a_faire" if r["todo"] else "attente" if r["attente"]
          else "abandonnes" if r["abandon"] else "sans_lecteur"] += 1
    return c


def ledger_entry(entry: dict, recs: dict) -> dict:
    """Etat d'un anime, calcule depuis son fichier : jamais la seule trace."""
    title = entry.get("title") or entry["slug"]
    if "sans_reference" in recs:
        return {"mal_id": entry["mal_id"], "titre": title, "etat": "sans_reference", "le": recs["sans_reference"].get("at")}
    langs: dict = {}
    hosts: dict = {}
    versions, last = set(), None
    for season, ep in episodes_of(entry):
        lg = langs.setdefault(season["lang"], {"attendus": 0, "faits": 0, "a_reprendre": 0, "en_attente": 0})
        lg["attendus"] += 1
        r = recs.get((ep, season["lang"]))
        m = reste(entry, season, ep, r)
        lg["faits"] += not m["todo"] and not m["attente"]
        lg["a_reprendre"] += bool(m["todo"])
        lg["en_attente"] += bool(m["attente"]) and not m["todo"]
        if not r:
            continue
        last = max(last or "", r.get("at") or "")
        for h, e in r.get("per_host", {}).items():
            x = hosts.setdefault(h, {"ok": 0, "op": 0, "ed": 0, "pannes": 0, "absents": 0})
            if "detect_error" in e:
                x["pannes"] += 1
            else:
                x["ok"] += 1
                x["op"] += "op" in e
                x["ed"] += "ed" in e
                versions.add(e.get("algo_version"))
        for h in r.get("absent", {}):
            hosts.setdefault(h, {"ok": 0, "op": 0, "ed": 0, "pannes": 0, "absents": 0})["absents"] += 1
    redo = sum(x["a_reprendre"] for x in langs.values())
    state = "a_reprendre" if redo else "attente" if any(x["en_attente"] for x in langs.values()) else "fait"
    return {"mal_id": entry["mal_id"], "titre": title, "etat": state, "langues": langs, "lecteurs": hosts,
            "algo_versions": sorted(v for v in versions if v), "le": last}


def by_popularity(anime: list[dict]) -> list[dict]:
    return sorted(anime, key=lambda e: -(e.get("popularity") or 0))


def repartir(anime: list[dict], out: Path, n: int) -> dict:
    """Le travail RESTANT partage en `n` parts egales (GitHub : une par machine).
    Chaque anime est dans une seule part : fichiers disjoints, aucun conflit.
    Le plus gros d'abord, dans la part la moins chargee ; puis chaque part est
    remise dans l'ordre de popularite."""
    tot: collections.Counter = collections.Counter()
    poids = []
    for e in anime:
        c = anime_count(e, read_anime(out / f"{e['mal_id']}.jsonl"))
        tot.update(c)
        if c["lecteurs_restants"]:
            poids.append((c["lecteurs_restants"], e["mal_id"]))
    parts: list[list[int]] = [[] for _ in range(n)]
    charge = [0] * n
    for w, mal in sorted(poids, reverse=True):
        k = charge.index(min(charge))
        parts[k].append(mal)
        charge[k] += w
    rang = {e["mal_id"]: i for i, e in enumerate(by_popularity(anime))}
    return {"compte": dict(tot), "charge": charge, "parts": [sorted(p, key=rang.__getitem__) for p in parts]}


def sha1(path: Path) -> str:
    h = hashlib.sha1()
    with open(path, "rb") as f:
        while chunk := f.read(1 << 20):
            h.update(chunk)
    return h.hexdigest()


def backup(files: list[tuple[Path, str]]) -> list[str]:
    """Copie (source, chemin relatif) vers chaque disque de sauvegarde, verifiee
    par somme de controle. Rend les problemes rencontres ; une sauvegarde qui
    echoue n'arrete pas le lot mais se voit dans l'etat."""
    problems = []
    for root in BACKUPS:
        if not Path(root.anchor).exists():
            problems.append(f"sauvegarde : {root.anchor} absent")
            continue
        for src, rel in files:
            if not src.exists():
                continue
            dst = root / rel
            try:
                dst.parent.mkdir(parents=True, exist_ok=True)
                if dst.exists() and dst.stat().st_size == src.stat().st_size and rel.endswith(".npz"):
                    continue
                tmp = dst.with_name(dst.name + ".part")
                shutil.copyfile(src, tmp)
                if sha1(tmp) != sha1(src):
                    raise OSError("somme de controle differente")
                tmp.replace(dst)
            except OSError as exc:
                problems.append(f"sauvegarde {root}: {rel}: {exc}")
                break
    return problems


# ── Disjoncteur par lecteur ──────────────────────────────────────────────────

class Hosts:
    def __init__(self):
        self.lock = threading.Lock()
        self.streak: dict[str, int] = {}
        self.streak_mals: dict[str, set] = {}
        self.dead: dict[tuple, int] = {}   # (lecteur, anime) -> echecs d'affilee sur cet anime
        self.level: dict[str, int] = {}
        self.until: dict[str, float] = {}
        self.last_error: dict[str, str] = {}
        self.errors: dict[str, int] = {}
        self.vivants: dict[str, int] = {}  # lecteur -> fois ou le temoin a repondu (cf. Lot.note)

    def paused(self, host: str) -> bool:
        with self.lock:
            return time.time() < self.until.get(host, 0)

    def next_resume(self) -> float | None:
        with self.lock:
            t = [u for u in self.until.values() if u > time.time()]
        return min(t) if t else None

    def flaky(self, host: str) -> bool:
        """En panne plusieurs episodes d'affilee : inutile d'attendre 4 essais."""
        with self.lock:
            return self.streak.get(host, 0) >= 3

    def dead_for(self, host: str, mal: int) -> bool:
        """Ce lecteur rate tout sur CET anime (fichiers morts) : on n'insiste pas."""
        with self.lock:
            return self.dead.get((host, mal), 0) >= BREAKER_FAILS

    def _seuil(self, host: str, streak: int, mals: set) -> bool:
        lvl = self.level.get(host, 0)
        return streak >= (BREAKER_REFAILS if lvl else BREAKER_FAILS) and len(mals) >= (1 if lvl else BREAKER_ANIMES)

    def va_couper(self, host: str, mal: int) -> bool:
        """Un echec de plus mettrait-il ce lecteur en pause ?"""
        with self.lock:
            return time.time() >= self.until.get(host, 0) and self._seuil(
                host, self.streak.get(host, 0) + 1, self.streak_mals.get(host, set()) | {mal})

    def vivant(self, host: str) -> None:
        """Le temoin a repondu : la serie d'echecs venait des videos, pas du lecteur."""
        with self.lock:
            self.vivants[host] = self.vivants.get(host, 0) + 1
            self.streak[host] = 0
            self.streak_mals[host] = set()
            self.level[host] = 0

    def note(self, host: str, error: str | None, mal: int) -> None:
        with self.lock:
            if error is None:
                self.streak[host] = 0
                self.streak_mals[host] = set()
                self.dead[(host, mal)] = 0
                self.level[host] = 0
                return
            self.errors[host] = self.errors.get(host, 0) + 1
            self.last_error[host] = error[:200]
            if time.time() < self.until.get(host, 0):
                return  # un autre fil finit apres la mise en pause : deja compte
            mals = self.streak_mals.setdefault(host, set())
            mals.add(mal)
            self.streak[host] = self.streak.get(host, 0) + 1
            self.dead[(host, mal)] = self.dead.get((host, mal), 0) + 1
            lvl = self.level.get(host, 0)
            if self._seuil(host, self.streak[host], mals):
                pause = BREAKER_PAUSE_S[min(lvl, len(BREAKER_PAUSE_S) - 1)]
                self.until[host] = time.time() + pause
                self.level[host] = lvl + 1
                for m in mals:  # la panne etait celle du lecteur, pas de ces animes
                    self.dead.pop((host, m), None)
                log(f"[pause] {host} : {self.streak[host]} episodes d'affilee en panne sur "
                    f"{len(mals)} anime(s), pause {pause // 60} min — {error[:120]}")
                self.streak[host] = 0
                self.streak_mals[host] = set()

    def paused_view(self) -> dict:
        with self.lock:
            t = time.time()
            return {h: dt.datetime.fromtimestamp(u).isoformat(timespec="minutes")
                    for h, u in self.until.items() if u > t}


# ── Etat ─────────────────────────────────────────────────────────────────────

class Status:
    def __init__(self, base: Path, hosts: Hosts):
        self.base, self.hosts = base, hosts
        self.lock = threading.Lock()
        self.d = {"etat": "demarrage", "raison": None, "pid": os.getpid(), "demarre": now(),
                  "code": git_sha(), "algo_version": run.ALGO_VERSION, "alertes": [], "sauvegarde": []}
        self.t0 = time.time()
        self.done0 = 0
        self.net0 = stats.snapshot()

    def set(self, **kw) -> None:
        with self.lock:
            self.d.update(kw)
        self.write()

    def alert(self, msg: str) -> None:
        with self.lock:
            line = f"{now()} {msg}"
            self.d["alertes"] = (self.d["alertes"] + [line])[-30:]
        log(f"[alerte] {msg}")

    def write(self) -> None:
        with self.lock:
            d = dict(self.d)
        d["battement"] = now()
        d["lecteurs_en_pause"] = self.hosts.paused_view()
        d["lecteurs_vivants"] = dict(self.hosts.vivants)
        d["pannes_par_lecteur"] = {h: {"n": n, "derniere": self.hosts.last_error.get(h)}
                                   for h, n in sorted(self.hosts.errors.items())}
        total, done = d.get("total_episodes") or 0, d.get("episodes_faits") or 0
        d["pct"] = round(100 * done / total, 2) if total else None
        hours = (time.time() - self.t0) / 3600
        rate = (done - self.done0) / hours if hours > 0.05 else None
        d["episodes_par_heure"] = round(rate, 1) if rate else None
        d["fin_estimee"] = (dt.datetime.now() + dt.timedelta(hours=(total - done) / rate)).isoformat(timespec="minutes") \
            if rate and total > done else None
        net = stats.since(self.net0)
        d["telecharge_go"] = round(net["octets"] / 1024 ** 3, 2)
        d["worker"] = worker_calls(self.base)
        d["disques_go_libres"] = {str(p): free_gb(p) for p in (HERE, TMP_ROOT, archive.ROOT)}
        with _io:
            write_atomic(self.base.with_name(self.base.name + ".status.json"),
                         json.dumps(d, ensure_ascii=False, indent=1))
            write_atomic(self.base.with_name(self.base.name + ".status.txt"), text_status(d))


def text_status(d: dict) -> str:
    L = [f"Lot catalogue OP/ED — {d.get('etat')}" + (f" ({d['raison']})" if d.get("raison") else ""),
         f"  maj {d.get('battement')}   demarre {d.get('demarre')}   code {d.get('code')}",
         f"  {d.get('pct')} % : {d.get('episodes_faits')} / {d.get('total_episodes')} episodes-langues"
         f"   animes {d.get('animes_faits')} / {d.get('total_animes')}"
         + (f"   palier : {d['palier']} premiers" if d.get("palier") else ""),
         f"  detail : {d.get('compte')}",
         f"  en cours : {d.get('anime_en_cours')}",
         f"  debit : {d.get('episodes_par_heure')} episodes/h   fin estimee : {d.get('fin_estimee')}",
         f"  generiques servis ce lancement : OP {d.get('op_servis')}  ED {d.get('ed_servis')}"
         f"   lecteurs-episodes traites : {d.get('lecteurs_faits')}   a reprendre : {d.get('a_reprendre')}",
         f"  telecharge ce lancement : {d.get('telecharge_go')} Go   appels Worker : {d.get('worker')}",
         f"  disques (Go libres) : {d.get('disques_go_libres')}"]
    for h, x in (d.get("pannes_par_lecteur") or {}).items():
        L.append(f"  pannes {h} : {x['n']} — {x['derniere']}")
    for h, u in (d.get("lecteurs_en_pause") or {}).items():
        L.append(f"  EN PAUSE {h} jusqu'a {u}")
    for p in d.get("sauvegarde") or []:
        L.append(f"  ! {p}")
    for a in (d.get("alertes") or [])[-8:]:
        L.append(f"  ! {a}")
    return "\n".join(L) + "\n"


def free_gb(p: Path) -> float | None:
    try:
        return round(shutil.disk_usage(p if p.exists() else Path(p.anchor)).free / 1024 ** 3, 1)
    except OSError:
        return None


def git_sha() -> str:
    try:
        sha = subprocess.run(["git", "rev-parse", "--short", "HEAD"], capture_output=True, text=True, cwd=HERE).stdout.strip()
        dirty = subprocess.run(["git", "status", "--porcelain", "--", "."], capture_output=True, text=True, cwd=HERE).stdout.strip()
        return sha + ("+modifie" if dirty else "")
    except OSError:
        return "?"


def worker_calls(base: Path) -> dict:
    path = base.with_name(base.name + ".worker.log")
    if not path.exists():
        return {"aujourd_hui": 0, "total": 0}
    lines = path.read_text(encoding="utf-8", errors="replace").split()
    today = dt.datetime.now(dt.timezone.utc).date().isoformat()
    return {"aujourd_hui": sum(x.startswith(today) for x in lines), "total": len(lines)}


def pid_alive(pid: int) -> bool:
    if os.name != "nt":  # GitHub Actions (essai du 02/12/2026)
        try:
            os.kill(pid, 0)
            return True
        except OSError:
            return False
    h = ctypes.windll.kernel32.OpenProcess(0x1000, False, pid)
    if not h:
        return False
    code = ctypes.c_ulong()
    ctypes.windll.kernel32.GetExitCodeProcess(h, ctypes.byref(code))
    ctypes.windll.kernel32.CloseHandle(h)
    return code.value == 259


# ── Un episode ───────────────────────────────────────────────────────────────

def resolve(entry: dict, season: dict, ep: int, hosts: list[str], fresh: bool, failures: dict) -> list[dict]:
    """Saga en numerotation absolue (`as_base`, One Piece / Conan, 02/12/2026) :
    `ep` est le numero du site ; la page anime-sama de la saga repart de 1,
    donc ses lecteurs recoivent ep - as_base, les autres (megaplay, voir-anime,
    anizone) le numero absolu. `as_douteux` : la saga n'a pas autant de liens
    que d'episodes, son index ne dit rien de sur -> ses lecteurs sont absents.
    `dec` (28/12/2026) : decalage par lecteur d'une suite rangee en fin de dossier
    ou de page (Bleach TYBW partie 2 = +13), celui de player_map."""
    base = int(season.get("as_base") or 0)
    dec = season.get("dec") or {}
    out, groupes = [], {}
    for h in hosts:
        page = h not in SANS_PAGE_AS
        if page and season.get("as_douteux"):
            failures[h] = (False, "saga anime-sama douteuse (liens != episodes)")
            continue
        groupes.setdefault(int(dec.get(h) or 0) - (base if page else 0), []).append(h)
    for d, hs in groupes.items():
        for s in _resolve(entry, season, ep + d, hs, fresh, failures):
            s["ep"] = ep
            out.append(s)
    return out


def _resolve(entry: dict, season: dict, ep: int, hosts: list[str], fresh: bool, failures: dict) -> list[dict]:
    tmp = tempfile.mkdtemp(prefix="urls-", dir="cache") if fresh else None
    k = keys_of(entry, season)
    try:
        return resolve_episodes_multi(
            k.pop("slug"), season["season_dir"], season["lang"], ep, ep, hosts=hosts, **k,
            failures=failures,
            **({"cache_dir": tmp} if tmp else {})).get(ep, [])
    finally:
        if tmp:
            shutil.rmtree(tmp, ignore_errors=True)


# Ordre de passage des lecteurs d'un episode : le moins cher d'abord, il sert
# de GUIDE aux autres (run.plan_from). frembed a une piste son a part (~18 Mo
# par episode) ; megaplay et la famille Vidmoly portent la video avec.
# L'ordre est celui de lib/lecteurs.json (cf. lecteurs.py), jamais ecrit ici.
GUIDE_ORDER = list(MULTI_HOSTS)


# Un sous-processus (ffmpeg, node) sorti sur un code NTSTATUS. La v1 y voyait
# une machine qui s'eteint ; sous Windows c'est aussi un ffmpeg qui plante
# (03/10/2026 01:20 : un seul, et le lot s'est arrete pour la nuit). On le
# traite comme une panne du lecteur-episode, a reprendre ; seule une rafale
# (KILL_BURST en KILL_WINDOW_S) arrete le lot, et alors pour etre RELANCE.
KILL_BURST = 5
KILL_WINDOW_S = 120
_kills: list[float] = []
_kills_lock = threading.Lock()


def killed(exc: Exception) -> dict:
    with _kills_lock:
        now_t = time.time()
        _kills.append(now_t)
        del _kills[:-KILL_BURST]
        burst = len(_kills) >= KILL_BURST and now_t - _kills[0] < KILL_WINDOW_S
    log(f"[processus tue] {str(exc)[:200]}")
    if burst:
        raise exc
    return {"detect_error": f"processus_tue: {str(exc)[:180]}"}


def autres_flux(entry: dict, season: dict, ep: int) -> list[dict]:
    """run.other_streams : l'episode dans l'autre langue, avec les decalages de
    saison du lot. Jamais AniZone : ses mesures sont comptees par jour."""
    hosts = [h for h in hosts_of(entry, season) if h != "anizone" and h not in laisses()]
    return resolve(entry, season, ep, hosts, False, {}) if hosts else []


run.other_resolve = autres_flux


def detect(mal: int, lang: str, ep: int, stream: dict, refs, plan: dict | None = None,
           anime: dict | None = None) -> dict:
    hls_cache.hold(stream["url"])
    try:
        return run.detect_host(mal, lang, ep, stream, refs, plan, anime)
    except ProcessKilled as exc:
        return killed(exc)
    except Exception as exc:
        return {"detect_error": f"{type(exc).__name__}: {str(exc)[:200]}"}
    finally:
        hls_cache.release(stream["url"])


# VF / VOSTFR d'un MEME fichier (01/12/2026, idee de Luc) : un lecteur dont
# l'episode a, a l'identique, la duree deja traitee dans l'autre langue sert le
# meme montage — frembed et anizone portent meme les deux langues dans un seul
# master. Les generiques y sont aux memes instants : on recopie la ligne de
# l'autre langue au lieu de retelecharger et re-ecouter l'episode.
# 0,05 s : deux mises en ligne differentes ne tombent pas au cinquantieme pres
# par hasard ; un meme fichier, lui, donne la meme somme d'EXTINF au millieme.
TWIN_TOL_S = 0.05
OTHER_LANG = {"vf": "vostfr", "vostfr": "vf"}


def twin_copy(stream: dict, twin: dict | None, other_lang: str) -> dict | None:
    """La ligne de l'autre langue recopiee pour ce lecteur, ou None."""
    e = ((twin or {}).get("per_host") or {}).get(stream["host"])
    if not e or "detect_error" in e or "copie_de" in e or not e.get("duration"):
        return None
    try:
        d = stream_duration(stream["url"], stream.get("referer"))
    except Exception:
        return None
    # `duration` est enregistree moins le recalage d'horloge (run.detect_host) :
    # on compare la duree BRUTE du flux, la seule que mesure stream_duration.
    raw = float(e["duration"]) + float(e.get("clock_offset") or 0.0)
    if not d or abs(d - raw) > TWIN_TOL_S:
        return None
    return copy.deepcopy(e) | {"copie_de": other_lang, "duration_mesuree": round(d, 3)}


class Lot:
    def __init__(self, a, base: Path, anime: list[dict]):
        self.a, self.base, self.anime = a, base, anime
        self.hosts = Hosts()
        self.status = Status(base, self.hosts)
        self.sent = sentinels.Sentinels(base.with_name(base.name + ".baseline.json"))
        self.stop = threading.Event()
        self.pause_reason: str | None = None
        self.counts = {"op": 0, "ed": 0, "hosts": 0}
        self.done = 0
        self.vus: dict[tuple, int] = {}  # (anime, ep, langue, lecteur) -> essais de ce lancement
        self.refs_ko: set[int] = set()
        self.refus_suite: set[tuple] = set()  # (anime, episode) refuses depuis la derniere reussite
        self.refuses: set[str] = laisses()
        self.mesures = 0  # --max-mesures : vraies mesures de ce lancement (ni copie, ni absence)
        self.choisis: set[tuple] | None = None  # --echantillon
        self.temoins: dict[str, tuple] = {}  # lecteur -> (fiche, saison, ep) deja reussi
        self.deadline = time.time() + a.max_minutes * 60 if a.max_minutes else None
        self.run_id = dt.datetime.now().strftime("%Y%m%d-%H%M%S")
        self.code = self.status.d["code"]

    # -- gardes -------------------------------------------------------------
    def should_stop(self) -> bool:
        if self.stop.is_set():
            return True
        if self.base.with_name(self.base.name + ".stop").exists():
            self.stop_reason = "fichier .stop"
            self.stop.set()
        elif self.deadline and time.time() > self.deadline:
            self.stop_reason = "--max-minutes"
            self.stop.set()
        return self.stop.is_set()

    def wait_resources(self) -> None:
        """Archive debranchee ou disque plein : attendre, sans rien traiter."""
        while not self.should_stop():
            why = None if self.a.no_archive else archive.available()
            if not why:
                for p in (HERE, Path(os.environ.get("OPED_HLS_CACHE", "cache/hls"))):
                    free = shutil.disk_usage(p if p.exists() else HERE).free
                    if free < MIN_FREE_BYTES:
                        why = f"moins de 10 Go libres sur {Path(p).anchor}"
            if not why:
                if self.status.d.get("etat") == "attente":
                    self.status.set(etat="en_cours", raison=None)
                return
            if self.status.d.get("raison") != why:
                self.status.alert(f"en attente : {why}")
            self.status.set(etat="attente", raison=why)
            time.sleep(60)

    def worker_env(self) -> None:
        os.environ["OPED_WORKER_LOG"] = str(self.base.with_name(self.base.name + ".worker.log").resolve())
        os.environ["OPED_WORKER_OK"] = "1" if worker_calls(self.base)["aujourd_hui"] < WORKER_DAILY_CAP else "0"

    # -- un episode ---------------------------------------------------------
    def pending(self, entry: dict, season: dict, ep: int, rec: dict | None) -> list[str]:
        """Les lecteurs a passer sur cet episode DANS CE LANCEMENT (en pause compris)."""
        return [h for h in reste(entry, season, ep, rec, self.a.retry_errors)["todo"] if h not in self.refuses
                if self.vus.get((entry["mal_id"], ep, season["lang"], h), 0) <= RETRY_PASSES]

    def failed(self, prev: dict | None, h: str, e: dict) -> dict:
        """Une panne, avec le nombre de LANCEMENTS rates (`essais`), quel que soit
        le nombre de reprises dans chacun."""
        if e["detect_error"].startswith(ATTENTE):
            return e
        if refus(h, e["detect_error"]):
            return {"detect_error": f"{ATTENTE}{h} refuse cette machine — {e['detect_error'][-120:]}"}
        old = ((prev or {}).get("per_host") or {}).get(h) or {}
        if refus(h, old.get("detect_error", "")) or panne_du_blocage(h, old):
            old = {}  # la machine etait refusee : aucun de ces essais ne compte
        n = old.get("essais", 1) if "detect_error" in old and not old["detect_error"].startswith(ATTENTE) \
            and old["detect_error"] != "lecteur_en_pause" else 0
        return e | {"essais": n if old.get("run") == self.run_id else n + 1, "run": self.run_id}

    def note(self, h: str, error: str | None, entry: dict, season: dict, ep: int) -> None:
        """Compte une reussite ou une panne. AVANT de mettre un lecteur en pause
        pour des resolutions ratees, on redemande un episode deja reussi : s'il
        repond, ce sont les VIDEOS qui sont mortes (Vidmoly rend 503 pour une
        video effacee, 28/12/2026 : ansembed, meme reseau, reussissait a 97 %
        pendant que vidmoly-va passait 5 h sur 5 h 26 en pause). La panne reste
        ecrite et ses essais comptent ; seul le lecteur n'est plus puni."""
        mal = entry["mal_id"]
        # Refuse : GitHub laisse ce lecteur pour ce passage (sinon il attendrait la fin
        # de sa pause pour rien) ; le PC (--hosts) s'arrete tout a fait. Pas d'insistance.
        if h == "anizone":
            # Le meme episode refuse cinq fois ne dit rien de la machine (VO et VF : meme fichier).
            self.refus_suite = self.refus_suite | {(mal, ep)} if error and refus(h, error) else set()
            if len(self.refus_suite) >= REFUS_MAX and h not in self.refuses:
                self.refuses.add(h)
                log(f"[refus] {h} refuse cette machine ({REFUS_MAX} episodes de suite) : laisse pour ce passage")
                if HOSTS_SEULS:
                    self.stop_reason = f"{h} refuse cette machine apres {self.mesures} mesures"  # lu par oped-lot.yml
                    self.stop.set()
        if error is None:
            self.temoins[h] = (entry, season, ep)
        elif error.startswith("resolution:") and self.hosts.va_couper(h, mal) and self.temoin_repond(h):
            self.hosts.vivant(h)
            log(f"[temoin] {h} repond : videos mortes, pas de pause — {error[:120]}")
        self.hosts.note(h, error, mal)

    def temoin_repond(self, h: str) -> bool:
        t = self.temoins.get(h)
        if not t:
            return False
        try:
            return any(s["host"] == h for s in resolve(*t, [h], True, {}))
        except Exception:
            return False

    def episode(self, entry: dict, season: dict, ep: int, prev: dict | None, refs,
                twin: dict | None = None) -> dict | None:
        """La ligne de l'episode, ou None si rien n'a pu etre tente (lecteurs en
        pause) : l'episode reste alors a faire, sans trace."""
        mal, lang = entry["mal_id"], season["lang"]
        ph, absent = normalise(entry, season, prev)
        prev = prev and {**prev, "per_host": dict(ph)}
        exige = season.get("exige") or {}
        rec = {"mal_id": mal, "episode": ep, "lang": lang, "n_refs": len(refs), "per_host": ph, "absent": absent}
        pending = [h for h in self.pending(entry, season, ep, prev) if not self.hosts.paused(h)]
        if not pending and hosts_of(entry, season):
            return None
        # Reprises : l'ancien resultat reste dans `ph` et n'en sort que remplace
        # par un meilleur (revoir.fusion) ; une panne ou une absence le laisse.
        vieux = {h: ph[h] for h in pending if reussi(ph.get(h))}
        film = revoir.un_seul_episode(entry)
        for h in list(pending):
            k = (mal, ep, lang, h)
            self.vus[k] = self.vus.get(k, 0) + 1
            if self.hosts.dead_for(h, mal):
                why = str(self.hosts.last_error.get(h, ""))[-120:]  # la fin : le code HTTP y est
                if h in vieux:
                    ph[h] = revoir.rate(vieux[h], self.run_id, f"anime_en_panne: {why}")
                else:
                    ph[h] = self.failed(prev, h, {"detect_error": f"anime_en_panne: {BREAKER_FAILS} echecs d'affilee sur cet anime — {why}"})
                if h in exige:
                    ph[h]["panneau"] = exige[h]
                self.vus[k] = RETRY_PASSES + 1
                pending.remove(h)
        for attempt in range(ATTEMPTS if pending else 0):
            self.worker_env()
            live = [h for h in pending if not self.hosts.paused(h)]
            if not live:
                break
            failures: dict = {}
            try:
                streams = resolve(entry, season, ep, live, attempt > 0, failures) if live else []
            except ProcessKilled as exc:
                why = killed(exc)["detect_error"]
                streams, failures = [], {h: (True, why) for h in live}
            got = {s["host"] for s in streams}
            def signe(h: str, e: dict) -> dict:
                e.pop("panneau", None)  # copie de l'autre langue : son panneau n'est pas le notre
                return {**e, "panneau": exige[h]} if h in exige else e

            for h in live:
                if h in got:
                    continue
                transient, why = failures.get(h, (False, "pas de flux pour cet episode"))
                # sibnet : la page du lecteur est injoignable sur tout le
                # catalogue depuis aout 2026 (le site ne le joue pas non plus).
                # Le noter « a reprendre » a chaque episode noierait les vraies
                # pannes ; le motif reste ecrit dans `absent`.
                if transient and "unreachable or decoy" in why:
                    transient = False
                if h in vieux:
                    rec["per_host"][h] = revoir.rate(vieux[h], self.run_id, why, definitif=not transient)
                    if transient:
                        self.note(h, f"resolution: {why}", entry, season, ep)
                    continue
                if transient and "pas encore dans anizone_ep" in why:
                    rec["per_host"][h] = signe(h, {"detect_error": ATTENTE + why})
                elif transient:
                    rec["per_host"][h] = signe(h, self.failed(prev, h, {"detect_error": f"resolution: {why}"}))
                    self.note(h, f"resolution: {why}", entry, season, ep)
                else:
                    rec["per_host"].pop(h, None)
                    rec["absent"][h] = why[:120]
            def keep(h: str, e: dict) -> None:
                if attempt:
                    e["retried"] = attempt
                if h in vieux:
                    x = revoir.rate(vieux[h], self.run_id, e["detect_error"]) if "detect_error" in e else revoir.fusion(vieux[h], e)
                else:
                    x = self.failed(prev, h, e) if "detect_error" in e else e
                rec["per_host"][h] = signe(h, x)
                rec["absent"].pop(h, None)
                self.note(h, e.get("detect_error"), entry, season, ep)
                if "detect_error" not in e and not e.get("copie_de"):
                    with _io:
                        self.mesures += 1
                    if (n := getattr(self.a, "max_mesures", 0)) and self.mesures >= n:
                        self.stop_reason = f"--max-mesures {n}"
                        self.stop.set()

            # Meme fichier que dans l'autre langue : recopie, sans detection.
            if twin and not self.a.no_twin:
                rest = []
                for s_ in streams:
                    # Une reprise ne recopie pas un resultat lui-meme a revoir.
                    e = None if s_["host"] in vieux and not revoir.a_jour((twin.get("per_host") or {}).get(s_["host"])) \
                        else twin_copy(s_, twin, OTHER_LANG[lang])
                    if e is None:
                        rest.append(s_)
                        continue
                    hls_cache.release(s_["url"])
                    keep(s_["host"], e)
                    with _io:
                        self.counts["copies"] = self.counts.get("copies", 0) + 1
                streams = rest

            # Un guide deja en main (reprise : un lecteur de cet episode a reussi).
            surs = lambda: [e for h, e in rec["per_host"].items() if reussi(e) and (h not in vieux or e is not vieux[h])]
            plan = next((p for p in (run.plan_from(e) for e in surs()) if p), None)
            streams.sort(key=lambda s: GUIDE_ORDER.index(s["host"]) if s["host"] in GUIDE_ORDER else 99)
            # Les lecteurs passent un par un tant qu'aucun n'a abouti : le
            # premier qui aboutit dit aux autres ou ecouter.
            guided = False
            # Reprise d'une serie : chacun reecoute la ou IL avait entendu ses
            # themes. Un film repart de zero (son outro peut etre hors des fenetres).
            guide = lambda h: (run.plan_from(vieux[h]) if h in vieux and not film else None) or plan
            while streams and not guided and not surs() and (film or streams[0]["host"] not in vieux):
                s = streams.pop(0)
                e = detect(mal, lang, ep, s, refs, None, entry)
                keep(s["host"], e)
                plan = run.plan_from(e)
                guided = "detect_error" not in e
            if streams:
                pool = ThreadPoolExecutor(max_workers=1 if self.a.serial_hosts else len(streams))
                futs = {s["host"]: pool.submit(detect, mal, lang, ep, s, refs, guide(s["host"]), entry) for s in streams}
                t_end = time.time() + HOST_TIMEOUT_S
                for h, f in futs.items():
                    try:
                        e = f.result(timeout=max(1.0, t_end - time.time()))
                    except FutureTimeout:
                        e = {"detect_error": f"delai de {HOST_TIMEOUT_S} s depasse"}
                    keep(h, e)
                pool.shutdown(wait=False)
            pending = [h for h in live if h in errors_of(rec) and not rec["per_host"][h]["detect_error"].startswith(ATTENTE)]
            # Un lecteur qui tombe episode apres episode n'a pas besoin de
            # 4 essais ici : le disjoncteur et la reprise s'en chargent.
            pending = [h for h in pending if not self.hosts.flaky(h)]
            if not pending or attempt + 1 >= ATTEMPTS or self.should_stop():
                break
            time.sleep(WAITS_S[attempt])
        rec.update(at=now(), code=self.code, run=self.run_id)
        return rec

    def tally(self, rec: dict) -> None:
        with _io:
            for h, e in rec["per_host"].items():
                if "detect_error" in e:
                    continue
                self.counts["hosts"] += 1
                self.counts["op"] += "op" in e
                self.counts["ed"] += "ed" in e
        self.sent.feed(rec)
        self.status.set(op_servis=self.counts["op"], ed_servis=self.counts["ed"],
                        lecteurs_faits=self.counts["hosts"], dernier_progres=now())

    # -- un anime -----------------------------------------------------------
    def tasks(self, entry: dict, recs: dict, muets: bool) -> list:
        """Les episodes ou un lecteur peut tourner maintenant. `muets` : seulement
        ceux qui n'ont encore AUCUN resultat."""
        out = []
        for season, ep in episodes_of(entry):
            if self.choisis is not None and (entry["mal_id"], season["lang"], ep) not in self.choisis:
                continue
            prev = recs.get((ep, season["lang"]))
            for h, e in ((prev or {}).get("per_host") or {}).items():
                if "detect_error" not in e:
                    self.temoins.setdefault(h, (entry, season, ep))
            if muets and has_result(prev):
                continue
            todo = self.pending(entry, season, ep, prev)
            if any(not self.hosts.paused(h) for h in todo) or (prev is None and not hosts_of(entry, season)):
                out.append((season, ep, prev))
        return out

    def blocked(self, entry: dict, recs: dict) -> bool:
        """Reste-t-il ici du travail (que seule une pause peut encore retenir) ?"""
        return "sans_reference" not in recs and any(
            (self.choisis is None or (entry["mal_id"], season["lang"], ep) in self.choisis) and self.pending(entry, season, ep, recs.get((ep, season["lang"]))) for season, ep in episodes_of(entry))

    def one_anime(self, entry: dict, path: Path, recs: dict, muets: bool) -> None:
        mal = entry["mal_id"]
        title = entry.get("title") or entry["slug"]
        refs = load_refs(mal)
        if not refs:
            if HOSTS_SEULS:
                self.refs_ko.add(mal)
                return
            append(path, {"mal_id": mal, "sans_reference": True, "at": now(), "code": self.code})
            recs["sans_reference"] = {"at": now()}
            return
        for _ in range(1 + RETRY_PASSES):
            if self.should_stop() or self.pause_reason:
                break
            tasks = self.tasks(entry, recs, muets)
            if not tasks:
                break
            # VO d'abord : la VF peut alors recopier un fichier identique
            # (twin_copy). 148 fiches du catalogue listent la VF en premier.
            tasks.sort(key=lambda t: t[0]["lang"] != "vostfr")

            def work(t):
                season, ep, prev = t
                if self.should_stop() or self.pause_reason:
                    return
                self.wait_resources()
                if self.should_stop():
                    return
                try:
                    twin = jumeau(entry, OTHER_LANG.get(season["lang"]), ep, recs)
                    rec = self.episode(entry, season, ep, prev, refs, twin)
                except ProcessKilled:
                    self.stop_reason = "rafale de processus tues"
                    self.killed_burst = True
                    self.stop.set()
                    return
                except Exception:
                    log(f"!! {mal} ep{ep} {season['lang']}\n{traceback.format_exc()}")
                    self.status.alert(f"{title} ep{ep} {season['lang']} : exception, episode non ecrit")
                    return
                if rec is None:
                    return
                if not rec["per_host"] and prev is None and not rec["absent"]:
                    rec["absent"]["*"] = "aucun lecteur"
                if HOSTS_SEULS:
                    append(path, {"partiel": True, **{k: v for k, v in rec.items() if k not in ("per_host", "absent")},
                                  "per_host": {h: e for h, e in rec["per_host"].items() if h in HOSTS_SEULS},
                                  "absent": {h: w for h, w in rec["absent"].items() if h in HOSTS_SEULS}})
                else:
                    append(path, rec)
                recs[(ep, season["lang"])] = rec
                revoir.note_vains(mal, recs)
                self.tally(rec)
                log(f"{title[:26]:<26} ep{ep:<4} {season['lang']:<6} {run.summary(rec)}"
                    + (f"  [reprise]" if prev else ""))
                for level, msg in self.sent.check():
                    # --sans-pause (GitHub) : rien n'arrete le lot ; l'alerte part
                    # par mail (eval/ci_report.py + ticket GitHub).
                    if level == "pause" and not self.pause_reason and not self.a.sans_pause:
                        self.pause_reason = msg
                    self.status.alert(f"sentinelle ({level}) : {msg}")

            with ThreadPoolExecutor(max_workers=self.a.workers) as pool:
                list(pool.map(work, tasks))
            if self.should_stop() or self.pause_reason:
                return

    def finish_anime(self, entry: dict, path: Path, recs: dict, ledger: dict, refs_keys: list[str]) -> None:
        mal = entry["mal_id"]
        ledger[str(mal)] = ledger_entry(entry, recs)
        ledger_path = self.base.with_name(self.base.name + ".ledger.json")
        with _io:
            write_atomic(ledger_path, json.dumps(ledger, ensure_ascii=False, indent=0))
        files = [(path, f"{self.base.name}/{path.name}"), (ledger_path, ledger_path.name)]
        files += [(p, f"ep/{p.name}") for p in EP_CACHE.glob(f"{mal}_*.npz")]
        self.status.set(sauvegarde=backup(files))
        # References : le son decode sort de la memoire, les fichiers partent
        # dans l'archive (le rejeu hors ligne en a besoin), les empreintes restent.
        for k in refs_keys:
            run._pcm.pop(k, None)
        if not self.a.no_archive and not archive.available():
            dst = archive.ROOT / "refs" / "audio"
            dst.mkdir(parents=True, exist_ok=True)
            for k in refs_keys:
                for src in (animethemes.CACHE / "audio").glob(f"{k}.*"):
                    try:
                        if not (dst / src.name).exists():
                            shutil.copyfile(src, dst / (src.name + ".part"))
                            (dst / (src.name + ".part")).replace(dst / src.name)
                        if (dst / src.name).stat().st_size == src.stat().st_size:
                            src.unlink()
                    except OSError as exc:
                        self.status.alert(f"reference {src.name} non archivee : {exc}")
        for f in Path("cache/urls").glob(f"{entry['slug']}__*.json"):
            f.unlink(missing_ok=True)

    # -- temoins ------------------------------------------------------------
    def canaries(self) -> None:
        if self.a.no_canary:
            return
        for level, msg in sentinels.canaries(self.base.with_name("temoins.json"), detect, load_refs):
            if level == "pause" and not self.pause_reason and not self.a.sans_pause:
                self.pause_reason = msg
            self.status.alert(f"temoin ({level}) : {msg}")

    # -- le lot ---------------------------------------------------------------
    def main(self) -> int:
        a = self.a
        self.stop_reason = None
        out = Path(a.out)
        out.mkdir(parents=True, exist_ok=True)
        todo = self.anime[: a.limit] if a.limit else self.anime
        if a.only:
            only = {int(x) for x in a.only.split(",")}
            todo = [e for e in self.anime if e["mal_id"] in only]
        if a.tranche:
            # GitHub : N jobs en parallele, fichiers disjoints, aucun conflit a la
            # fusion. --parts : le partage equilibre fait une fois par --repartir.
            k, n = (int(x) for x in a.tranche.split("/"))
            if a.parts:
                part = set(json.loads(Path(a.parts).read_text(encoding="utf-8"))["parts"][k])
                todo = [e for e in todo if e["mal_id"] in part]
            else:
                todo = [e for e in todo if e["mal_id"] % n == k]
        todo = by_popularity(todo)

        # Releve de ce qui existe : c'est lui qui dit ou reprendre.
        ledger, known = {}, {}
        compte: dict[int, dict] = {}
        for entry in self.anime:
            mal = entry["mal_id"]
            path = out / f"{mal}.jsonl"
            recs = known[mal] = read_anime(path)
            if path.exists():
                ledger[str(mal)] = ledger_entry(entry, recs)
            if self.no_refs.get(str(mal)) != 0:
                compte[mal] = anime_count(entry, recs, a.retry_errors)

        if HOSTS_SEULS:  # nouveautes, puis animes refuses ; tri stable : la popularite departage
            todo.sort(key=lambda e: 0 if nouveaute(e, known[e["mal_id"]], out / f"{e['mal_id']}.jsonl")
                      else 1 if deja_refuse(e, known[e["mal_id"]]) else 2)

        if n := getattr(a, "echantillon", 0):
            self.choisis = {(e["mal_id"], s["lang"], ep) for e in todo if "sans_reference" not in known[e["mal_id"]]
                            for s in e["seasons"] for ep in echantillon(e, s, known[e["mal_id"]], HOSTS_SEULS[0], n)}

        def restant() -> int:
            return sum(compte[e["mal_id"]]["lecteurs_restants"] for e in todo if e["mal_id"] in compte)

        def publie() -> None:
            c: collections.Counter = collections.Counter()
            for x in compte.values():
                c.update(x)
            left = restant()
            self.status.set(compte=dict(c), total_episodes=c["total"],
                            episodes_faits=c["ecoutes"] + c["sans_lecteur"] + c["abandonnes"],
                            animes_faits=sum(1 for x in ledger.values() if x["etat"] == "fait"),
                            a_reprendre=left, progres=left0 - left)

        left0 = restant()
        self.status.set(etat="en_cours", total_animes=len(compte), palier=a.limit or None)
        publie()
        self.status.done0 = self.status.d["episodes_faits"]
        log(f"lot {self.run_id} code {self.code} : {self.status.d['compte']} — {left0} lecteurs-episodes a faire ici, "
            f"{len(todo)} animes dans ce lancement")
        log(f"lecteurs (lib/lecteurs.json) : {', '.join(GUIDE_ORDER)}")

        beat = threading.Thread(target=self.heartbeat, daemon=True)
        beat.start()
        self.last_canary = 0.0
        self.killed_burst = False
        halt = lambda: self.should_stop() or self.pause_reason or self.killed_burst
        jouables = [e for e in todo if e["mal_id"] in compte]

        def balayage(muets: bool, films: bool = False) -> None:
            for entry in jouables:
                if films and not revoir.un_seul_episode(entry):
                    continue
                if halt():
                    return
                mal = entry["mal_id"]
                path, recs = out / f"{mal}.jsonl", known[mal]
                if "sans_reference" in recs or mal in self.refs_ko or not self.tasks(entry, recs, muets):
                    continue
                if time.time() - self.last_canary > CANARY_EVERY_S:
                    self.wait_resources()
                    self.canaries()
                    self.last_canary = time.time()
                    if self.pause_reason:
                        return
                self.status.set(anime_en_cours=f"{entry.get('title') or entry['slug']} (MAL {mal})")
                try:
                    refs_keys = [r.theme.key for r in load_refs(mal)]
                    self.one_anime(entry, path, recs, muets)
                except ProcessKilled:
                    self.stop_reason = "rafale de processus tues"
                    self.killed_burst = True
                    return
                except Exception as exc:
                    log(f"!! anime {mal}\n{traceback.format_exc()}")
                    self.status.alert(f"{entry.get('title') or entry['slug']} (MAL {mal}) : {type(exc).__name__}: {str(exc)[:160]}")
                    self.refs_ko.add(mal)  # une fois par lancement, pas a chaque balayage
                    continue
                self.finish_anime(entry, path, recs, ledger, refs_keys)
                compte[mal] = anime_count(entry, recs, a.retry_errors)
                publie()

        # D'abord les episodes qui n'ont RIEN, par popularite ; ensuite les
        # lecteurs qui manquent aux autres ; enfin, tant qu'une pause retient du
        # travail, on attend sa fin et on y revient.
        if not HOSTS_SEULS:
            balayage(muets=True)
            balayage(muets=False, films=True)
        balayage(muets=False)
        while not halt() and any(e["mal_id"] not in self.refs_ko and self.blocked(e, known[e["mal_id"]]) for e in jouables):
            t = self.hosts.next_resume()
            if t:
                log(f"tout le reste attend une pause : reprise a {dt.datetime.fromtimestamp(t).isoformat(timespec='minutes')}")
                while time.time() < t and not self.should_stop():
                    time.sleep(min(30.0, max(0.05, t - time.time())))
            balayage(muets=False)

        if self.pause_reason:
            self.status.set(etat="pause", raison=self.pause_reason)
            log(f"PAUSE : {self.pause_reason}")
            return 3
        if self.stop.is_set() or self.killed_burst:
            self.status.set(etat="arrete", raison=self.stop_reason)
            log(f"arret : {self.stop_reason}")
            # Une rafale de processus tues n'est pas un arret demande : le
            # superviseur doit relancer (code autre que 0, 2, 3, 4).
            return 5 if self.killed_burst else 2
        # « Fini » veut dire : plus RIEN a faire ici. Sinon c'est un lancement
        # termine, et le suivant reprend (pannes a reessayer, essais restants).
        left = restant()
        self.status.set(etat="passage_termine" if left else "fini", anime_en_cours=None,
                        raison=f"{left} lecteurs-episodes a reprendre au prochain lancement" if left else None)
        log(f"passage termine, {left} lecteurs-episodes a reprendre" if left else "fini")
        return 0

    def heartbeat(self) -> None:
        while True:
            time.sleep(30)
            try:
                self.status.write()
            except Exception:
                pass


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--anime-list", required=True)
    ap.add_argument("--out", default="out/catalogue")
    ap.add_argument("--limit", type=int, default=0, help="palier : les N premiers animes de la liste")
    ap.add_argument("--only", help="MAL ids separes par des virgules")
    ap.add_argument("--tranche", help="k/N : les animes dont mal_id %% N == k (jobs paralleles)")
    ap.add_argument("--parts", help="partage ecrit par --repartir : --tranche k/N prend la part k")
    ap.add_argument("--repartir", type=int, metavar="N", help="ecrit dans --parts le travail restant partage en N, puis sort")
    ap.add_argument("--workers", type=int, default=3)
    ap.add_argument("--max-minutes", type=float, default=0)
    ap.add_argument("--retry-errors", action="store_true", help="reprendre aussi les lecteurs abandonnes (ESSAIS_MAX lancements rates)")
    ap.add_argument("--no-archive", action="store_true", help="essais seulement : bornes sur le flux, rien d'archive")
    ap.add_argument("--no-partial", action="store_true", help="telecharger l'episode entier")
    ap.add_argument("--sans-pause", action="store_true",
                    help="les sentinelles alertent sans arreter le lot (GitHub : un lecteur casse ne bloque pas les autres)")
    ap.add_argument("--compact", action="store_true",
                    help="lignes sans diagnostics (env, detail des candidats et du timing ; archive/fenetres si vides)")
    ap.add_argument("--no-twin", action="store_true",
                    help="ne pas recopier l'autre langue quand le fichier a la meme duree")
    ap.add_argument("--serial-hosts", action="store_true", help="lecteurs l'un apres l'autre (mesure)")
    ap.add_argument("--no-canary", action="store_true")
    ap.add_argument("--hosts", help="seulement ces lecteurs (virgules), en lignes `partiel` : AniZone depuis le PC")
    ap.add_argument("--max-mesures", type=int, default=0, metavar="N", help="arret propre apres N vraies mesures")
    ap.add_argument("--echantillon", type=int, default=0, metavar="N",
                    help="avec --hosts : N episodes mesures par saison et langue, pas plus")
    ap.add_argument("--prepass", action="store_true",
                    help="compte les references AnimeThemes de chaque anime (une requete par anime), puis sort")
    a = ap.parse_args(argv)
    HOSTS_SEULS[:] = [h for h in (a.hosts or "").split(",") if h]
    if inconnus := [h for h in HOSTS_SEULS if h not in MULTI_HOSTS]:
        ap.error(f"--hosts : lecteur(s) inconnu(s) {inconnus}")

    if a.echantillon and len(HOSTS_SEULS) != 1:
        ap.error("--echantillon demande un seul --hosts")

    base = Path(a.out)
    if a.prepass:
        # Les animes sans reference sortent du total : le % porte sur le travail reel.
        counts, path = {}, base.with_name(base.name + ".refs.json")
        for i, entry in enumerate(json.load(open(a.anime_list, encoding="utf-8"))):
            try:
                counts[str(entry["mal_id"])] = len(animethemes.fetch_themes(entry["mal_id"]))
            except Exception as exc:
                print(f"{entry['mal_id']} {entry['slug']} : {exc}", flush=True)
            if i % 100 == 0:
                print(i, flush=True)
                write_atomic(path, json.dumps(counts))
        write_atomic(path, json.dumps(counts))
        print(f"{sum(1 for v in counts.values() if v)} animes avec references sur {len(counts)}")
        return 0
    if a.repartir:
        d = repartir(json.load(open(a.anime_list, encoding="utf-8")), base, a.repartir)
        Path(a.parts).write_text(json.dumps(d), encoding="utf-8")
        print(json.dumps({"compte": d["compte"], "charge": d["charge"]}))
        return 0
    # Garde du registre : un lecteur mort ou retire ne tourne pas, meme si une
    # liste a ete reecrite a la main (sibnet / uqload, 07/10/2026).
    bad = lecteurs.interdits(dict.fromkeys([*MULTI_HOSTS, *GUIDE_ORDER]))
    if bad:
        print("lecteur(s) interdit(s) par lib/lecteurs.json : " + " ; ".join(bad), flush=True)
        return 5
    lock = base.with_name(base.name + ".lock")
    if lock.exists():
        try:
            pid = int(lock.read_text().strip())
        except ValueError:
            pid = 0
        if pid and pid != os.getpid() and pid_alive(pid):
            print(f"un lot tourne deja (pid {pid})")
            return 4
    lock.parent.mkdir(parents=True, exist_ok=True)
    lock.write_text(str(os.getpid()))

    global LOG
    LOG = base.with_name(base.name + ".log")
    global COMPACT
    COMPACT = a.compact
    run.KEEP = not a.no_archive
    run.PARTIAL = not a.no_partial
    animethemes.EXTRA_DIRS.append(archive.ROOT / "refs")
    # Pas de veille tant que le lot tourne (ES_CONTINUOUS | ES_SYSTEM_REQUIRED).
    if os.name == "nt":
        ctypes.windll.kernel32.SetThreadExecutionState(0x80000001)

    # Piles de tous les fils, toutes les 10 min, dans un fichier : c'est ce qui
    # dit OU le lot est fige quand le superviseur doit le tuer.
    stacks = open(base.with_name(base.name + ".stacks.txt"), "w", encoding="utf-8")
    faulthandler.dump_traceback_later(600, repeat=True, file=stacks)

    anime = json.load(open(a.anime_list, encoding="utf-8"))
    lot = Lot(a, base, anime)
    refs_file = base.with_name(base.name + ".refs.json")
    lot.no_refs = json.loads(refs_file.read_text(encoding="utf-8")) if refs_file.exists() else {}
    code = 1
    try:
        code = lot.main()
    finally:
        lock.unlink(missing_ok=True)
    # Sortie SANS attendre les fils : un lecteur dont le delai a expire peut
    # encore tenir un fil plusieurs minutes (02/10/2026 : le lot arrete restait
    # en vie, et le superviseur n'aurait jamais relance). Tout est deja ecrit et
    # vide sur disque a ce stade.
    sys.stdout.flush()
    os._exit(code)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
