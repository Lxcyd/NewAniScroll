/**
 * Le catalogue des blocs du profil.
 *
 * Une entrée par widget : sa taille par défaut, sa couleur de pastille, et —
 * le champ qui compte — la SOURCE dont il a besoin pour dire quelque chose de
 * vrai :
 *
 *   "list"   la liste du profil (AniList ou la sauvegarde du compte) ;
 *   "device" les traces de lecture de CET appareil (lib/watch/progress.ts) —
 *            elles ne décrivent que le visiteur, donc ces blocs ne sont
 *            proposés qu'au propriétaire du profil ;
 *   "none"   rien à chercher, le bloc se suffit ;
 *   "soon"   aucune source n'existe encore. Le bloc reste proposé, avec un état
 *            vide explicite : on montre la mise en page sans afficher un
 *            chiffre faux (décision du 31/08/2026).
 *
 * Les libellés passent par i18n (`profile.blocks.<id>.title` / `.desc`).
 */

import { DEFAULT_BOUNDS, isValidLayout, MAX_BLOCKS, sanitizeLayout, type Bounds, type GridItem } from "./grid";

export type BlockSource = "list" | "device" | "none" | "soon";

export type BlockDef = {
  id: string;
  /** [colonnes, lignes] à l'ajout. */
  size: [number, number];
  /**
   * [colonnes, lignes] au plus petit / au plus grand. Absent : la grille entière
   * (1×1 à 4×4). Un bloc dont la mise en page ne tient pas dans une colonne le
   * DIT ici plutôt que de se laisser écraser au coin.
   */
  min?: [number, number];
  max?: [number, number];
  /** Largeur et hauteur toujours égales (cf. Bounds.square, grid.ts). */
  square?: boolean;
  /**
   * La couleur du bloc — sa pastille d'icône dans la BIBLIOTHÈQUE, et rien
   * d'autre depuis que les en-têtes ont perdu la leur : une pastille par carte
   * faisait une grille de points colorés qui ne distinguait rien, chaque bloc
   * portant déjà son nom.
   */
  color: string;
  source: BlockSource;
  /** Emoji du catalogue — décoratif, jamais porteur d'information seule. */
  icon: string;
  /** Combien de fois le bloc peut être posé (08/11/2026, Luc). Absent : une. */
  multi?: number;
};

export const BLOCKS: BlockDef[] = [
  // 1×2 au minimum, 2×4 au maximum (hauteur × largeur) : sous deux colonnes la
  // vignette et le titre ne cohabitent plus, au-delà de deux lignes la carte est
  // un grand vide autour d'une seule ligne d'historique.
  {
    id: "resume",
    size: [2, 1],
    min: [2, 1],
    max: [4, 2],
    color: "#F59E0B",
    source: "device",
    icon: "▶",
  },
  // 1×2 au minimum, 2×4 au maximum (hauteur × largeur) : sous deux colonnes il
  // ne reste pas la place d'une affiche et de son titre à côté des flèches, et
  // au-delà de deux lignes la vitrine serait une bande haute de 900 px pour des
  // couvertures 2:3.
  {
    id: "favorites",
    size: [4, 1],
    min: [2, 1],
    max: [4, 2],
    color: "#E94560",
    source: "list",
    icon: "★",
    /* Une vitrine par liste (08/11/2026, Luc : « infini ») — borné par les 40
       blocs d'une disposition (profile-layout.ts). */
    multi: Infinity,
  },
  // Deux colonnes au minimum : sous cette largeur, la vignette 16:9 et la
  // colonne de texte ne cohabitent plus. Trois lignes au maximum — c'est une
  // LISTE, elle gagne à être haute, contrairement aux deux blocs ci-dessus qui
  // n'ont qu'une ligne de contenu à étirer.
  {
    id: "recents",
    size: [2, 2],
    min: [2, 1],
    max: [4, 3],
    color: "#E94560",
    source: "device",
    icon: "↷",
  },
  // 1×1 au minimum, 2×2 au maximum. Une ligne de ce bloc est un point, un nom,
  // une barre et un nombre : elle tient dans une colonne, contrairement aux
  // blocs à vignette ci-dessus. Et deux lignes suffisent — au-delà, six statuts
  // flotteraient dans une colonne haute de 950 px.
  {
    id: "statuses",
    size: [2, 1],
    min: [1, 1],
    max: [2, 2],
    color: "#22c55e",
    source: "list",
    icon: "◍",
  },
  // 1×1 au minimum, 2×4 au maximum (hauteur × largeur). Dix colonnes tiennent
  // dans UNE colonne de grille : elles se resserrent, elles ne se coupent pas —
  // un histogramme se lit par sa forme, et une forme reste lisible étroite,
  // contrairement aux blocs à vignette ci-dessus. Deux lignes au plus : au-delà,
  // ce sont dix barres hautes de 900 px, et comparer deux hauteurs ne gagne
  // rien à les allonger.
  {
    id: "scores",
    size: [2, 1],
    min: [1, 1],
    max: [4, 2],
    color: "#FFD700",
    source: "list",
    icon: "▮",
  },
  // 2×2 au minimum : le radar porte SEIZE étiquettes autour de sa toile, deux
  // lignes chacune. Sous cette taille elles tombent à six pixels de corps — la
  // figure resterait lisible, ses chiffres non, et ce sont eux qu'on vient lire.
  // Le plancher a été ouvert à 1×1 le temps d'aller voir la carte minuscule ;
  // elle confirme le motif, il est refermé.
  {
    id: "genres",
    size: [2, 2],
    min: [2, 2],
    color: "#A855F7",
    source: "list",
    icon: "◳",
  },
  /* Large et basse : une frise se lit en longueur, et sa hauteur ne sert qu'à
     loger l'amplitude de la courbe. Quatre colonnes par défaut, jamais moins de
     deux — sous cette largeur, la carte ne montre plus que quatre années à la
     fois et le défilement devient le seul moyen de voir la forme, qui est
     pourtant tout ce qu'on vient chercher. */
  { id: "years", size: [4, 1], min: [2, 1], max: [4, 2], color: "#5EC9CE", source: "list", icon: "◠" },
  /* De 1×1 à 2×2 (25/10/2026, Luc) : une liste de noms n'a rien à faire sur
     toute la largeur de la grille. */
  { id: "studios", size: [2, 1], min: [1, 1], max: [2, 2], color: "#FFD700", source: "list", icon: "◆" },
  // 1×2 au minimum (hauteur × largeur, 25/10/2026, Luc) : sur une colonne le
  // titre se coupait à « Firefly Wedd… ».
  { id: "season", size: [4, 1], min: [2, 1], max: [4, 3], color: "#22c55e", source: "list", icon: "❂" },
  /* 1×1 à 3×4 (hauteur × largeur, 25/10/2026) : les colonnes suivent la
     largeur de la carte, un portrait rond tient dans une seule colonne. */
  { id: "characters", size: [4, 1], min: [1, 1], max: [4, 3], color: "#E94560", source: "list", icon: "☺" },
  /* Le journal des jours regardés (25/10/2026, Luc), tiré de la table de
     progression comme la flamme. */
  /* CARRÉ SEULEMENT, 2×2 à 4×4 (28/10/2026, Luc ; 4×4 ouvert le 02/11 pour
     tester) : un mois est un carré de 7 colonnes, il n'a rien à gagner à être
     étiré dans un sens. */
  { id: "calendar", size: [2, 2], min: [2, 2], max: [4, 4], square: true, color: "#3B82F6", source: "device", icon: "▦" },
  /* Le même journal, jusqu'à douze mois (28/10/2026, Luc). Une ligne de haut,
     de 1 à 4 colonnes de large (« 1×4 », hauteur × largeur, 02/11/2026) : les
     cases gardent leur taille, la largeur décide du nombre de mois. */
  { id: "heatmap", size: [4, 1], min: [1, 1], max: [4, 1], color: "#E94560", source: "device", icon: "▨" },
  /* LES SEPT DERNIERS, SORTIS DE « SOON » (03/11/2026, Luc). Chacun a trouvé
     sa source sans rien ajouter côté serveur :
     - binge, objectif, bingo : la table de progression, comme la flamme ;
     - épinglés, génériques : la disposition elle-même (réglages `pins`,
       `themes`, publics comme elle) ;
     - badges : la collection de badges du profil ;
     - affinité : les listes des profils visités, gardées sur l'appareil. */
  { id: "binge", size: [2, 1], min: [1, 1], max: [2, 1], color: "#F59E0B", source: "device", icon: "⏱" },
  /* Deux au plus (08/11/2026, Luc) : un en épisodes, un en animes. */
  { id: "goal", size: [1, 1], min: [1, 1], max: [2, 2], color: "#A855F7", source: "device", icon: "◎", multi: 2 },
  { id: "pinned", size: [4, 1], min: [2, 1], max: [4, 1], color: "#E94560", source: "list", icon: "❏", multi: Infinity },
  { id: "themes", size: [2, 2], min: [2, 1], max: [4, 3], color: "#A855F7", source: "list", icon: "♪" },
  /* « Badges & succès » retiré le 03/11/2026 (Luc) : l'onglet Badges suffit. */
  { id: "affinity", size: [2, 1], min: [2, 1], max: [4, 2], color: "#22c55e", source: "list", icon: "≈" },
  { id: "bingo", size: [2, 2], min: [2, 2], max: [4, 4], square: true, color: "#3B82F6", source: "device", icon: "▩" },
];

/**
 * LES RÉGLAGES D'UN BLOC.
 *
 * Un interrupteur, une clé, un défaut. La valeur choisie voyage dans la
 * disposition (`GridItem.s`, cf. grid.ts) et n'y est écrite que si elle DIFFÈRE
 * du défaut — une grille par défaut reste ainsi exactement l'objet qu'elle
 * était, et changer d'avis sur un défaut change le comportement des profils qui
 * n'y ont jamais touché, ce qui est le but d'un défaut.
 *
 * La roue dentée est offerte sur TOUS les blocs, y compris ceux qui n'ont
 * encore rien à régler : la commande est au même endroit partout, et un panneau
 * qui dit « rien à régler ici » se lit mieux qu'un bouton qui apparaît sur
 * certaines cartes et pas sur d'autres. Le libellé d'une option est
 * `profile.widgets.options.<clé>`.
 */
export type BlockOption =
  /** Un interrupteur. */
  | { key: string; on: boolean }
  /** Un choix dans une liste fermée. `on` absent : c'est ce qui les distingue. */
  | { key: string; choices: readonly string[]; value: string; segmented?: boolean }
  /**
   * Une PLAGE de valeurs, deux poignées sur un rail.
   *
   * Elle est rangée comme une chaîne « bas-haut » plutôt que comme deux clés :
   * les deux bornes n'ont aucun sens l'une sans l'autre, et un stockage qui
   * n'accepte que des booléens et des chaînes (cf. GridItem.s) n'a pas eu à
   * apprendre un troisième type pour ça.
   */
  | { key: string; range: [number, number]; step: number; value: string }
  /**
   * Des cases à cocher dans un menu. Rangé comme un tableau JSON en chaîne (le
   * stockage ne prend que booléens et chaînes) ; `value` est le défaut.
   */
  | { key: string; multi: readonly string[]; value: readonly string[] }
  /**
   * Un curseur à UNE poignée, sur des entiers. Rangé en chaîne comme le reste.
   * `zero`, quand il est donné, nomme la position 0 (« Auto »). `input`
   * ajoute une case où taper la valeur, avec ses propres bornes (plus larges
   * que le rail) ; `step` est le pas du rail.
   */
  | { key: string; slider: [number, number]; value: number; zero?: string; step?: number; input?: [number, number] };

/** Les six statuts, clés AniList, dans l'ordre du site. */
export const STATUS_KEYS = [
  "CURRENT",
  "REPEATING",
  "COMPLETED",
  "PLANNING",
  "PAUSED",
  "DROPPED",
] as const;

/**
 * Les listes que le bloc « favoris » sait mettre en vitrine.
 *
 * `favourites` d'abord — les favoris déclarés, le comportement historique et le
 * défaut. Viennent ensuite les listes de statut, dans l'ordre où elles se lisent
 * ailleurs sur le site (cf. STATUS_TO_LIST). Ce sont des valeurs de
 * STATUS_TO_LIST et pas des statuts AniList bruts : c'est ce que `listLabel`
 * sait traduire, donc le même nom qu'ailleurs pour la même liste.
 */
export const FAVORITE_SOURCES = [
  "favourites",
  "Watching",
  "Rewatching",
  "Completed",
  "Planning",
  "Paused",
  "Dropped",
] as const;

const OPTIONS: Record<string, BlockOption[]> = {
  resume: [{ key: "ambient", on: true }],
  /* La série de jours consécutifs, dans le coin de l'en-tête. Allumée par
     défaut : elle est la récompense d'une habitude, et cachée par défaut
     personne ne la découvrirait. Éteignable parce qu'un compteur de régularité
     n'est pas une bonne nouvelle pour tout le monde. */
  recents: [
    { key: "streak", on: true },
    /* La couverture de l'anime à la place de l'image de l'épisode (25/10/2026,
       Luc). Éteint par défaut : l'image d'épisode dit OÙ on en est. */
    { key: "coverArt", on: false },
  ],
  /* Compter les listes personnalisées PLUTÔT QUE les statuts. Éteint par
     défaut : les statuts existent sur tous les profils, les listes inventées
     n'existent que sur certains — un défaut allumé ouvrirait le bloc sur un état
     vide chez la plupart des gens. Un interrupteur et pas un menu : les deux
     répartitions ne se mélangent pas (une entrée a UN statut, mais peut être
     dans trois listes personnalisées, donc les totaux ne se comparent pas). */
  /* LES LISTES À COMPTER, cochées dans un menu (25/10/2026, Luc) : les six
     statuts et les listes personnalisées, mélangeables. Il remplace
     l'interrupteur `customLists` (« statuts OU listes perso »), qui reste lu
     pour les profils qui l'avaient allumé (cf. ProfileOverview). Défaut : les
     six statuts. Attention en mélangeant : une entrée a UN statut mais peut
     être dans trois listes perso, donc les totaux ne s'additionnent pas. */
  statuses: [{ key: "lists", multi: STATUS_KEYS, value: STATUS_KEYS }],
  /* Ne garder que les titres TERMINÉS — re-visionnages compris (cf. `FINISHED`,
     insights.ts). Allumé par défaut, contrairement aux autres filtres du
     profil : une note posée sur un titre qu'on regarde encore ou qu'on a
     abandonné en route ne dit pas la même chose que celle d'une œuvre vue en
     entier, et les mélanger fait une moyenne de deux populations — le piège
     qu'on a déjà payé ailleurs. La distribution par défaut est donc celle des
     jugements achevés ; l'interrupteur rouvre le bloc à tout ce qui est noté. */
  scores: [{ key: "completedOnly", on: true }],
  /* Même filtre, même défaut, pour la même raison : la silhouette d'un profil
     est celle de ce qu'il a VU. Un titre en plan-to-watch ou lâché au deuxième
     épisode pèse autant qu'une série finie dans le compte d'un genre, et une
     liste d'attente est faite d'intentions — elle raconte ce qu'on croit aimer,
     pas ce qu'on a regardé. L'interrupteur rouvre le radar à toute la liste. */
  genres: [{ key: "completedOnly", on: true }],
  /* Même filtre, même défaut (25/10/2026, Luc) : la moyenne d'un studio se
     lit sur ce qu'on a VU de lui. */
  studios: [{ key: "completedOnly", on: true }],
  /* Les titres en RE-VISIONNAGE dans « En cours » : allumé, c'est ce qu'on
     regarde en ce moment, au même titre qu'une première fois. */
  season: [
    /* LES DIFFUSIONS EN TÊTE (25/10/2026, Luc) : les titres dont un épisode
       sort bientôt passent devant, du plus proche au plus lointain, avec le
       compte à rebours sur l'affiche. Allumé par défaut. */
    { key: "airingFirst", on: true },
    { key: "rewatching", on: true },
    /* Le nombre de titres par ligne (25/10/2026, Luc). « auto » suit la
       largeur de la carte. */
    /* Un CURSEUR, plus un menu (Luc, même jour) : 0 = Auto. */
    /* La taille des cartes (25/10/2026, Luc) : « normal » = la carte
       d'origine ; « small » resserre affiche, titre et barre pour en voir plus ;
       « large » agrandit tout. En boutons segmentés, pas en menu, APRÈS le
       nombre par ligne (Luc, même jour). */
    { key: "perRow", slider: [0, 5], value: 0, zero: "auto" },
    { key: "cardSize", choices: ["small", "normal", "large"], value: "normal", segmented: true },
  ],
  /* La taille des portraits, comme « En cours » (25/10/2026), et l'anime
     d'origine sous le nom. Pas de nombre par ligne : retiré le même jour (Luc),
     les colonnes suivent la largeur de la carte. */
  /* LE CALENDRIER (02/11/2026, Luc) : « Affiches dans les cases » retiré (les
     affiches sont toujours là). Seize réglages essayés le même jour, un seul
     gardé : les autres animes du jour en bulles au survol. */
  calendar: [{ key: "calBubbles", on: true }],
  /* La série en cours et le record, en petit à côté des flèches (03/11/2026,
     Luc) : ce qui reste de l'ancienne ligne de bilan. */
  heatmap: [{ key: "heatStreak", on: true }],
  /* La journée record (bloc `binge`, 03/11/2026, Luc) : l'ordre du paquet —
     le plus regardé devant, ou la journée dans l'ordre. */
  binge: [{ key: "bingeOrder", choices: ["most", "watched"], value: "most", segmented: true }],
  /* L'objectif de l'année (03/11/2026) : ce qu'on compte, et combien — un
     curseur et une case où taper le nombre (Luc, même jour). La couleur de
     l'anneau qui va du rouge (loin du but) au vert (tout proche) : allumée par
     défaut (Luc, même jour) ; éteinte, l'anneau garde la couleur du site. */
  goal: [
    { key: "goalUnit", choices: ["episodes", "animes"], value: "episodes", segmented: true },
    { key: "goalTarget", slider: [10, 2000], step: 10, value: 250, input: [1, 9999] },
    { key: "goalColor", on: true },
  ],
  /* La note du profil sous chaque épinglé (03/11/2026, Luc). */
  pinned: [{ key: "pinScore", on: true }],
  /* Le Top OP / ED : l'ordre choisi, ou par type — OP, ED, puis musiques
     (03/11/2026, Luc). */
  themes: [{ key: "themesSort", choices: ["mine", "kind"], value: "mine", segmented: true }],
  /* L'affinité (04/11/2026, Luc) : les nouveaux amis s'ajoutent d'eux-mêmes
     (allumé). L'ordre se règle au crayon, qui range `affinitySort`,
     `affOrder` et `affHidden`. */
  affinity: [{ key: "affAuto", on: true }],
  /* La taille de la grille du bingo (04/11/2026, Luc). Les objectifs se
     choisissent au crayon et se rangent sous `bingoCells`. */
  bingo: [
    { key: "bingoSize", choices: ["3", "4", "5"], value: "3", segmented: true },
    /* La durée de MON bingo (04/11/2026, Luc) ; « Perso » = dates au crayon. */
    { key: "bingoSpan", choices: ["season", "month", "year", "custom"], value: "season", segmented: true },
  ],
  characters: [
    { key: "showFrom", on: true },
    { key: "cardSize", choices: ["small", "normal", "large"], value: "normal", segmented: true },
  ],
  /* Même filtre encore : la frise raconte les époques qu'on a VUES, et une
     liste d'attente pleine de sorties de l'an prochain lui collerait une pointe
     à droite qui n'est pas du visionnage.
     `skipEmpty` est éteint par défaut, et c'est l'inverse d'un oubli : les
     années à zéro sont ce qui fait d'une suite de points une FRISE. Les retirer
     colle 1998 contre 2011 à un pas de distance et la courbe montre une
     continuité là où il y a treize ans de silence — mais sur une liste trouée,
     serrer les années servies est parfois exactement ce qu'on veut voir. */
  years: [
    { key: "completedOnly", on: true },
    { key: "skipEmpty", on: false },
  ],
  favorites: [
    { key: "source", choices: FAVORITE_SOURCES, value: "favourites" },
    { key: "scores", range: [0, 10], step: 0.5, value: "0-10" },
    /* Faux par défaut, et c'est le point du réglage : la vitrine classe par
       note, donc une entrée sans note n'a pas de rang. Elle finirait en queue
       de bande sans qu'on sache pourquoi elle y est. */
    { key: "unrated", on: false },
    { key: "trailer", on: true },
    /* DÉFILEMENT AUTOMATIQUE (09/12/2026, Luc) : la bande tourne toute seule,
       en boucle, et n'est plus qu'un affichage — ni lien, ni glissé, ni
       flèches, ni bande-annonce. Éteint par défaut : la vitrine reste une
       liste qu'on parcourt tant qu'on ne demande pas une vitrine animée. */
    { key: "autoScroll", on: false },
  ],
};

/** Les bornes d'une plage : ce qui est rangé, sinon le défaut du catalogue. */
export function blockOptionRange(
  id: string,
  key: string,
  saved: Record<string, boolean | string> | undefined,
): [number, number] {
  const def = optionDef(id, key);
  if (!def || !("range" in def)) return [0, 0];
  const parse = (s: string): [number, number] | null => {
    const m = /^(-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)$/.exec(s);
    if (!m) return null;
    const lo = Number(m[1]);
    const hi = Number(m[2]);
    // Hors bornes ou à l'envers : la valeur vient d'un navigateur, et une plage
    // inversée ne filtrerait rien du tout sans le dire.
    if (!(lo >= def.range[0] && hi <= def.range[1] && lo <= hi)) return null;
    return [lo, hi];
  };
  const v = saved?.[key];
  return (typeof v === "string" ? parse(v) : null) ?? parse(def.value) ?? def.range;
}

export function blockOptions(id: string): BlockOption[] {
  return OPTIONS[blockType(id)] ?? [];
}

function optionDef(id: string, key: string): BlockOption | undefined {
  return blockOptions(id).find((o) => o.key === key);
}

/** L'état d'un interrupteur : ce qui est rangé, sinon le défaut du catalogue. */
export function blockOption(
  id: string,
  key: string,
  saved: Record<string, boolean | string> | undefined,
): boolean {
  const v = saved?.[key];
  if (typeof v === "boolean") return v;
  const def = optionDef(id, key);
  return def && "on" in def ? def.on : false;
}

/**
 * Le choix d'un menu déroulant : ce qui est rangé, sinon le défaut.
 *
 * Une valeur rangée qui ne fait PLUS partie des choix est ignorée. Elle arrive
 * d'un navigateur, elle a pu être écrite quand le catalogue proposait autre
 * chose, et un widget qui filtre sur une liste qui n'existe pas serait vide
 * sans rien expliquer.
 */
export function blockOptionValue(
  id: string,
  key: string,
  saved: Record<string, boolean | string> | undefined,
  /** Les choix que le catalogue ne peut pas connaître — les listes
   *  personnalisées d'un profil, qui n'existent que dans SA liste. */
  extra: readonly string[] = [],
): string {
  const def = optionDef(id, key);
  if (!def || !("choices" in def)) return "";
  const v = saved?.[key];
  const ok = typeof v === "string" && (def.choices.includes(v) || extra.includes(v));
  return ok ? (v as string) : def.value;
}

/** La position d'un curseur : l'entier rangé s'il est dans les bornes, sinon
 *  le défaut. (Un ancien « auto » rangé par le menu d'avant redevient 0.) */
export function blockOptionNumber(
  id: string,
  key: string,
  saved: Record<string, boolean | string> | undefined,
): number {
  const def = optionDef(id, key);
  if (!def || !("slider" in def)) return 0;
  const n = Number(saved?.[key]);
  const [lo, hi] = def.input ?? def.slider;
  return Number.isInteger(n) && n >= lo && n <= hi ? n : def.value;
}

/**
 * Les cases cochées d'un menu multiple : ce qui est rangé, sinon `fallback`,
 * sinon le défaut. Comme pour un menu simple, une valeur qui n'existe plus
 * (liste perso supprimée) est ignorée.
 */
export function blockOptionList(
  id: string,
  key: string,
  saved: Record<string, boolean | string> | undefined,
  extra: readonly string[] = [],
  fallback?: readonly string[],
): string[] {
  const def = optionDef(id, key);
  if (!def || !("multi" in def)) return [];
  const known = new Set([...def.multi, ...extra]);
  const v = saved?.[key];
  if (typeof v === "string") {
    try {
      const arr = JSON.parse(v);
      if (Array.isArray(arr)) return arr.filter((x) => typeof x === "string" && known.has(x));
    } catch {
      /* valeur abîmée : le défaut */
    }
  }
  return [...(fallback ?? def.value)];
}

const BY_ID = new Map(BLOCKS.map((b) => [b.id, b]));

/**
 * UN MÊME BLOC POSÉ PLUSIEURS FOIS (08/11/2026, Luc). La première instance
 * garde le nom du bloc (`favorites`), ce qui laisse les dispositions déjà
 * rangées telles quelles ; les suivantes prennent un numéro (`favorites~2`).
 * Chacune porte ses propres réglages (`GridItem.s`). Toutes les fonctions de
 * ce fichier acceptent l'une ou l'autre forme.
 */
export function blockType(id: string): string {
  const k = id.indexOf("~");
  return k < 0 ? id : id.slice(0, k);
}

/** Combien d'instances du bloc une disposition peut porter. */
export function blockLimit(id: string): number {
  return BY_ID.get(blockType(id))?.multi ?? 1;
}

/** Le prochain identifiant libre pour le bloc `type`, ou null s'il est au
    plafond. Le plus petit numéro libre : un numéro ne dépasse jamais le
    plafond, ce que `isKnownBlock` vérifie. */
export function nextInstance(ids: readonly string[], type: string): string | null {
  const have = new Set(ids);
  const count = ids.filter((i) => blockType(i) === type).length;
  if (count >= blockLimit(type)) return null;
  if (!have.has(type)) return type;
  for (let n = 2; ; n++) if (!have.has(`${type}~${n}`)) return `${type}~${n}`;
}

export function blockDef(id: string): BlockDef | undefined {
  return BY_ID.get(blockType(id));
}

export function isKnownBlock(id: string): boolean {
  const m = /^([a-z]+)(?:~([1-9]\d{0,2}))?$/.exec(id);
  if (!m || !BY_ID.has(m[1])) return false;
  /* V2-S-1 (28/11/2026) : `multi: Infinity` laissait passer `favorites~999` ;
     le numéro ne dépasse plus les 40 blocs d'une disposition. */
  return !m[2] || (Number(m[2]) >= 2 && Number(m[2]) <= Math.min(blockLimit(m[1]), MAX_BLOCKS));
}

export function blockSize(id: string): [number, number] {
  return blockDef(id)?.size ?? [2, 1];
}

/** Les bornes de redimensionnement d'un bloc, pour lib/profile/grid.ts. */
export function blockBounds(id: string): Bounds {
  const def = blockDef(id);
  if (!def) return DEFAULT_BOUNDS;
  return {
    minW: def.min?.[0] ?? DEFAULT_BOUNDS.minW,
    minH: def.min?.[1] ?? DEFAULT_BOUNDS.minH,
    maxW: def.max?.[0] ?? DEFAULT_BOUNDS.maxW,
    maxH: def.max?.[1] ?? DEFAULT_BOUNDS.maxH,
    ...(def.square ? { square: true } : null),
  };
}

/**
 * La disposition de départ : ce qu'un profil montre avant que son propriétaire
 * n'y touche. Uniquement des blocs alimentés — un profil neuf ne s'ouvre pas
 * sur une grille d'états vides.
 *
 * Le visiteur d'un profil qui n'est pas le sien ne voit pas les blocs
 * "device" : ils décriraient SA lecture à lui, pas celle du profil.
 */
/* LA DISPOSITION DE LUC (07/11/2026, Luc : « met ça par défaut ») : places,
   tailles et réglages repris de son profil. Seuls les réglages génériques sont
   gardés — ses objectifs perso, ses dates, ses cases cochées et l'ordre de ses
   amis restent à lui. */
export const DEFAULT_LAYOUT: readonly GridItem[] = [
  { i: "resume", x: 0, y: 0, w: 2, h: 1 },
  { i: "heatmap", x: 2, y: 0, w: 2, h: 1 },
  { i: "calendar", x: 0, y: 1, w: 2, h: 2 },
  { i: "statuses", x: 2, y: 1, w: 2, h: 1 },
  { i: "affinity", x: 2, y: 2, w: 2, h: 1 },
  { i: "favorites", x: 0, y: 3, w: 4, h: 1 },
  { i: "season", x: 0, y: 4, w: 4, h: 2 },
  { i: "recents", x: 0, y: 6, w: 2, h: 2 },
  { i: "binge", x: 2, y: 6, w: 2, h: 1 },
  { i: "goal", x: 2, y: 7, w: 2, h: 1 },
  { i: "characters", x: 0, y: 8, w: 4, h: 1 },
  { i: "bingo", x: 0, y: 9, w: 4, h: 4, s: { bingoSize: "5", bingoMode: "season" } },
];

export const DEFAULT_BLOCKS: readonly string[] = DEFAULT_LAYOUT.map((o) => o.i);

/**
 * Les blocs qu'un visiteur peut voir sur le profil d'un autre : tous.
 *
 * Cette fonction retirait les blocs `device` — reprendre la lecture, vu
 * récemment. Ce n'était pas de la pudeur : ils lisaient le localStorage du
 * navigateur qui AFFICHE la page, donc sur le profil d'un autre ils auraient
 * montré la lecture du visiteur sous le nom du propriétaire. Les masquer était
 * la seule réponse honnête tant que la source était celle-là.
 *
 * Elle ne l'est plus. lib/profile/activity.ts reconstruit l'historique du
 * PROPRIÉTAIRE depuis sa sauvegarde de compte, et le rendu serveur le passe aux
 * blocs quand le lecteur n'est pas chez lui. Le motif du masquage a disparu
 * avec la cause.
 *
 * Le paramètre `isOwner` reste : quatre appelants le passent, et c'est encore
 * lui qui dira quoi faire le jour où un réglage de visibilité apparaîtra —
 * aujourd'hui il n'y en a aucun, on retire le bloc pour ne rien publier, la
 * disposition étant elle-même publique.
 */
export function visibleTo(_isOwner: boolean, id: string): boolean {
  return isKnownBlock(id);
}

/** Une disposition stockée, remise en forme — `null` si elle est illisible. */
export function parseLayout(raw: string | null | undefined): GridItem[] | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    return isValidLayout(value)
      ? sanitizeLayout(value, isKnownBlock, blockBounds)
      : null;
  } catch {
    return null;
  }
}

/**
 * SON PROFIL DIT-IL CE QU'IL REGARDE ? Retirer ces blocs est le seul moyen de ne pas publier sa
 * lecture : la rangee « Tes amis regardent » de l'accueil suit la meme regle (lib/auth/friends.ts).
 */
export function montreLectures(disposition: GridItem[] | null): boolean {
  return (disposition ?? DEFAULT_LAYOUT).some((o) => blockType(o.i) === "recents" || blockType(o.i) === "resume");
}
