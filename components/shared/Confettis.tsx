import { useMemo } from "react";

type Confetto = {
  x: number; delay: number; dur: number; cycles: number;
  sway: number; spin: number; w: number; h: number; col: string;
};

/**
 * LA PLUIE DE CONFETTIS (docs/COMPOSANTS.md) : badge mythique, et nouvelle annee (NouvelAn.tsx).
 *
 * Elle tombe SUR TOUTE LA LARGEUR DE L'ÉCRAN et derrière la carte, pas autour
 * du jeton : la gerbe d'étincelles occupe déjà le centre, et y ajouter des
 * confettis ne ferait qu'un tas plus dense au même endroit. Ce qu'on veut dire
 * est « ça déborde de la notification », et pour ça il faut qu'ils tombent là
 * où il n'y a rien.
 *
 * Trois désordres, comme pour la gerbe, et pour la même raison : un départ
 * échelonné (sinon tout tombe en rideau), une durée propre à chacun (sinon ils
 * atterrissent en même temps, ce qu'aucun objet ne fait), et un BALANCEMENT
 * latéral — c'est lui qui distingue un confetti d'une goutte de pluie, parce
 * qu'un rectangle léger ne tombe jamais droit.
 *
 * ── LA PLUIE FINIT AVEC LE BADGE, ET C'EST CALCULÉ, PAS APPROCHÉ ─────────────
 * Elle a d'abord été une salve unique : l'écran se vidait pendant les trois
 * dernières secondes, c'est-à-dire pendant la POSE, le moment où l'on regarde.
 * Puis `infinite`, qui règle ça mais ouvre l'autre bout du défaut : au démontage
 * de la notification, des confettis en pleine chute disparaissent D'UN COUP au
 * milieu de l'écran.
 *
 * On ne veut ni l'un ni l'autre : la pluie doit couvrir toute la ligne du temps
 * ET s'être entièrement écoulée par le bas au moment où le jeton repart. Un
 * nombre entier de cycles ne tombe évidemment pas juste tout seul ; c'est donc
 * la DURÉE qui est recalée sur lui.
 *
 *   fin     = `total` moins un retard propre à chacun, TIRÉ SUR UNE CHUTE
 *             ENTIÈRE (jusqu'à 0,9 × `brut`) — c'est ce qui fait que la pluie
 *             SE TARIT au lieu de s'arrêter net. Il a d'abord valu 700 ms fixes,
 *             et 700 ms sur une chute de 2 à 3 secondes ne sépare rien : les
 *             quarante-six confettis sortaient par le bas dans la même
 *             demi-seconde, ce qui se lit comme une disparition d'un coup — le
 *             rideau qu'on croyait avoir évité, déplacé à l'autre bout. Avec un
 *             retard à l'échelle de la chute, le dernier confetti qui apparaît
 *             en haut touche le bas de l'écran au moment où le jeton repart, et
 *             ceux d'avant s'écoulent échelonnés derrière lui.
 *   cycles  = le nombre entier de chutes le plus proche de la durée tirée.
 *   dur     = (fin − départ) / cycles, donc à quelques pourcents de la durée
 *             tirée, et toujours différente d'un confetti à l'autre.
 *
 * L'arrondi ne change donc la vitesse que de ce qu'il faut pour que la dernière
 * chute se termine à l'heure. Avec `both`, un confetti qui a fini tient sa
 * dernière image : sous l'écran, opacité nulle.
 */
function confetti(seed: number, total: number, n: number): Confetto[] {
  const out: Confetto[] = [];
  let s = (seed ^ 0x9e3779b9) >>> 0;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const cols = ["#ffc7b0", "#FF7F57", "#ffffff", "#E94560", "#ffd9a0"];
  for (let i = 0; i < n; i++) {
    const brut = 2100 + rnd() * 1600;
    /* ── LE DÉPART EST ÉTALÉ SUR UNE CHUTE ENTIÈRE, ET C'EST CE QUI FAIT UNE
       PLUIE PLUTÔT QUE DES SALVES ──────────────────────────────────────────
       Il l'était sur 900 ms, pour une chute de 2 à 3,7 s. Conséquence : les
       quarante-six confettis partaient tous dans le premier tiers de la
       première chute, donc ils RECOMMENÇAIENT tous ensemble aussi — et on
       voyait deux vagues nettement séparées, chacune suivie d'un trou.

       Le défaut n'est pas dans le nombre de confettis, il est dans leur
       PHASE : une pluie continue demande que les phases soient réparties sur
       tout le cycle, pas groupées dans un coin. Le départ est donc tiré sur
       la durée d'une chute complète, ce qui répartit les départs ET tous les
       recommencements qui en découlent. Le prix est un début plus progressif
       qu'un rideau simultané — et c'est mieux : la gerbe d'étincelles occupe
       déjà l'instant de l'impact. */
    const delay = rnd() * brut;
    /* Le `max` n'est pas décoratif : une pose abrégée (la croix, Échap) peut
       rendre `total` plus court qu'une seule chute, et une durée négative
       ferait disparaître la pluie au lieu de l'accélérer. */
    const fin = Math.max(brut * 0.6, total - rnd() * brut * 0.9 - delay);
    const cycles = Math.max(1, Math.round(fin / brut));
    out.push({
      x: rnd() * 100,
      delay,
      dur: fin / cycles,
      cycles,
      sway: (rnd() - 0.5) * 120,
      spin: 360 + rnd() * 900,
      w: 5 + Math.round(rnd() * 5),
      h: 8 + Math.round(rnd() * 8),
      col: cols[Math.floor(rnd() * cols.length)],
    });
  }
  return out;
}

/** `total` : toute la duree, en ms ; `n` : combien de confettis. */
export default function Confettis({ seed, total, n = 46 }: { seed: number; total: number; n?: number }) {
  const confettis = useMemo(() => confetti(seed, total, n), [seed, total, n]);
  return (
    <div
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 999999998,
        pointerEvents: "none",
        overflow: "hidden",
      }}
    >
      {confettis.map((c, i) => (
        <span
          key={i}
          style={{
            position: "absolute",
            top: -24,
            left: `${c.x}%`,
            width: c.w,
            height: c.h,
            background: c.col,
            borderRadius: 1,
            ["--as-cx" as string]: `${c.sway}px`,
            ["--as-cr" as string]: `${c.spin}deg`,
            /* LE TEMPS EST LINÉAIRE, ET C'EST UN CORRECTIF. Avec une
               courbe (`cubic-bezier(.25,.5,.5,1)`), les confettis
               semblaient s'arrêter à mi-chute puis repartir : une fonction
               d'interpolation CSS s'applique ENTRE CHAQUE PAIRE DE
               KEYFRAMES, pas sur toute la durée — la courbe décélérait
               jusqu'au keyframe à 50 %, puis recommençait. Linéaire est en
               plus le plus juste : un rectangle de papier atteint sa
               vitesse limite en quelques centimètres.

               Le nombre de cycles est calculé (cf. `confetti`) pour que la
               dernière chute sorte de l'écran quand le jeton repart. */
            animation: `asAchConfetti ${c.dur}ms linear ${c.delay}ms ${c.cycles} both`,
            /* ── LA PLUIE NE SE FIGE PLUS AU SURVOL ────────────────────
               Elle le faisait, pour garder le calage : le survol allonge
               la pose, donc sans pause les confettis auraient fini avant
               le jeton. Sauf qu'une pluie arrêtée en plein vol, avec des
               confettis suspendus au milieu de l'écran, est un BUG à
               l'œil — on ne met pas la gravité en pause parce qu'on
               approche la souris.
               Le calage reste ce qu'il vaut pour une pose normale ; sur
               une pose prolongée, la pluie s'achève avant le badge, ce
               qui est simplement ce que fait une pluie. */
          }}
        />
      ))}
    </div>
  );
}
