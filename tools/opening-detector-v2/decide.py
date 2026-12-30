"""Decision par lecteur : servir, ou s'abstenir avec une raison.

Le SON decide seul (Luc, 02/10/2026). Tout ce qui n'est pas prouve est une
abstention : on prefere ne rien servir que servir faux. Chaque seuil porte le
cas mesure qui l'a fixe ; eval/regress.py rejoue ces decisions hors ligne et
doit rester a zero ecart quand on y touche.

Trois facons d'etre servi :
- reconnu EN ENTIER (couverture, trous, derive) ;
- tete ou queue non reconnue, corps parfait (`_edge_fallback`) ;
- FIN SEULE : noye sous le dialogue, puis seul jusqu'a sa derniere note
  (`_tail_fallback`), en fin d'episode seulement.
Dans les trois cas le debut attend que la chanson soit seule (`head_cut`).
"""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

from fp.chroma import FRAME_S
from match.ber import MATCH_BITS, Occurrence, _runs, occurrences, smooth

# Reconnu en entier : la reference passe sans trou, a decalage constant.
MIN_COVERAGE = 0.95
MAX_GAP_S = 1.0
MAX_DRIFT_FRAMES = 1
# Presque : servi si la forme d'onde le confirme sur toute la chanson.
NEAR_COVERAGE = 0.85
NEAR_GAP_S = 2.0
# Candidats notes (pour le diagnostic) a partir de cette couverture.
REPORT_COVERAGE = 0.5

# Tete / queue que le son peut manquer si le corps est parfait.
EDGE_ZONE_S = 15.0
# Son de l'episode PAR-DESSUS la chanson : trames a plus de (pire trame propre
# + marge) bits lisses. Seuil RELATIF, car le bruit d'encodage varie d'un
# lecteur a l'autre (corps max 2 a 10 bits) : a seuil fixe, 113 bornes sur 387
# bougeaient a tort ; ainsi, seule Railgun S ep6 (ED, 9,6 s de scene).
MIX_MARGIN_BITS = 2

# Fin seule (Railgun S ep14 : ED2 reconnu a 48 %, seul sur sa fin).
TAIL_MIN_S = 15.0     # chanson seule, au moins
# « Seule » se prouve : au plus 6 bits lisses. Railgun S ep12/ep14, chanson
# seule : 1 a 4 bits ; Railgun ep24 (ED3) et Kimetsu ep26 (OP1 sur la scene
# finale) restent a 8-13 bits jusqu'au bout — un son d'episode court sous la
# chanson — et le debut du bout « seul » y variait de 10 s d'un lecteur a
# l'autre : abstention.
TAIL_CLEAN_BITS = 6
TAIL_SLACK_S = 6.0    # silence de queue de la reference, ou rien ne concorde (Kimetsu ED1 : 5,1 s)
# Reference qui CONTIENT du dialogue (AnimeThemes : overlap = Transition / Over ;
# Railgun S ED2 est l'extrait de l'ep11, voix comprises jusqu'a +69 s). Contre
# elle, un desaccord peut venir de la reference : a l'ep14 l'episode se tait a
# +52 s (carton « To Be continued », Luc : « trop tard les bornes »), mais les
# repliques de l'ep11 brouillent jusqu'a +70 s. Ni les formes d'onde ni le
# spectre ne disent de quel cote est le son en trop (essayes). Le debut est
# alors la PREMIERE plage propre d'au moins DIRTY_CLEAN_S : fragile (une pause
# entre deux repliques la tromperait), assume faute de version propre.
DIRTY_CLEAN_S = 2.5

# Milieu d'episode : une chanson de generique jouee sur une scene (combat) n'est
# pas un generique ; la, et la seulement, les images du generique sont exigees
# (run.py). Sur les 387 bornes de la page, tout OP commence avant 5 min 47 et
# tout ED finit a moins de 1 min 32 de la fin.
MID_HEAD_S = 480.0
MID_TAIL_S = 300.0
MIN_IMAGE = 0.80      # part d'images de l'episode qui sont celles de la reference


# Partie propre d'une reference AVEC scene, prouvee par l'autre langue : la
# chanson est commune a la VF et a la VOSTFR, les voix changent. Your Name OP1 :
# 14 s de voix en tete ; Silent Voice OP1 : la scene reprend 10 s avant la fin.
CLEAN_MIN_S = 45.0
# Autre plage propre de cette duree hors de celle retenue : les voix sont AU
# MILIEU de la chanson, on couperait le generique en deux. Abstention.
CLEAN_OTHER_S = 5.0
# L'empreinte situe un bord a quelques dixiemes pres (Your Name : 0,4 s trop tot,
# sur la derniere syllabe) : on rentre d'autant dans la chanson.
CLEAN_GUARD_S = 0.5


def clean_span(curves: list[np.ndarray]) -> tuple[float | None, float | None] | None:
    """(debut, fin) en secondes de reference ou la chanson est seule dans TOUTES
    les langues ; None a un bord : la chanson y va jusqu'au bout. Rend None
    (abstention) si rien n'est prouve : une seule langue, plage trop courte, ou
    aucune difference entre elles (la « VF » a peut-etre le son japonais)."""
    if len(curves) < 2:
        return None
    n = min(len(c) for c in curves)
    worst = np.max([smooth(c[:n]) for c in curves], axis=0)
    gap = MAX_GAP_S / FRAME_S
    if not any(b - a >= gap for a, b in _runs(worst > MATCH_BITS)):
        return None
    zones: list[list[int]] = []
    for a, b in _runs(worst <= TAIL_CLEAN_BITS):
        if zones and a - zones[-1][1] <= gap:
            zones[-1][1] = int(b)
        else:
            zones.append([int(a), int(b)])
    if not zones:
        return None
    a, b = max(zones, key=lambda z: z[1] - z[0])
    if (b - a) * FRAME_S < CLEAN_MIN_S:
        return None
    if any((z[1] - z[0]) * FRAME_S >= CLEAN_OTHER_S for z in zones if z != [a, b]):
        return None
    return (None if a <= gap else a * FRAME_S + CLEAN_GUARD_S), (None if n - b <= gap else b * FRAME_S - CLEAN_GUARD_S)


@dataclass
class Candidate:
    ref: str
    kind: str                 # nature declaree du morceau (op/ed selon AnimeThemes)
    ref_dur: float
    occ: Occurrence
    dirty: bool = False       # la reference contient du son d'episode (cf. DIRTY_CLEAN_S)
    img: float | None = None  # calculee au milieu de l'episode, ou avec --images
    reasons: list[str] = field(default_factory=list)
    edge_zones: list[str] = field(default_factory=list)
    tail_from: float = 0.0    # fin seule : secondes depuis `start`
    placed: tuple[float, float] | None = None  # (t0, vitesse), cf. audio_edges.confirm
    clean: tuple[float | None, float | None] | None = None  # cf. clean_span

    def use_clean(self, span: tuple[float | None, float | None]) -> None:
        self.clean, self.reasons, self.edge_zones, self.tail_from = span, [], [], 0.0

    def to_confirm(self) -> bool:
        """Presque reconnu : la forme d'onde peut trancher (audio_edges.confirm)."""
        o, r = self.occ, set(self.reasons)
        return (bool(r) and r <= {"couverture", "trou", "derive"} and not self.dirty
                and o.coverage >= NEAR_COVERAGE and o.longest_gap_s <= NEAR_GAP_S)

    def use_placed(self, placed: tuple[float, float]) -> None:
        self.placed, self.reasons, self.edge_zones, self.tail_from = placed, [], [], 0.0

    @property
    def unproven(self) -> bool:
        """Reference avec scene dont rien ne dit ou la chanson est seule."""
        return self.dirty and self.clean is None

    @property
    def start(self) -> float:
        return self.occ.start_s

    def end(self, ep_dur: float) -> float:
        return min(self.start + self.ref_dur, ep_dur)

    def audio_ok(self) -> bool:
        o = self.occ
        self.reasons = [r for r, bad in (
            ("couverture", o.coverage < MIN_COVERAGE),
            ("trou", o.longest_gap_s > MAX_GAP_S),
            ("derive", o.drift_frames > MAX_DRIFT_FRAMES),
            ("hors_episode", o.start_s < -0.5),
        ) if bad]
        self.edge_zones, self.tail_from = [], 0.0
        if self.reasons and set(self.reasons) <= {"couverture", "trou"}:
            # La fin seule d'abord : elle dit ou la chanson devient seule, meme
            # au-dela des 15 s de la zone de tete (Frieren ep28 : 18,2 s).
            self.tail_from = self._tail_fallback()
            if not self.tail_from:
                self.edge_zones = self._edge_fallback()
            if self.tail_from or self.edge_zones:
                self.reasons = []
        return not self.reasons

    def _tail_fallback(self) -> float:
        """Secondes depuis `start` a partir desquelles la chanson est SEULE
        jusqu'a sa fin, ou 0. La derniere plage propre (trous <= 1 s combles)
        doit toucher la fin de la reference et durer TAIL_MIN_S."""
        sm = smooth(self.occ.curve)
        runs = _runs(sm <= TAIL_CLEAN_BITS)
        if not runs:
            return 0.0
        a, b = runs[-1]
        for ra, rb in reversed(runs[:-1]):
            if a - rb > MAX_GAP_S / FRAME_S:
                break
            a = ra
        if (len(sm) - b) * FRAME_S > TAIL_SLACK_S:
            return 0.0
        if self.dirty:
            a = min([a] + [ra for ra, rb in runs if (rb - ra) * FRAME_S >= DIRTY_CLEAN_S])
        else:
            # Resserre au niveau de ses 10 dernieres secondes, comme mixed_head.
            clean = sm[max(a, b - int(10.0 / FRAME_S)): b].max() + MIX_MARGIN_BITS
            bad = np.flatnonzero(sm[a:b] > clean)
            if len(bad):
                a += int(bad[-1]) + 1
        return float(a * FRAME_S) if (b - a) * FRAME_S >= TAIL_MIN_S else 0.0

    def _edge_fallback(self) -> list[str]:
        """Zones (« tete », « queue ») qui ne concordent pas alors que le corps
        est parfait : UBW ep3, ED1, 11 premieres secondes sous la fin de la
        scene. Le corps prouve l'identite et donne le decalage ; la duree de
        la reference replace les bords (idee de Luc, 30/09/2026)."""
        ok = smooth(self.occ.curve) <= MATCH_BITS
        n, edge = len(ok), int(EDGE_ZONE_S / FRAME_S)
        body = ok[edge:n - edge]
        if len(body) < 0.5 * n or body.mean() < MIN_COVERAGE:
            return []
        gaps = [b - a for a, b in _runs(~body)]
        if gaps and max(gaps) * FRAME_S > MAX_GAP_S:
            return []
        zones = []
        if ok[:edge].mean() < MIN_COVERAGE:
            zones.append("tete")
        if ok[n - edge:].mean() < MIN_COVERAGE:
            zones.append("queue")
        return zones

    def mixed_head(self, lead: float) -> float:
        """Secondes depuis `start` pendant lesquelles le son de l'episode
        recouvre encore la chanson (0 si elle est seule des la premiere note).

        Railgun S ep6, ED : la scene continue 9,6 s sous la chanson ; servir
        des la premiere note ferait sauter un bout d'episode (Luc, 02/10/2026 :
        « detecter quand il ne reste plus que le son de l'ED »). Precision :
        celle de l'empreinte lissee, +/- 0,3 s. La queue n'a pas de regle
        miroir : sur la page elle ne trouvait que des fondus de sortie et des
        fichiers tronques. `lead` : silence de tete de la reference, ignore."""
        sm = smooth(self.occ.curve)
        a, edge = int(np.ceil(lead / FRAME_S)), int(EDGE_ZONE_S / FRAME_S)
        body = sm[a + edge: len(sm) - edge]
        if not len(body):
            return 0.0
        bad = np.flatnonzero(sm[a: a + edge] > body.max() + MIX_MARGIN_BITS)
        return float((a + bad[-1] + 1) * FRAME_S) if len(bad) else 0.0

    def head_cut(self, lead: float) -> float:
        """Secondes depuis `start` avant que la chanson soit seule : la fin
        seule quand le theme n'est pas reconnu en entier, sinon la tete
        recouverte. 0 : servi des la premiere note."""
        return self.tail_from or self.mixed_head(lead)

    def mid_episode(self, ep_dur: float) -> bool:
        return self.start > MID_HEAD_S and self.end(ep_dur) < ep_dur - MID_TAIL_S

    def as_dict(self, ep_dur: float) -> dict:
        o = self.occ
        return {"ref": self.ref, "kind": self.kind, "start": round(self.start, 2),
                "end": round(self.end(ep_dur), 2), "coverage": round(o.coverage, 3),
                "gap": round(o.longest_gap_s, 2), "n_gaps": o.n_gaps, "median_bits": o.median_bits,
                "drift": o.drift_frames, "img": None if self.img is None else round(self.img, 3),
                "edge_zones": self.edge_zones, "tail_from": round(self.tail_from, 2),
                "clean": None if self.clean is None else [None if x is None else round(x, 2) for x in self.clean],
                "reasons": self.reasons}


def shortlist(refs, efp, ep_dur: float) -> tuple[list[Candidate], list[Candidate]]:
    """(candidats notes, candidats servables au son) d'un episode contre la
    banque de references. Les ecartes portent leur raison."""
    cands = []
    for r in refs:
        for o in occurrences(r.fp, efp):
            c = Candidate(r.theme.key, r.theme.kind, r.duration, o,
                          dirty=any(v.overlap != "None" for v in r.theme.videos))
            # Sous REPORT_COVERAGE aussi quand la fin seule est servable
            # (Railgun S ep14, ED2 : 48 %).
            if c.audio_ok() or o.coverage >= REPORT_COVERAGE:
                cands.append(c)
    served = []
    for c in cands:
        if c.reasons:
            continue
        # La fin seule ne se sert qu'en fin d'episode : ailleurs, 15 s de
        # chanson propre sont une musique de scene.
        if c.tail_from and c.end(ep_dur) < ep_dur - MID_TAIL_S:
            c.reasons.append("fin_seule_hors_fin_episode")
            continue
        served.append(c)
    return cands, served


def overlap(a: Candidate, b: Candidate, ep_dur: float) -> float:
    lo, hi = max(a.start, b.start), min(a.end(ep_dur), b.end(ep_dur))
    return max(0.0, hi - lo) / max(1e-6, min(a.end(ep_dur) - a.start, b.end(ep_dur) - b.start))


SAME_SONG = "meme_chanson_op_et_ed"


def same_song(a: Candidate, b: Candidate) -> bool:
    """Deux types differents, chacun reconnu en entier au meme endroit, de meme
    longueur a 10 % pres (pas un extrait pris dans l'autre)."""
    return a.kind != b.kind and abs(a.ref_dur - b.ref_dur) <= 0.1 * max(a.ref_dur, b.ref_dur) and not any(x.tail_from or x.unproven or x.reasons for x in (a, b))


def by_place(c: Candidate, ep_dur: float) -> str:
    return "op" if (c.start + c.end(ep_dur)) / 2 < ep_dur / 2 else "ed"


def pick(served: list[Candidate], ep_dur: float) -> tuple[dict[str, Candidate], list[str]]:
    """Retenus -> au plus un OP et un ED, etiquetes par le theme reconnu.
    Deux references qui se chevauchent (ED1 / ED1v3) : la meilleure gagne.
    Deux sequences distinctes du meme type : abstention (conflit).

    Ordre de preference :
    1. reconnu en entier, reference propre ;
    2. fin seule : n'entre que si rien n'occupe sa place ni son type — la fin
       d'une chanson concorde aussi avec un refrain anterieur (Railgun S, OP2 :
       alias a 19 % de couverture sur l'OP deja servi), et l'ED1v2 de Frieren
       passe ce repli sur chaque ED1 ;
    3. reference qui contient du dialogue : la version propre de la meme
       chanson, quand elle existe, pose le debut (Frieren ep28 : ED1 contre
       ED1v3). Seule et reconnue en entier, elle ne prouve pas que la chanson
       est seule (Railgun S ep11 : 66 s de dialogue) : abstention."""
    best: list[Candidate] = []
    notes: list[str] = []
    order = lambda c: (c.unproven, c.dirty, bool(c.tail_from), -(c.img or 0) - c.occ.coverage, c.occ.median_bits)
    for c in sorted(served, key=order):
        if (c.tail_from or c.unproven) and any(b.kind == c.kind or overlap(c, b, ep_dur) > 0 for b in best):
            continue
        if c.unproven and not c.tail_from:
            c.reasons.append("reference_avec_dialogue")
            notes.append(f"reference_avec_dialogue_{c.kind}")
            continue
        rivals = [b for b in best if overlap(c, b, ep_dur) >= 0.5]
        if not rivals:
            best.append(c)
        elif len(rivals) == 1 and same_song(c, rivals[0]):
            # La MEME chanson est declaree OP et ED (One Piece 460-516 : OP13 et
            # ED20) : le son ne dit pas laquelle, la place dans l'episode si.
            b = rivals[0]
            if c.kind == by_place(b, ep_dur) and not any(x is not b and x.kind == c.kind for x in best):
                best[best.index(b)] = c
                notes.append(SAME_SONG)
    # L'etiquette vient du THEME (OP ou ED selon AnimeThemes), pas de sa place :
    # un OP rejoue en fin d'episode reste l'OP (Luc, 30/09/2026, Railgun S ep1).
    slots: dict[str, list[Candidate]] = {}
    for c in best:
        slots.setdefault(c.kind, []).append(c)
    out = {}
    for slot, cs in slots.items():
        if len(cs) == 1:
            out[slot] = cs[0]
        else:
            notes.append(f"conflit_{slot}")
    return out, notes
