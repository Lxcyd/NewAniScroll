/**
 * L'ANIMATION D'ARRIVEE, COMMUNE AUX BADGES ET AUX NOTIFICATIONS (25/12/2026, Luc : « quelque
 * chose de tres similaire »). Un objet surgit en haut au centre, sa carte s'ouvre a cote, elle
 * tient quelques secondes (le survol la retient), puis tout repart par ou c'est venu.
 *   AchievementToast (badge) · components/notifications/ArriveeNotif (notification)
 * Le dessin est dans les keyframes asAch* de globals.css. Fiche : docs/COMPOSANTS.md.
 */
import { useCallback, useEffect, useRef, useState } from "react";

/* La ligne du temps, en millisecondes. Les mêmes valeurs que les keyframes
   asAch* de globals.css — elles vivent des deux côtés parce que l'une dessine
   et l'autre enchaîne, et elles doivent rester d'accord. */
export const IN_MS = 720;      // le jeton surgit
export const OPEN_MS = 520;    // la carte s'ouvre
export const HOLD_MS = 7000;   // la pose (4,2 s jugé trop court par Luc le 24/11/2026)
/* LA SORTIE EN DEUX TEMPS. Le texte s'efface et la carte se referme (le jeton
   revient donc au centre tout seul, puisque le bloc est centré et rétrécit vers
   son milieu) ; ensuite seulement le jeton remonte en rétrécissant, comme il
   est venu. */
export const TEXT_OUT_MS = 420;
export const OUT_MS = 620;     // le retrait du jeton
const SPARKS = 18;

export type Phase = "in" | "open" | "hold" | "textOut" | "out";

export type Spark = {
  dx: number; dy: number; fall: number;
  sc: number; delay: number; size: number; square: boolean;
};

/**
 * La gerbe d'éclats, semée une fois par badge pour qu'elle ne saute pas au
 * re-rendu.
 *
 * Trois désordres, et chacun corrige un défaut visible : les ANGLES sont
 * bruités (douze rayons réguliers font une roue de clipart), les DÉPARTS sont
 * décalés (tout partir à la même image fait un seul « pouf » plat), et chaque
 * éclat RETOMBE d'une hauteur qui lui est propre — c'est ce qui donne une
 * gerbe plutôt qu'une explosion symétrique.
 */
export function sparks(seed: number, wide = false): Spark[] {
  const out: Spark[] = [];
  let s = seed || 1;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const n = wide ? SPARKS * 2 : SPARKS;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (rnd() - 0.5) * 0.7;
    const dist = (46 + rnd() * 52) * (wide ? 3.2 : 1);
    out.push({
      dx: Math.cos(a) * dist,
      dy: Math.sin(a) * dist,
      /* La chute est plus forte sur les éclats partis vers le haut : ce sont
         eux qu'on voit retomber, et c'est ce retour qui donne du poids. */
      fall: 22 + rnd() * 46,
      sc: 0.45 + rnd() * 0.9,
      delay: rnd() * 160,
      size: 4 + Math.round(rnd() * 4),
      /* Un éclat sur trois est un carré : deux formes qui tournent lisent
         mieux qu'une pluie de ronds identiques. */
      square: rnd() < 0.34,
    });
  }
  return out;
}

/** Les huit rayons de l'impact, à angles réguliers — eux ont le droit. */
const RAYS = Array.from({ length: 8 }, (_, i) => i * 45);

/**
 * L'entrée d'une ligne de texte, décalée de `delay`.
 *
 * `"none"` tant que la carte n'est pas ouverte : le style de repli du CSS
 * (`.as-ach-line` sans animation) laisse la ligne visible, et c'est voulu —
 * elle est de toute façon derrière une carte de largeur nulle, et un
 * `opacity: 0` en dur laisserait le texte invisible si l'animation ne partait
 * jamais (onglet en arrière-plan, animations coupées par le système).
 */
export function line(phase: Phase, delay: number): string {
  if (phase === "in" || phase === "out") return "none";
  /* À la sortie les lignes partent DANS L'ORDRE INVERSE : la condition d'abord,
     le nom en dernier — on quitte le texte par où on ne lisait plus. */
  if (phase === "textOut") {
    return `asAchLineOut 240ms ease-in ${Math.max(0, 175 - delay)}ms both`;
  }
  return `asAchLine 380ms cubic-bezier(.22,1,.36,1) ${delay}ms both`;
}

/**
 * Le deroule d'une arrivee. `cle` change a chaque arrivee (null : rien a montrer) ; `muet` :
 * l'ecran est pris (plein ecran), rien ne demarre ; `fin` : c'est parti, a la suivante.
 */
export function useDeroule(cle: string | number | null, { muet, lent = 1, fin }: { muet: boolean; lent?: number; fin: () => void }) {
  const [phase, setPhase] = useState<Phase>("in");
  /** Vrai tant que la souris (ou le clavier) la tient. */
  const [held, tiens] = useState(false);
  /** Ce qui reste de la pose : une vraie pause, pas un compte relance a zero. */
  const left = useRef(HOLD_MS);
  const suite = useRef(fin);
  suite.current = fin;
  const inMs = Math.round(IN_MS * lent);
  const openMs = Math.round(OPEN_MS * lent);
  const outMs = Math.round(OUT_MS * lent);
  const la = cle !== null && !muet;

  useEffect(() => {
    if (!la) return;
    setPhase("in");
    tiens(false);
    left.current = HOLD_MS;
    const a = setTimeout(() => setPhase("open"), inMs);
    const b = setTimeout(() => setPhase("hold"), inMs + openMs);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [cle, la, inMs, openMs]);

  /**
   * LA POSE, ET ELLE SEULE EST SUSPENDABLE.
   *
   * Le nettoyage de cet effet fait double emploi, et c'est voulu : il annule le
   * minuteur ET retranche le temps déjà écoulé. Il tourne aussi bien quand la
   * souris arrive (suspension) que quand la pose s'achève (`left` n'est alors
   * plus lu) — une seule branche à écrire, aucune date à tenir ailleurs.
   */
  useEffect(() => {
    if (phase !== "hold" || held) return;
    const from = Date.now();
    const t = setTimeout(() => setPhase("textOut"), left.current);
    return () => {
      clearTimeout(t);
      left.current = Math.max(0, left.current - (Date.now() - from));
    };
  }, [phase, held]);

  /* ── LA SORTIE, EN DEUX EFFETS, ET IL EN FAUT DEUX ─────────────────────────
     Ces deux transitions ont tenu dans UN SEUL effet, et c'était un bug : il
     posait deux minuteurs (passer à « out », puis appeler `next()`) et dépendait
     de `phase`. Le premier minuteur changeait justement `phase` — donc React
     nettoyait l'effet, donc il ANNULAIT LE SECOND. `next()` n'était jamais
     appelé, `current` restait occupé à vie, et tous les badges suivants
     s'empilaient dans une file qui n'avançait plus.

     Ça ne se voyait pas sur un vrai badge (on n'en gagne pas deux dans la
     minute) mais le bouton de test le montrait au deuxième clic : le premier
     s'affichait, plus jamais rien.

     La règle qui en sort : **un effet ne pose pas un minuteur qui survivra au
     changement d'état qu'un autre de ses minuteurs provoque.** Un effet par
     transition, chacun déclenché par la phase qu'il quitte. */
  useEffect(() => {
    if (phase !== "textOut") return;
    const t = setTimeout(() => setPhase("out"), TEXT_OUT_MS);
    return () => clearTimeout(t);
  }, [phase]);

  /* Le jeton est parti : on passe au badge suivant de la file. */
  useEffect(() => {
    if (phase !== "out") return;
    const t = setTimeout(() => suite.current(), outMs);
    return () => clearTimeout(t);
  }, [phase, outMs]);

  /** Abreger : la sortie, animation comprise, meme pendant l'arrivee. */
  const abrege = useCallback(() => setPhase((p) => (p === "textOut" || p === "out" ? p : "textOut")), []);
  useEffect(() => {
    if (!la) return;
    const touche = (e: KeyboardEvent) => e.key === "Escape" && abrege();
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  }, [cle, la, abrege]);
  return { phase, held, tiens, abrege, inMs, openMs, outMs };
}

/** L'impact : le halo, l'onde, les rayons, la gerbe. De la peinture, muette et transparente aux clics. */
export function Impact({ couleur, etoiles, bits, taille, inMs, lent = 1, etincelleMs = 1100 }: { couleur: string; etoiles: string[]; bits: Spark[]; taille: number; inMs: number; lent?: number; etincelleMs?: number }) {
  return (
    <>
      <div
        className="as-ach-halo"
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          margin: "auto",
          width: taille + 20,
          height: taille + 20,
          borderRadius: "50%",
          background: `radial-gradient(circle, ${couleur}66 0%, transparent 70%)`,
          animation: `asAchHalo ${950 * lent}ms ease-out ${inMs * 0.38}ms both`,
          pointerEvents: "none",
        }}
      />
      <div
        className="as-ach-ring"
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          margin: "auto",
          width: taille,
          height: taille,
          borderRadius: "50%",
          border: `10px solid ${couleur}`,
          animation: `asAchRing ${760 * lent}ms cubic-bezier(.16,.8,.3,1) ${inMs * 0.4}ms both`,
          pointerEvents: "none",
        }}
      />
      {RAYS.map((deg) => (
        <span
          key={deg}
          className="as-ach-ray"
          aria-hidden="true"
          style={{
            position: "absolute",
            top: "50%",
            left: "50%",
            width: 3,
            height: taille * 1.5,
            marginTop: -taille * 0.75,
            marginLeft: -1.5,
            borderRadius: 2,
            background: `linear-gradient(to bottom, transparent, ${couleur}, transparent)`,
            ["--as-rot" as string]: `${deg}deg`,
            animation: `asAchRay ${620 * lent}ms cubic-bezier(.2,.9,.3,1) ${inMs * 0.42}ms both`,
            pointerEvents: "none",
          }}
        />
      ))}
      {bits.map((b, i) => (
        <span
          key={i}
          className="as-ach-spark"
          aria-hidden="true"
          style={{
            position: "absolute",
            top: "50%",
            left: "50%",
            width: b.size,
            height: b.size,
            marginTop: -b.size / 2,
            marginLeft: -b.size / 2,
            borderRadius: b.square ? 1 : "50%",
            background: etoiles[i % (etoiles.length || 1)] || couleur,
            boxShadow: `0 0 6px ${couleur}aa`,
            ["--as-dx" as string]: `${b.dx}px`,
            ["--as-dy" as string]: `${b.dy}px`,
            ["--as-fall" as string]: `${b.fall}px`,
            ["--as-sc" as string]: String(b.sc),
            animation: `asAchSpark ${etincelleMs * lent}ms cubic-bezier(.12,.7,.3,1) ${inMs * 0.34 + b.delay}ms both`,
            pointerEvents: "none",
          }}
        />
      ))}
    </>
  );
}
