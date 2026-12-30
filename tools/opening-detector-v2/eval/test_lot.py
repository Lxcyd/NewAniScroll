"""Le lot, sans reseau, avec des lecteurs simules : python -m eval.test_lot

Garde la panne du 03-12/12/2026 : le lot se disait fini avec 67 000 episodes
jamais ecoutes, parce qu'une pause s'ecrivait comme un resultat.
"""
from __future__ import annotations

import argparse
import json
import itertools
import tempfile
from pathlib import Path

import lot
from eval import ci_report, sentinels

PASSAGES = itertools.count()
RESOLVE = lot.resolve  # le vrai, `lance` le remplace
ARGS = dict(limit=0, only=None, tranche=None, parts=None, workers=3, max_minutes=0, retry_errors=False,
            no_archive=True, no_canary=True, sans_pause=True, no_twin=True, serial_hosts=True)


def anime(mal: int, eps: int, va: bool = True, fr: bool = True, lang: str = "vostfr") -> dict:
    s = {"season_dir": "saison1", "lang": lang, "ep_start": 1, "ep_end": eps}
    if va:
        s["va_slug"] = f"va{mal}"
    if fr:
        s["frembed"] = f"{mal}:1"
    return {"mal_id": mal, "slug": "-", "popularity": 10000 - mal, "seasons": [s]}


def lance(dossier: Path, liste: list[dict], panne, **kw) -> tuple[lot.Lot, dict]:
    """Un lancement. `panne(hote, mal, ep)` -> None (marche), "absent" ou un motif."""
    appels: list = []

    def resolve(entry, season, ep, hosts, fresh, failures):
        out = []
        for h in hosts:
            appels.append((h, entry["mal_id"], ep))
            why = panne(h, entry["mal_id"], ep)
            if why is None:
                out.append({"host": h, "url": f"https://x/{h}", "ep": ep})
            else:
                failures[h] = (why != "absent", why)
        return out

    lot.resolve = resolve
    lot.detect = lambda mal, lang, ep, s, refs, plan=None, anime=None: {"duration": 1400.0, "op": {"start": 1, "end": 90, "ref": "R", "serve": True}}
    l = lot.Lot(argparse.Namespace(**(ARGS | {"out": str(dossier / "cat")} | kw)), dossier / "cat", liste)
    l.no_refs, l.run_id = {}, str(dossier) + str(next(PASSAGES))
    l.finish_anime = lambda entry, path, recs, ledger, keys: None
    l.code_sortie = l.main()
    recs = {(e["mal_id"], *k): r for e in liste for k, r in lot.read_anime(dossier / "cat" / f"{e['mal_id']}.jsonl").items()}
    l.appels = appels
    assert not any(x.get("detect_error") == "lecteur_en_pause" for r in recs.values() for x in r["per_host"].values()), "pause ecrite"
    return l, recs


def prepare() -> None:
    lot.ATTEMPTS, lot.WAITS_S, lot.log = 1, (0,), lambda m: None
    lot.BREAKER_PAUSE_S = (0.3, 0.3, 0.3)
    lot.load_refs = lambda mal: [argparse.Namespace(theme=argparse.Namespace(key="R"))]
    lot.MULTI_HOSTS[:] = ["frembed", "megaplay", "ansembed", "vidmoly-va", "anizone"]
    lot.MIN_FREE_BYTES = 0


def neuf() -> Path:
    return Path(tempfile.mkdtemp(prefix="test-lot-"))


def test_tout_marche():
    l, recs = lance(neuf(), [anime(1, 5), anime(2, 5)], lambda h, m, e: None)
    assert len(recs) == 10 and l.status.d["etat"] == "fini" and l.status.d["progres"] == 30
    assert all(set(r["per_host"]) == {"frembed", "megaplay", "vidmoly-va"} for r in recs.values())


def test_impossible_est_absent():
    l, recs = lance(neuf(), [anime(1, 4, va=False, fr=False, lang="vf")], lambda h, m, e: None)
    assert not l.appels and len(recs) == 4 and l.status.d["etat"] == "fini"
    assert l.status.d["compte"]["sans_lecteur"] == 4


def test_panne_generale_puis_retour():
    """megaplay mort : rien n'est saute, les autres avancent ; des qu'il revient, tout est refait."""
    d, liste = neuf(), [anime(m, 12) for m in range(1, 7)]
    coups = [0]

    def panne(h, m, e):
        if h == "megaplay":
            coups[0] += 1
            return "HTTP 403" if coups[0] <= 45 else None
        return None

    l, recs = lance(d, liste, panne)
    ok = sum("detect_error" not in r["per_host"].get("megaplay", {"detect_error": 1}) for r in recs.values())
    assert all("detect_error" not in r["per_host"]["frembed"] for r in recs.values()) and len(recs) == 72
    assert ok >= 40, ok  # le reste : 10 echecs d'affilee sur un meme anime avant la pause
    assert l.status.d["a_reprendre"] == 72 - ok and (l.status.d["etat"] == "passage_termine") == (ok < 72)
    l, recs = lance(d, liste, lambda h, m, e: None)
    assert l.status.d["etat"] == "fini" and len(l.appels) == 72 - ok, (len(l.appels), ok)


def test_suite_rangee_en_fin_de_dossier():
    """Bleach TYBW partie 2 : episode 1 du site = episode 14 de la page. Les anciens resultats sont refaits, une fois."""
    d, liste = neuf(), [anime(1, 3, fr=False)]
    lance(d, liste, lambda h, m, e: None)
    s = liste[0]["seasons"][0]
    s["dec"], s["exige"] = {"vidmoly-va": 13}, {"vidmoly-va": "va1+13"}
    vus = []
    brut = lot._resolve

    def _resolve(entry, season, ep, hosts, fresh, failures):
        vus.extend((h, ep) for h in hosts)
        return [{"host": h, "url": "https://x", "ep": ep} for h in hosts]

    lot._resolve = _resolve
    try:
        lance(d, liste, lambda h, m, e: None)          # `resolve` simule : on verifie qui est redemande
        l, recs = lance(d, liste, lambda h, m, e: None)
        assert not l.appels, "refait deux fois"
        assert all(r["per_host"]["vidmoly-va"]["panneau"] == "va1+13" and "panneau" not in r["per_host"]["megaplay"] for r in recs.values())
        out = RESOLVE(liste[0], s, 1, ["megaplay", "vidmoly-va"], False, {})
        assert sorted(vus) == [("megaplay", 1), ("vidmoly-va", 14)] and all(x["ep"] == 1 for x in out), vus
    finally:
        lot._resolve = brut
    # Un ancien resultat VF, au mauvais episode, ne sert pas de modele a la VOSTFR.
    vf = {**s, "lang": "vf"}
    e = {"mal_id": 1, "slug": "-", "seasons": [vf]}
    assert lot.jumeau(e, "vf", 1, {(1, "vf"): {"per_host": {"vidmoly-va": {"duration": 1}, "megaplay": {"duration": 1}}}})["per_host"].keys() == {"megaplay"}


def test_anizone_refuse_github_puis_le_pc_mesure():
    """403 = la machine est refusee : ni essai rate ni abandon. Le PC (--hosts) complete, sans jamais
    ecraser GitHub, meme si une ligne de GitHub arrive apres la sienne."""
    d, liste = neuf(), [anime(1, 3, fr=False)]
    liste[0]["anizone"] = "abc"
    non = "RuntimeError: segment injoignable (HTTP Error 403: Forbidden)"
    for _ in range(6):
        _, recs = lance(d, liste, lambda h, m, e: non if h == "anizone" else None)
    assert all(r["per_host"]["anizone"]["detect_error"].startswith(lot.ATTENTE) and "essais" not in r["per_host"]["anizone"] for r in recs.values()), recs
    # GitHub laisse AniZone apres 5 refus et finit : il n'attend pas la fin d'une pause.
    l, _ = lance(neuf(), [anime(1, 60, fr=False) | {"anizone": "abc"}], lambda h, m, e: non if h == "anizone" else None)
    assert sum(h == "anizone" for h, _, _ in l.appels) < 15 and l.stop_reason is None, len(l.appels)
    f = d / "cat" / "1.jsonl"
    github = f.read_text().splitlines()
    try:
        lot.HOSTS_SEULS[:] = ["anizone"]
        l, _ = lance(d, liste, lambda h, m, e: None, retry_errors=True)
        assert {h for h, _, _ in l.appels} == {"anizone"} and len(l.appels) == 3
        neuves = [json.loads(x) for x in f.read_text().splitlines()[len(github):]]
        assert all(x["partiel"] and set(x["per_host"]) == {"anizone"} for x in neuves)
        # Refuse a son tour : il s'arrete.
        l, _ = lance(neuf(), [anime(1, 40, fr=False) | {"anizone": "abc"}], lambda h, m, e: non)
        assert "refuse cette machine" in l.stop_reason and len(l.appels) < 15, (l.stop_reason, len(l.appels))
    finally:
        lot.HOSTS_SEULS[:] = []
    # Le PC ne rajeunit pas l'absence d'un AUTRE lecteur, dont l'adresse vient d'arriver.
    f.write_text(f.read_text() + "\n".join(github) + "\n")
    r = dict(lot.read_anime(f)[(1, "vostfr")], absent={"vidmoly-va": "pas de flux pour cet episode"}, at="2026-12-01T00:00:00")
    r["per_host"] = {h: e for h, e in r["per_host"].items() if h != "vidmoly-va"}
    s = dict(liste[0]["seasons"][0], cles_depuis={"vidmoly-va": "2026-12-20T00:00:00"})
    assert r["at_partiel"].keys() == {"anizone"} and lot.reste(liste[0], s, 1, r)["todo"] == ["vidmoly-va"], (r, lot.reste(liste[0], s, 1, r), lot.hosts_of(liste[0], s))
    recs = lot.read_anime(f)
    assert all("detect_error" not in r["per_host"]["anizone"] and "megaplay" in r["per_host"] for r in recs.values())


def test_github_laisse_anizone_au_job_dedie():
    """OPED_LAISSE : les 12 tranches ne demandent jamais AniZone, et finissent."""
    import os
    from eval.reste_anizone import compte
    d, liste = neuf(), [anime(1, 3)]
    liste[0]["anizone"] = "abcd"
    os.environ["OPED_LAISSE"] = "anizone"
    try:
        l, recs = lance(d, liste, lambda h, m, e: None)
    finally:
        del os.environ["OPED_LAISSE"]
    assert l.appels and not [h for h, _, _ in l.appels if h == "anizone"], l.appels
    (d / "vide").mkdir()
    try:
        assert compte(liste, d / "vide") == 3
    finally:
        lot.HOSTS_SEULS[:] = []


def test_quota_anizone_sur_github():
    import datetime as dt
    from eval import reste_anizone as q
    j = q.DEBUT
    assert (q.quota_du(j), q.quota_du(j + dt.timedelta(1)), q.quota_du(j + dt.timedelta(2))) == (1000, 1000, 2000)
    p = lambda *a: q.plan(*a, j, 3)
    assert p(9000, 0, 0, 0)["par_machine"] == 84 and p(9000, 1000, 1000, 0)["par_machine"] == 0
    assert p(0, 0, 0, 0)["par_machine"] == 0 and p(9000, 990, 990, 0)["par_machine"] == 1
    assert p(9000, 0, 100, 5)["frein"] == 0
    assert p(9000, 0, 100, 20)["frein"] == 1 and p(9000, 0, 100, 20)["quota"] == 500 and p(9000, 0, 0, 15)["par_machine"] == 42
    # La part perdue revient aux passages suivants : deux parts au plus, jamais plus que le quota.
    h = lambda auj, heure: q.plan(9000, auj, auj, 0, j, 3, heure)["par_machine"]
    assert (h(0, 5), h(250, 10), h(100, 10), h(0, 16), h(0, 21), h(900, 21), h(1000, 21)) == (84, 84, 100, 167, 167, 34, 0)
    # Les anciens 403 (attente ou 4 essais uses) sont repris ; --max-mesures arrete ; les nouveautes d'abord.
    d, liste = neuf(), [anime(1, 40, fr=False), anime(2, 4, fr=False), anime(3, 4, fr=False)]
    for e in liste:
        e["anizone"] = f"a{e['mal_id']}"
    non = "RuntimeError: segment injoignable (HTTP Error 403)"
    lance(d, liste[2:], lambda h, m, e: non if h == "anizone" and e == 4 else None, workers=1)
    lance(d, liste[:2], lambda h, m, e: non if h == "anizone" else None)
    vieux = [f for f in (d / "cat").glob("*.jsonl")]
    for f in vieux:
        L = [json.loads(x) for x in f.read_text().splitlines()]
        for x in L:
            x["at"] = "2026-12-02T00:00:00"
            z = x["per_host"].get("anizone", {})
            if x["episode"] == 1 and "detect_error" in z:
                x["per_host"]["anizone"] = {"detect_error": non, "essais": 4}
        f.write_text("".join(json.dumps(x) + "\n" for x in L))
    try:
        assert q.compte(liste, d / "cat") == 45
        l, _ = lance(d, liste, lambda h, m, e: None, max_mesures=10, workers=1)
        assert l.appels[0] == ("anizone", 3, 4) and l.appels[1][1] == 1 and l.mesures == 10, l.appels
        assert "max-mesures" in l.stop_reason and q.compte(liste, d / "cat") == 35
        auj, mes, ref = q.activite(d / "cat", dt.datetime.now() + dt.timedelta(seconds=1))
        assert (auj, mes, ref) == (10, 10, 0), (auj, mes, ref)
    finally:
        lot.HOSTS_SEULS[:] = []


def test_video_disparue_et_blocage_passe():
    """30/12/2026 : un 404 n'est pas un refus ; un seul episode refuse n'arrete pas la machine ;
    les animes « en panne » du blocage reviennent, avant le reste, avec des essais neufs."""
    http = lambda n: f"RuntimeError: segment injoignable apres 4 essais: https://x (HTTP Error {n})"
    try:
        lot.HOSTS_SEULS[:] = ["anizone"]
        az = lambda mal, n: anime(mal, n, fr=False) | {"anizone": f"a{mal}"}
        for code, panne in ((404, "essais"), (403, "attente")):
            d = neuf()
            l, recs = lance(d, [az(1, 30)], lambda h, m, e: http(code) if e == 3 else None, workers=1)
            assert l.stop_reason is None and l.mesures == 29, (code, l.stop_reason, l.mesures)
            e = recs[(1, 3, "vostfr")]["per_host"]["anizone"]
            assert e.get("essais") == 1 if panne == "essais" else e["detect_error"].startswith(lot.ATTENTE), e
        l, _ = lance(neuf(), [az(1, 40)], lambda h, m, e: http(403) if e > 7 else None, workers=1)
        assert l.stop_reason == "anizone refuse cette machine apres 7 mesures", l.stop_reason
        d, liste = neuf(), [az(1, 40), az(2, 40), az(3, 40)]
        lance(d, liste, lambda h, m, e: http(500), workers=1)
        f, coupe = d / "cat" / "3.jsonl", "anime_en_panne: 10 echecs d'affilee sur cet anime — segment injoignable"
        for x in (d / "cat").glob("*.jsonl"):
            run = "20261217-010203" if x == f else "20261231-010203"
            L = [json.loads(z) for z in x.read_text().splitlines()]
            for z in L:
                z["at"], z["per_host"]["anizone"] = "2026-12-02T00:00:00", {"detect_error": coupe, "essais": 4, "run": run}
            x.write_text("".join(json.dumps(z) + "\n" for z in L))
        assert [len([1 for s, ep in lot.episodes_of(a) if lot.reste(a, s, ep, lot.read_anime(d / "cat" / f"{a['mal_id']}.jsonl").get((ep, "vostfr")))["todo"]]) for a in liste] == [0, 0, 40]
        liste.insert(0, az(0, 40))
        l, _ = lance(d, liste, lambda h, m, e: http(500) if (m, e) == (3, 1) else None, workers=1)
        assert l.appels[0][1] == 3, l.appels[:3]
        assert lot.read_anime(f)[(1, "vostfr")]["per_host"]["anizone"]["essais"] == 1
    finally:
        lot.HOSTS_SEULS[:] = []


def test_echantillon_trois_episodes_repartis():
    d, liste = neuf(), [anime(1, 12, fr=False)]
    lance(d, liste, lambda h, m, e: None)
    liste[0]["anizone"] = "abc"
    for s in liste[0]["seasons"]:
        s["cles_depuis"] = {"anizone": "2099-01-01T00:00:00"}
    try:
        lot.HOSTS_SEULS[:] = ["anizone"]
        l, _ = lance(d, liste, lambda h, m, e: None, retry_errors=True, echantillon=3)
        assert sorted(ep for _, _, ep in l.appels) == [3, 7, 11], l.appels
        # Deja trois : plus rien a faire. Sans l'option, le reste suit.
        l, _ = lance(d, liste, lambda h, m, e: None, retry_errors=True, echantillon=3)
        assert not l.appels, l.appels
        l, _ = lance(d, liste, lambda h, m, e: None, retry_errors=True)
        assert len(l.appels) == 9, l.appels
    finally:
        lot.HOSTS_SEULS[:] = []


def test_videos_mortes_ne_coupent_pas_le_lecteur():
    """28/12/2026 : des 503 sur des videos effacees mettaient vidmoly-va en pause 5 h sur 5 h 26."""
    d, liste = neuf(), [anime(m, 8, fr=False) for m in range(1, 9)]
    lance(d, liste, lambda h, m, e: None if e <= 4 else "aucune source apres 2 passages : HTTP 503" if h == "vidmoly-va" else None)
    l, recs = lance(d, liste, lambda h, m, e: "aucune source apres 2 passages : HTTP 503" if h == "vidmoly-va" and e > 4 else None)
    assert not l.hosts.until and l.hosts.vivants["vidmoly-va"] >= 1, (l.hosts.until, l.hosts.vivants)
    assert all(recs[(m, e, "vostfr")]["per_host"]["vidmoly-va"]["essais"] == 2 for m in range(1, 9) for e in range(5, 9))
    b = ci_report.bilan(d / "cat", "2000", d / "cat.status.json")["lecteurs"]["vidmoly-va"]
    assert b["pannes"] == 0 and b["mortes"] > 0 and b["etat"] == "ok", b
    # Le lecteur entier tombe : le temoin tombe aussi, la pause revient.
    l, _ = lance(d, liste, lambda h, m, e: "aucune source apres 2 passages : HTTP 503" if h == "vidmoly-va" else None)
    assert l.hosts.until.get("vidmoly-va"), "vraie panne sans pause"


def test_sentinelle_un_seul_anime_ne_crie_pas():
    def rec(mal, ep, faux):
        t = lambda s, n: {"start": s, "end": s + n, "music": [s, s + n], "ref": "X-OP1", "audio_exact": True}
        return {"mal_id": mal, "episode": ep, "lang": "vostfr", "per_host": {
            "megaplay": {"duration": 1400.0, "op": t(10, 90)}, "ansembed": {"duration": 1400.0, "op": t(10, 80 if faux else 90)}}}

    def taux(faux):
        s = sentinels.Sentinels(Path("absent"))
        for i in range(480):
            mal = 1 if i % 4 else 2 + i % 40
            s.feed(rec(mal, i, faux(mal)))
        return s.check()
    assert not taux(lambda m: False) and taux(lambda m: True), "une vraie regression doit crier"
    s = sentinels.Sentinels(Path("absent"))
    for i in range(500):
        s.feed(rec(1 if i < 250 else 2 + i % 50, i, i < 250 and i % 2))
    assert not s.check(), s.disagree_rate()


def test_un_anime_mort_ne_punit_pas_le_lecteur():
    d, liste = neuf(), [anime(1, 60, fr=False), anime(2, 12), anime(3, 12)]
    l, recs = lance(d, liste, lambda h, m, e: "HTTP 404 aucune source apres" if h == "vidmoly-va" and m == 1 else None)
    assert not l.hosts.until, "lecteur mis en pause pour un seul anime"
    assert all("detect_error" not in r["per_host"]["vidmoly-va"] for k, r in recs.items() if k[0] != 1)
    n = sum(1 for h, m, e in l.appels if h == "vidmoly-va" and m == 1)
    assert n <= 20, f"{n} essais reseau sur un anime mort"


def test_abandon_au_4e_lancement():
    d, liste = neuf(), [anime(1, 2, fr=False)]
    panne = lambda h, m, e: "HTTP 500" if h == "vidmoly-va" else None
    for i in range(1, 5):
        l, recs = lance(d, liste, panne)
        assert recs[(1, 1, "vostfr")]["per_host"]["vidmoly-va"]["essais"] == i
    assert l.status.d["etat"] == "fini"
    l, _ = lance(d, liste, panne)
    assert not l.appels, "un lecteur abandonne est encore demande"
    l, _ = lance(d, liste, lambda h, m, e: None, retry_errors=True)
    assert len(l.appels) == 2


def test_tout_en_pause_sans_resultat_n_ecrit_rien():
    d, liste = neuf(), [anime(m, 4, va=False, fr=False) for m in range(1, 9)]
    l, recs = lance(d, liste, lambda h, m, e: "HTTP 403", max_minutes=0.02)
    assert l.status.d["etat"] in ("arrete", "passage_termine")
    assert len(recs) < 32 or all("detect_error" in r["per_host"]["megaplay"] for r in recs.values())
    assert l.status.d["compte"]["ecoutes"] == 0 and l.status.d["progres"] == 0


def test_ancien_fichier():
    """Les lignes de l'ancien lot sont relues comme du travail a faire."""
    d, liste = neuf(), [anime(1, 2)]
    p = d / "cat" / "1.jsonl"
    p.parent.mkdir(parents=True)
    pause = {"detect_error": "lecteur_en_pause"}
    p.write_text("".join(json.dumps({"mal_id": 1, "episode": e, "lang": "vostfr", "absent": {}, "at": "2026-12-08T00:00:00",
                                     "per_host": {h: pause for h in ("frembed", "megaplay", "ansembed", "vidmoly-va", "anizone")}}) + "\n"
                         for e in (1, 2)), encoding="utf-8")
    l, recs = lance(d, liste, lambda h, m, e: None)
    assert len(l.appels) == 6 and l.status.d["etat"] == "fini"
    assert "ansembed" in recs[(1, 1, "vostfr")]["absent"]


def test_attente_n_est_pas_une_panne():
    d, liste = neuf(), [anime(m, 12, fr=False, va=False) for m in range(1, 5)]
    for e in liste:
        e["anizone"] = "abcd"
    l, recs = lance(d, liste, lambda h, m, e: "ep: pas encore dans anizone_ep (seed)" if h == "anizone" else None)
    assert not l.hosts.until and l.status.d["etat"] == "fini" and len(l.appels) == 96
    l, _ = lance(d, liste, lambda h, m, e: None)
    assert not l.appels, "une attente est redemandee avant ATTENTE_JOURS"


def test_adresse_arrivee_apres_l_absence():
    """anizone note absent faute d'adresse : redemande une fois l'adresse connue, une seule fois."""
    d, liste = neuf(), [anime(1, 3)]
    lance(d, liste, lambda h, m, e: None)
    liste[0]["anizone"] = "abcd"
    l, _ = lance(d, liste, lambda h, m, e: None)
    assert not l.appels, "sans date d'arrivee, une absence reste une absence"
    for s in liste[0]["seasons"]:
        s["cles_depuis"] = {"anizone": lot.now()}
    p = d / "cat" / "1.jsonl"
    vieux = [dict(json.loads(x), at="2026-12-08T00:00:00") for x in p.read_text(encoding="utf-8").splitlines()]
    p.write_text("".join(json.dumps(x) + "\n" for x in vieux), encoding="utf-8")
    l, recs = lance(d, liste, lambda h, m, e: None)
    assert sorted(h for h, _, _ in l.appels) == ["anizone"] * 3, l.appels
    assert all("anizone" in r["per_host"] and "anizone" not in r["absent"] for r in recs.values())
    l, _ = lance(d, liste, lambda h, m, e: None)
    assert not l.appels


def test_repartition():
    d, liste = neuf(), [anime(m, m) for m in range(1, 30)]
    r = lot.repartir(liste, d, 4)
    assert sorted(x for p in r["parts"] for x in p) == list(range(1, 30))
    assert max(r["charge"]) - min(r["charge"]) <= 10


def _ancien(dossier: Path, mal: int, ep: int, per_host: dict, lang: str = "vostfr", absent: dict | None = None) -> None:
    lot.append(dossier / "cat" / f"{mal}.jsonl", {"mal_id": mal, "episode": ep, "lang": lang, "n_refs": 1, "at": "2026-12-20T10:00:00",
                                                 "per_host": per_host, "absent": absent or {}})


def _vieux(duree=1400.0, clock=0.1, cands=(), **slots) -> dict:
    return {"duration": duree, "clock_offset": clock, "algo_version": 103, "candidates": list(cands), "notes": [], **slots}


_t = lambda a, b, **k: {"start": a, "end": b, "ref": "R", "serve": True, **k}
_c = lambda k, a, b, *r: {"kind": k, "start": a, "end": b, "reasons": list(r)}


def _reprise(d, liste, etape, mesure, panne=lambda h, m, e: None):
    """Un lancement ou chaque mesure rend `mesure(hote, mal, ep)`."""
    vrai, avant = lot.Lot.main, lot.revoir.ETAPE

    def main(self):
        lot.detect = lambda mal, lang, ep, s, refs, plan=None, anime=None: mesures.append((s["host"], mal, ep, plan)) or mesure(s["host"], mal, ep)
        return vrai(self)

    mesures: list = []
    lot.Lot.main, lot.revoir.ETAPE = main, etape
    try:
        l, recs = lance(d, liste, panne)
    finally:
        lot.Lot.main, lot.revoir.ETAPE = vrai, avant
    return mesures, recs


def test_reprise_seulement_ce_qui_manque_et_une_fois():
    d, liste = neuf(), [anime(1, 4, fr=False), anime(2, 1, fr=False)]
    liste[0]["seasons"].append({"season_dir": "s", "lang": "vf", "ep_start": 1, "ep_end": 0, "episodes": []})
    op, ed, scene = _t(10, 100), _t(1300, 1390), _c("ed", 1300, 1390, "reference_avec_dialogue")
    for ep, e in ((1, _vieux(op=op, ed=ed)), (2, _vieux(op=op, cands=[scene])), (3, _vieux(op=op)),
                  (4, _vieux(op=op, cands=[_c("ed", 1300, 1390, "couverture", "trou")]))):
        _ancien(d, 1, ep, {"megaplay": e, "vidmoly-va": _vieux(op=op, ed=ed)})
    _ancien(d, 2, 1, {"megaplay": _vieux(7000.0, op=op, ed=_t(6800, 6960)), "vidmoly-va": _vieux(1400.0, op=op, ed=ed)})
    bon = lambda h, m, e: _vieux(7000.0 if m == 2 else 1400.0, op=op, ed=_t(6800, 7000, film_end="fin") if m == 2 else ed) | {"algo_version": 104}
    rien, _ = _reprise(d, liste, "", bon)
    assert not rien
    m, recs = _reprise(d, liste, "films", bon)
    assert [x[:3] for x in m] == [("megaplay", 2, 1)] and m[0][3] is None, m
    assert recs[(2, 1, "vostfr")]["per_host"]["megaplay"]["ed"]["end"] == 7000, "outro menee a la fin du film"
    m, recs = _reprise(d, liste, "tout", bon)
    assert sorted(x[:3] for x in m) == [("megaplay", 1, 2), ("megaplay", 1, 4)] and all(x[3] for x in m), m
    assert "ed" in recs[(1, 2, "vostfr")]["per_host"]["megaplay"]
    assert not _reprise(d, liste, "tout", bon)[0], "repris deux fois"


def test_reprise_ratee_garde_l_ancien():
    d, liste = neuf(), [anime(1, 1, fr=False)]
    v = _vieux(7000.0, op=_t(10, 100))
    _ancien(d, 1, 1, {"megaplay": v, "vidmoly-va": v})
    absent = lambda h, m, e: "absent" if h == "megaplay" else None
    for tour in range(4):
        m, recs = _reprise(d, liste, "tout", lambda *a: {"detect_error": "coupure"}, absent)
        ph = recs[(1, 1, "vostfr")]["per_host"]
        assert all(ph[h]["op"] == v["op"] and "detect_error" not in ph[h] for h in ("megaplay", "vidmoly-va")), ph
        assert bool(m) == (tour < 2), (tour, m)
    assert not recs[(1, 1, "vostfr")]["absent"].get("megaplay")


def test_reprise_ne_perd_ni_ne_bouge():
    op, ed = _t(10, 100), _t(1300, 1390)
    v, f = _vieux(op=op, ed=ed), lot.revoir.fusion
    r = f(v, _vieux(op=_t(10.2, 100.1)))
    assert r["ed"] == ed and r["op"] == op and r["garde"] == {"ed": ["perdu"]}
    r = f(v, _vieux(op=_t(20, 100), ed=ed))
    assert r["op"] == op and r["garde"]["op"][0] == "bouge"
    r = f(v, _vieux(op=op, ed=_t(1300, 1400, film_end="fin")))
    assert r["ed"]["end"] == 1400 and "garde" not in r
    # Autre fichier chez ce lecteur : jamais une borne de l'un sur l'horloge de l'autre.
    r = f(v, _vieux(1500.0, op=_t(30, 120)))
    assert r["op"] == op and r["ed"] == ed and r["duration"] == 1400.0 and lot.revoir.a_jour(r)
    r = f(v, _vieux(1500.0, op=_t(30, 120), ed=_t(1400, 1490)))
    assert r["op"]["start"] == 30 and r["duration"] == 1500.0


def test_meme_chanson_op_et_ed():
    """One Piece 460-516 : l'intro etait rangee en outro."""
    v = _vieux(ed=_t(1.66, 150.2), cands=[_c("op", 0.4, 150.4), _c("ed", 1.7, 150.3)])
    assert lot.revoir.mauvais_nom(v) and not lot.revoir.mauvais_nom(_vieux(ed=_t(1250, 1399), cands=[_c("op", 1250, 1399), _c("ed", 1250, 1399)]))
    r = lot.revoir.fusion(v, _vieux(op=_t(0.4, 150.2)) | {"notes": [lot.decide.SAME_SONG]})
    assert "ed" not in r and r["op"]["start"] == 0.4 and "garde" not in r
    r = lot.revoir.fusion(v, _vieux(op=_t(0.4, 150.2)))  # ep515 : l'OP gagne tout seul, sans la note
    assert "ed" not in r and "garde" not in r, r

    import numpy as np
    from match.ber import Occurrence
    champs = {k: 0 for k in Occurrence.__dataclass_fields__}
    def cand(k, debut, duree=150.0, cov=1.0):
        return lot.decide.Candidate(k, k, duree, Occurrence(**(champs | {"offset": round(debut / lot.decide.FRAME_S), "coverage": cov, "curve": np.zeros(10)})))
    for debut, attendu in ((2.0, "op"), (1200.0, "ed")):
        for a, b in ((1.0, .99), (.99, 1.0)):
            slots, _ = lot.decide.pick([cand("op", debut, cov=a), cand("ed", debut, cov=b)], 1400.0)
            assert list(slots) == [attendu], (debut, slots)
    assert list(lot.decide.pick([cand("op", 1200.0)], 1400.0)[0]) == ["op"], "OP rejoue en fin d'episode : reste l'OP"


def test_vidmoly_films_rouverts_une_fois():
    d, liste = neuf(), [anime(1, 1, fr=False), anime(2, 2, fr=False)]
    v, motif = _vieux(7000.0, op=_t(1, 2)) | {"algo_version": 104}, "resolution failed: ['vidmoly-va: ep 1: not in voir-anime page']"
    for mal, ep in ((1, 1), (2, 1), (2, 2)):
        _ancien(d, mal, ep, {"megaplay": v}, absent={"vidmoly-va": motif})
    m, recs = _reprise(d, liste, "films", lambda *a: v)
    assert [x[:3] for x in m] == [("vidmoly-va", 1, 1)], m
    assert not _reprise(d, liste, "films", lambda *a: v)[0]


def test_reprise_n_insiste_pas():
    """20 episodes ou rien ne revient : on s'arrete ; la tranche suivante a sa chance."""
    d, liste = neuf(), [anime(1, 60, va=False, fr=False)]
    v = _vieux(op=_t(10, 100), cands=[_c("ed", 1300, 1390, "trou")])
    for ep in range(1, 61):
        _ancien(d, 1, ep, {"megaplay": v})
    m, recs = _reprise(d, liste, "tout", lambda h, mal, ep: v | {"algo_version": 104} | ({"ed": _t(1300, 1390)} if ep >= 52 else {}))
    par = [sum(ep // 26 == t for _, _, ep, _ in m) for t in range(3)]
    assert 6 <= par[0] <= 9 and 6 <= par[1] <= 9 and par[2] == 9, par
    assert lot.anime_count(liste[0], lot.read_anime(d / "cat" / "1.jsonl"))["lecteurs_restants"] == 0


def test_anizone_attend():
    v = _vieux(7000.0)
    assert not lot.revoir.a_revoir(anime(1, 1), 1, "anizone", v)
    assert lot.revoir.a_revoir(anime(1, 1), 1, "megaplay", v)


def test_un_flux_partage_n_est_efface_qu_au_dernier():
    h, faits = lot.hls_cache, []
    vrai, h._free = h._free, lambda u: faits.append(u) or 0
    try:
        h.hold("https://x/a?1"), h.hold("https://x/a?2")
        h.release("https://x/a?1")
        assert not faits
        h.release("https://x/a?2")
        assert sorted(faits) == ["https://x/a?1", "https://x/a?2"] and not h._held
        h.release("https://x/b")
        assert faits[-1] == "https://x/b"
    finally:
        h._free = vrai


def main() -> int:
    prepare()
    for nom, f in list(globals().items()):
        if nom.startswith("test_"):
            f()
            print("ok", nom, flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
