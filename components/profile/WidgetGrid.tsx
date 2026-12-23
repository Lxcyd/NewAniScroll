import { startTransition, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  COLS,
  DEFAULT_BOUNDS,
  GAP,
  ROW,
  clampSize,
  columnWidth,
  compact,
  pixelRect,
  reorderLine,
  resizeItem,
  rowCount,
  type Bounds,
  type GridItem,
} from "@/lib/profile/grid";
import { lazyBlock } from "./widgets/lazy";
import Sheet from "@/components/mobile/Sheet";
import { useTouchUI } from "@/lib/mobile/useTouchUI";
import { apresChargement } from "@/lib/ui/afterLoad";
/* Le panneau de réglages n'existe qu'en édition : son code (et celui de ses
   listes déroulantes) se charge à l'entrée en édition, pas avec la page
   (26/11/2026, passe vitesse). */
/* Le bingo sur telephone : ce que ses bords prennent en largeur (styles/mobile.css,
   `.as-bingo-grid`), et la hauteur de tout ce qui n'est pas la grille. */
const BINGO_BORDS = 20;
const BINGO_TETE = 102;
const WidgetSettings = lazyBlock(() => import("./WidgetSettings").then((m) => m.default));

/* `useLayoutEffect` n'existe pas au rendu serveur — React y avertit. Ce module
   est rendu des deux cotes : on prend l'effet de mise en page dans le
   navigateur, et l'effet ordinaire (jamais execute) sur le serveur. */
const useIsoLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

/**
 * La grille de widgets : pose, déplacement, redimensionnement.
 *
 * Le composant ne connaît AUCUN bloc — il reçoit une disposition et une
 * fonction qui peint un identifiant. Toute la géométrie vit dans
 * lib/profile/grid.ts ; ici il n'y a que le pointeur et les pixels.
 *
 * Hors mode réorganisation, rien n'est déplaçable : ni la carte ni le coin de
 * redimensionnement ne répondent, et un visiteur qui n'est pas le propriétaire
 * n'entre jamais dans ce mode.
 *
 * TROIS GESTES, PAS DIX BOUTONS. Chaque bloc portait, en édition, deux flèches
 * monter/descendre, quatre tailles types (S M L XL) et une croix : sept
 * commandes serrées dans l'en-tête, sur une carte qui fait parfois une colonne
 * de large, et toutes en double d'un geste qui existait déjà — les flèches de
 * ce que fait le glisser, les tailles de ce que fait le coin. Il ne reste que
 * les gestes : glisser l'en-tête, tirer le coin, un moins pour retirer, et une
 * roue dentée pour ce qu'aucun geste ne peut dire — les réglages du bloc.
 *
 * La roue n'apparaît pas SEULEMENT sur les blocs qui ont des réglages. Une
 * commande qui existe sur certaines cartes et pas sur d'autres se cherche ; le
 * panneau, lui, sait dire qu'il n'a rien à proposer. Et le composant ne connaît
 * toujours aucun bloc : il reçoit des interrupteurs déjà traduits et déjà
 * résolus (`options`) et rend des bascules (`onOption`).
 *
 * OÙ S'OUVRE LE PANNEAU, ET POURQUOI PAS AILLEURS. Sur la carte du bloc, en
 * frère des cartes et non en enfant : la carte coupe ce qui dépasse
 * (`overflow-hidden`) et un panneau posé dedans y était tronqué, tandis que
 * posé dans le conteneur de la grille il est libre et sait quand même où est sa
 * carte — `livePixels` le suit jusque pendant un déplacement.
 *
 * L'étape d'après avait été une fenêtre centrée, calquée sur l'éditeur de
 * liste. Elle réglait le découpage mais coûtait un aller-retour au centre de
 * l'écran pour un bloc qu'on est en train de regarder, et il fallait alors lui
 * réexpliquer de quel bloc il s'agissait — d'où sa couleur et son icône. Ouvert
 * sur la carte, le panneau n'a plus rien à réexpliquer : il est dessus.
 */

export type BlockChrome = {
  /** Un nœud et pas une chaîne : un titre peut avoir une forme courte pour les
   *  cartes étroites (cf. `blockTitle` dans ProfileOverview.tsx). */
  title: React.ReactNode;
  /** Le nom donné au bloc par le propriétaire, vide s'il n'en a pas donné. */
  name?: string;
  /** Le nom du catalogue, en texte : ce que le champ de renommage suggère. */
  defaultName?: string;
  /** Petite ligne grise à côté du titre (« 5 », « cette semaine »…). */
  meta?: string | null;
  /** Le bloc pose SES PROPRES commandes dans le coin haut-droit de l'en-tête
   *  (les flèches du carrousel de la vitrine). Elles sont en position absolue,
   *  donc hors du flux : sans cette réservation, un titre assez long passerait
   *  dessous au lieu de s'y arrêter. */
  endRoom?: boolean;
  /** Un CRAYON à gauche de la roue, en réorganisation : il remplace le contenu
   *  du bloc par `node`, sa version éditable, sur place (les personnages
   *  favoris, 25/10/2026, Luc). */
  editor?: { label: string; node: React.ReactNode };
  body: React.ReactNode;
};

type Props = {
  layout: GridItem[];
  onLayout: (next: GridItem[]) => void;
  renderBlock: (id: string) => BlockChrome | null;
  /**
   * Les tailles admises par un bloc. Le composant ne sait toujours rien des
   * blocs : il demande, il n'interroge aucun catalogue.
   */
  limits?: (id: string) => Bounds;
  /** Les réglages d'un bloc, déjà traduits et déjà résolus à leur état. */
  options?: (id: string) => WidgetOption[];
  onOption?: (id: string, key: string, value: boolean | string) => void;
  /** Renommer un bloc. Absent : les titres ne se modifient pas. */
  onRename?: (id: string, name: string) => void;
  editing: boolean;
  /** Faux : pas de moins dans le coin, les blocs ne se retirent pas (onglet
   *  Statistiques, 07/11/2026). La roue prend alors la place du moins. */
  removable?: boolean;
};

/**
 * Un réglage prêt à peindre : un interrupteur, ou un menu déroulant dont les
 * choix portent déjà leur libellé. La grille et son panneau ne savent rien de
 * plus — ce que la clé signifie ne regarde que l'appelant.
 */
export type WidgetOption =
  | { key: string; label: string; desc?: string; on: boolean }
  | {
      key: string;
      label: string;
      desc?: string;
      value: string;
      /** Une rangée de boutons côte à côte plutôt qu'un menu : pour quelques
       *  choix courts qu'on veut voir tous d'un coup (« Taille des cartes »). */
      segmented?: boolean;
      /** `color` peint la pastille du choix — celle de sa liste, à l'identique
       *  de l'éditeur de liste. `heart` la remplace par un cœur, pour les
       *  favoris, qui ne sont pas une liste comme les autres. */
      choices: {
        value: string;
        label: string;
        color?: string;
        heart?: boolean;
        group?: string;
        groupLabel?: string;
      }[];
    }
  /** Un curseur à une poignée ; `zeroLabel` nomme la position 0 (« Auto »). */
  | {
      key: string;
      label: string;
      desc?: string;
      single: {
        min: number;
        max: number;
        value: number;
        zeroLabel?: string;
        step?: number;
        /** Une case où taper la valeur, avec ses bornes. */
        input?: [number, number];
      };
    }
  /** Des cases à cocher dans un menu ; `values` sont les cochées. */
  | {
      key: string;
      label: string;
      desc?: string;
      values: string[];
      multi: { value: string; label: string; color?: string; group?: string; groupLabel?: string }[];
    }
  /** Une plage à deux poignées. `from`/`to` sont déjà bornés. */
  | {
      key: string;
      label: string;
      desc?: string;
      min: number;
      max: number;
      step: number;
      from: number;
      to: number;
    };

type Drag = {
  id: string;
  mode: "move" | "resize";
  sx: number;
  sy: number;
  /** Échelle d'affichage de la grille : < 1 dans la scène d'édition
      (ProfileStage), où le curseur parcourt moins de pixels écran que la
      grille n'a de pixels de mise en page. */
  k: number;
  /** Position de la grille à l'écran au départ : si la page défile pendant le
      geste, la grille bouge sous le curseur, et l'écart s'ajoute au déplacement. */
  hx: number;
  hy: number;
  /** Dernière position du curseur, pour suivre un défilement sans mouvement. */
  px: number;
  py: number;
  x: number;
  y: number;
  w: number;
  h: number;
  /** La disposition au départ du geste : l'échange dans la ligne (reorderRow)
      se calcule toujours depuis elle, pas depuis l'état déjà remanié. */
  base: GridItem[];
};

/**
 * LA PLACE DU COIN, MESURÉE (04/11/2026, Luc : « si le nom est trop long met
 * … »). `endRoom` réservait 56 px, assez pour deux flèches mais pas pour la
 * série + la légende + les flèches de la heatmap : le titre passait dessous.
 * Un bloc dont le coin est plus large passe ce ref à ses commandes ; leur
 * largeur va dans `--as-end-room` sur la carte, que l'en-tête réserve.
 */
export function useEndRoom() {
  const [el, setEl] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!el) return;
    let card = el.parentElement;
    while (card && !card.querySelector(":scope > header")) card = card.parentElement;
    if (!card) return;
    const box = card;
    /* `offsetWidth` (la mise en page) et pas `getBoundingClientRect` : la
       carte est mise à l'échelle pendant un redimensionnement, et la mesure
       tombait trop petite quand la légende revenait (04/11/2026, Luc). Les
       enfants comptent aussi : la légende s'ouvre en transition. */
    const put = () => box.style.setProperty("--as-end-room", `${el.offsetWidth + 10}px`);
    /* PAS de `put()` ici (26/11/2026, passe vitesse) : lire `offsetWidth` dans
       un effet de mise en page, au montage, forçait la mise en page de TOUTE la
       page encore sale (201 ms mesurées sur dev, mobile CPU ×4). Le premier
       rappel du ResizeObserver arrive après la mise en page et avant la
       première peinture : la lecture y est gratuite, et l'image est la même. */
    const ro = new ResizeObserver(put);
    ro.observe(el);
    for (const c of Array.from(el.children)) ro.observe(c);
    el.addEventListener("transitionend", put);
    return () => {
      el.removeEventListener("transitionend", put);
      ro.disconnect();
      box.style.removeProperty("--as-end-room");
    };
  }, [el]);
  return setEl;
}

export default function WidgetGrid({
  layout,
  onLayout,
  renderBlock,
  limits,
  options,
  onOption,
  onRename,
  editing,
  removable = true,
}: Props) {
  const { t } = useTranslation();
  const touch = useTouchUI();
  /** Un lacher de bloc produit aussi un clic : il ne doit pas ouvrir ses reglages. */
  const droppedAt = useRef(0);
  /* Le bloc du panneau, garde pendant qu'il redescend. */
  const lastSettings = useRef<string | null>(null);
  const boundsOf = useCallback(
    (id: string) => limits?.(id) ?? DEFAULT_BOUNDS,
    [limits],
  );
  const hostRef = useRef<HTMLDivElement | null>(null);
  const hostTop = useRef(0);
  const [width, setWidth] = useState(0);
  /* LE CONTENU DES BLOCS ARRIVE PAR VAGUES (26/11/2026, passe vitesse du
     profil). Mesuré sur dev (mobile, CPU ×4) : les douze blocs montaient dans
     UNE tâche de 1,4 s — leur rendu React plus leur toute première mise en
     page (781 ms), alors qu'un bloc déjà monté se remet en page en moins d'une
     milliseconde. Les blocs VISIBLES à l'arrivée (plus un demi-écran)
     montent ensemble, comme avant : la première image est la même. Leur carte
     (fond, flou, titre) est là dès le début, à sa taille, donc rien ne
     bouge. Les entrées animées des blocs se déclenchent à la visibilité :
     elles se jouent comme avant.
     LES AUTRES ATTENDENT QU'ON APPROCHE (20/12/2026, accord de Luc). Ils
     suivaient d'office, un par image : sur un téléphone, la page restait
     occupée à préparer des blocs que personne n'allait peut-être voir. Un
     demi-écran d'avance au repos, un écran et demi dès le premier défilement,
     toujours un par image. En réorganisation, tout monte : on voit la grille
     entière, et un bloc ajouté s'affiche aussitôt. */
  const wave = useRef<Set<string> | null>(null);
  const [waveDone, setWaveDone] = useState(false);
  const [, waveTick] = useState(0);
  const [scrolled, setScrolled] = useState(false);
  /* AU DOIGT, TOUT SE PREPARE DES QUE LA PAGE EST CALME (24/12/2026, Luc : des widgets
     vides ou lents quand on tire la barre) : un par image, apres le chargement. */
  const [calme, setCalme] = useState(false);
  useEffect(() => {
    if (!touch) return;
    let vivant = true;
    void apresChargement().then(() => vivant && setCalme(true));
    return () => {
      vivant = false;
    };
  }, [touch]);
  const dragRef = useRef<Drag | null>(null);
  /* Le rectangle de DÉPART, en unités de grille, plus le mode. Le rendu en a
     besoin — la taille qui suit le curseur se calcule à partir de lui — et un
     ref lu pendant le rendu ne déclencherait rien. */
  const [drag, setDrag] = useState<Drag | null>(null);
  const [offset, setOffset] = useState({ dx: 0, dy: 0 });
  /* Le bloc dont le panneau de réglages est ouvert. Un seul à la fois. */
  const [settings, setSettings] = useState<string | null>(null);
  /* Le bloc dont le CONTENU est en édition (le crayon) : il se modifie sur
     place, dans sa carte, au lieu d'ouvrir un panneau (25/10/2026, Luc). */
  const [contentEdit, setContentEdit] = useState<string | null>(null);
  useEffect(() => {
    if (!editing) setContentEdit(null);
  }, [editing]);
  const panelRef = useRef<HTMLDivElement | null>(null);

  /* La largeur du conteneur EST l'unité de la grille : sans elle rien ne peut
     être placé, et elle change avec la fenêtre comme avec un panneau latéral.

     LA MESURE SE PREND AVANT LA PEINTURE (`useLayoutEffect`), et c'est ce qui
     enlève le saut du chargement. En `useEffect`, le navigateur peignait
     d'abord la disposition calculée sur `width || 1` — tous les blocs empilés à
     un pixel de large — puis la vraie mesure arrivait et les 200 ms de
     transition les faisaient GLISSER en place. Avec le flou par-dessus, ce sont
     des rectangles troubles qui traversent l'écran. */
  useIsoLayoutEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    /* 0 = onglet caché (il reste monté, cf. useKeepAliveTabs) : on garde la
       dernière largeur, sinon les blocs repartaient d'un pixel en glissant. */
    const measure = () => {
      const w = el.clientWidth;
      if (w) setWidth(w);
    };
    measure();
    /* Où la grille commence À L'ÉCRAN, pour la première vague (cf. `wave`).
       Lu juste après `clientWidth` : la mise en page est déjà faite, c'est
       gratuit. */
    hostTop.current = el.getBoundingClientRect().top;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /* LA TRANSITION DE TAILLE ATTEND QUE LE PREMIER VRAI PLACEMENT SOIT PEINT
     (08/11/2026, Luc : « le fond grossit depuis la gauche »). Allumée dans le
     même rendu que la première largeur mesurée, elle animait le passage de la
     disposition d'un pixel (celle du serveur) à la vraie : chaque carte
     s'étirait depuis la gauche. Une image plus tard, il n'y a plus rien à
     animer. */
  const [placed, setPlaced] = useState(false);
  useEffect(() => {
    if (!width || placed) return;
    const r = requestAnimationFrame(() => setPlaced(true));
    return () => cancelAnimationFrame(r);
  }, [width, placed]);

  /* LA CARTE ARRIVE EN FONDU (08/11/2026, Luc : « le fond du widget apparaît
     d'un coup »). Chaque carte, la première fois qu'elle est placée pour de vrai
     (largeur connue), pendant le chargement seulement : un widget ajouté plus
     tard a sa propre entrée. En Web Animations : le Chrome de Luc est en
     `prefers-reduced-motion`, qui couperait une animation CSS. */
  const faded = useRef(new Set<string>());
  /* Pris au premier rendu client (pas dans un effet : l'effet de mise en page
     ci-dessous passe avant). */
  const gridMountedAt = useRef(typeof performance !== "undefined" ? performance.now() : 0);
  useIsoLayoutEffect(() => {
    const host = hostRef.current;
    if (!host || !width || performance.now() - gridMountedAt.current > 3000) return;
    for (const card of Array.from(host.querySelectorAll<HTMLElement>("[data-widget]"))) {
      const id = card.dataset.widget!;
      if (faded.current.has(id)) continue;
      faded.current.add(id);
      /* LE FOND SEUL, PAS LA CARTE (08/11/2026, Luc : « saccadé ») : la carte
         entière en `opacity` privait son calque de flou d'arrière-plan pendant
         tout le fondu, et le flou revenait d'un coup. Le fond (teinte et flou,
         `::before`, globals.css) fond en `opacity` sur le compositeur ; le
         liseré suit. Le contenu a sa propre entrée. */
      const timing = { duration: 260, easing: "ease-out", fill: "backwards" } as const;
      card.animate([{ opacity: 0 }, { opacity: 1 }], { ...timing, pseudoElement: "::before" });
      card.animate([{ outlineColor: "transparent" }, {}], timing);
    }
  });

  /* Le panneau se referme sur Échap, en sortant du mode réorganisation, et sur
     un appui AILLEURS. Ce dernier n'a personne à reconnaître : la roue et le
     panneau arrêtent tous deux la propagation du pointerdown — c'est leur
     `draggableCancel` — donc l'écouteur ne les voit jamais. */
  useEffect(() => {
    if (!settings || touch) return; // au doigt, un panneau : il se ferme lui-meme
    const away = () => setSettings(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSettings(null);
    };
    window.addEventListener("pointerdown", away);
    document.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", onKey);
    };
  }, [settings, touch]);
  useEffect(() => {
    if (!editing) setSettings(null);
    else WidgetSettings.preload().catch(() => {});
  }, [editing]);

  /**
   * SI LE PANNEAU SORT DE L'ÉCRAN, C'EST L'ÉCRAN QUI BOUGE.
   *
   * Il s'ouvre AU-DESSUS de sa carte et sa hauteur dépend du nombre de réglages :
   * sur un bloc de la première ligne, ou avec quatre réglages, il commence
   * au-dessus du bord haut de la fenêtre. Plutôt que de le faire basculer sous
   * la carte — essayé, refusé : il y cache le bloc qu'on règle — la page défile
   * juste assez pour le découvrir en entier.
   *
   * LA MARGE HAUTE N'EST PAS UNE MARGE DE CONFORT. Elle valait 16 px et le
   * panneau arrivait décapité : au-dessus de la fenêtre il y a la barre de
   * navigation du site, collante et opaque, qui recouvre les premières dizaines
   * de pixels. S'arrêter à 16 px du bord de la FENÊTRE, c'est s'arrêter sous la
   * barre. Le dégagement vaut sa hauteur, plus le repos.
   *
   * DEUX PIÈGES QUI FONT SOUS-DÉFILER, et qui viennent tous deux de la HAUTEUR
   * DU PANNEAU — laquelle change avec le nombre de réglages du bloc :
   *
   * 1. Un panneau qui tient à l'écran peut dépasser par le BAS, pas seulement
   *    par le haut : il est ancré sur le bord supérieur d'une carte, donc plus
   *    il est haut plus il monte, mais une carte du bas de page laisse le
   *    panneau descendre sous la fenêtre. Les deux sens sont donc traités, en
   *    préférant toujours le haut : mieux vaut perdre le dernier réglage que le
   *    titre du panneau.
   * 2. La mesure ne peut pas passer par `getBoundingClientRect` : le panneau
   *    entre en animation (`as-widget-pop`), et une rAF plus tard il est encore
   *    réduit de 6 % et décalé de 6 px. Un rectangle mesuré là est plus petit et
   *    plus bas que le vrai, donc le défilement calculé est trop court — c'est
   *    exactement le « pas assez » observé. La géométrie est donc lue en
   *    coordonnées de MISE EN PAGE (`offsetTop`/`offsetHeight`), que les
   *    transformations n'affectent pas, replacée dans la fenêtre par le
   *    conteneur de la grille, lui, jamais animé.
   */
  const NAV_CLEARANCE = 96;
  const BOTTOM_MARGIN = 16;
  useEffect(() => {
    if (!settings || touch) return;
    const id = requestAnimationFrame(() => {
      const el = panelRef.current;
      const host = hostRef.current;
      if (!el || !host) return;
      const top = host.getBoundingClientRect().top + el.offsetTop;
      const bottom = top + el.offsetHeight;
      const vh = window.innerHeight;

      let delta = 0;
      if (top < NAV_CLEARANCE) {
        delta = top - NAV_CLEARANCE;
      } else if (bottom > vh - BOTTOM_MARGIN) {
        // Descendre juste ce qu'il faut, sans jamais faire passer le haut du
        // panneau sous la barre de navigation : un panneau plus haut que la
        // place disponible est montré par le haut, pas par le milieu.
        delta = Math.min(bottom - (vh - BOTTOM_MARGIN), top - NAV_CLEARANCE);
      }
      /* En scène d'édition, c'est la scène qui défile, pas la fenêtre. */
      const scroller = host.closest<HTMLElement>(".as-stage.is-fixed");
      if (delta) (scroller ?? window).scrollBy({ top: delta, behavior: "smooth" });
    });
    return () => cancelAnimationFrame(id);
  }, [settings, touch]);

  /* La disposition en cours est lue dans un ref pendant un glissement : les
     handlers sont posés une fois sur window et ne doivent pas dépendre d'un
     état recréé à chaque mouvement. */
  /* LA DISPOSITION DU GESTE RESTE ICI (25/10/2026, Luc : « grosses optis »).
     Chaque case franchie remontait au profil (`onLayout`) : il se redessinait
     en entier, relançait la minuterie d'envoi — et chez l'invité écrivait le
     stockage. Pendant le geste, la grille garde sa propre disposition (`live`)
     et ne la rend au profil qu'au lâcher, une fois. */
  const [live, setLive] = useState<GridItem[] | null>(null);
  const shown = live ?? layout;
  const layoutRef = useRef(shown);
  layoutRef.current = shown;
  /* Le décalage de la carte tenue en DÉPLACEMENT, hors état React (cf. onMove). */
  const moveRef = useRef({ dx: 0, dy: 0 });
  /* Le dernier contenu rendu de chaque bloc, resservi pendant un geste. */
  const chromeCache = useRef(new Map<string, BlockChrome>());
  /* LA CARTE ENTIÈRE, resservie telle quelle tant que rien de ce qu'elle
     affiche n'a changé (25/10/2026, « grosses optis ») : React saute un
     élément IDENTIQUE à celui du rendu d'avant, sous-arbre compris. À chaque
     case franchie, seules les cartes qui changent de place sont refaites — plus
     les en-têtes, boutons et traductions des autres. */
  const cardCache = useRef(new Map<string, { chrome: BlockChrome; sig: string; el: React.ReactElement }>());
  useEffect(() => () => document.documentElement.classList.remove("as-dragging"), []);

  const endDrag = useCallback(() => {
    const d = dragRef.current;
    dragRef.current = null;
    /* Où la carte lâchée SE TROUVE à l'écran : c'est de là qu'elle glissera
       vers sa case (cf. l'effet FLIP plus bas). */
    if (d?.mode === "move") {
      const s = pixelRect({ i: d.id, x: d.x, y: d.y, w: d.w, h: d.h }, width || 1);
      released.current = {
        id: d.id,
        l: Math.round(s.left) + moveRef.current.dx,
        t: Math.round(s.top) + moveRef.current.dy,
      };
    }
    moveRef.current = { dx: 0, dy: 0 };
    document.documentElement.classList.remove("as-dragging");
    setDrag(null);
    setOffset({ dx: 0, dy: 0 });
    if (d) droppedAt.current = performance.now();
    if (d) onLayout(compact(layoutRef.current));
    setLive(null);
  }, [onLayout, width]);

  /* LES CARTES GLISSENT PAR `transform`, PLUS PAR `left`/`top` (25/10/2026,
     Luc : déplacer « laggy »). Animer `left`/`top` refaisait la mise en page
     de la grille et repeignait chaque carte et son flou à chaque image, pour
     toutes les cartes poussées à la fois. Ici la carte saute à sa nouvelle
     place, puis un `transform` la ramène visuellement d'où elle était et se
     relâche en 200 ms — le compositeur fait le reste (FLIP). D'où elle était :
     sa case d'avant PLUS le décalage de l'animation en cours, pour qu'une
     carte poussée deux fois de suite reparte d'où on la voit. */
  const targets = useRef(new Map<string, { l: number; t: number }>());
  const released = useRef<{ id: string; l: number; t: number } | null>(null);
  const flipWidth = useRef(0);
  useIsoLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const sameWidth = flipWidth.current === width;
    flipWidth.current = width;
    const heldId = dragRef.current?.mode === "move" ? dragRef.current.id : null;
    const rel = released.current;
    released.current = null;
    /* Toutes les lectures d'abord, puis toutes les écritures, puis UNE seule
       remise en page forcée : lire et écrire carte par carte en forçait une
       par carte. */
    const moves: Array<[HTMLElement, number, number]> = [];
    for (const el of Array.from(host.querySelectorAll<HTMLElement>(":scope > section[data-widget]"))) {
      const id = el.dataset.widget!;
      const tgt = { l: parseFloat(el.style.left) || 0, t: parseFloat(el.style.top) || 0 };
      const prev = targets.current.get(id);
      targets.current.set(id, tgt);
      if (id === heldId || !sameWidth || !width) continue;
      let from: { l: number; t: number } | null = null;
      if (rel && rel.id === id) from = rel;
      else if (prev && (prev.l !== tgt.l || prev.t !== tgt.t)) {
        const tf = getComputedStyle(el).transform;
        const m = tf && tf !== "none" ? new DOMMatrixReadOnly(tf) : null;
        from = { l: prev.l + (m?.m41 ?? 0), t: prev.t + (m?.m42 ?? 0) };
      }
      if (!from || (from.l === tgt.l && from.t === tgt.t)) continue;
      moves.push([el, from.l - tgt.l, from.t - tgt.t]);
    }
    if (!moves.length) return;
    for (const [el, dx, dy] of moves) {
      el.style.transition = "none";
      el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
    }
    void host.offsetWidth;
    for (const [el] of moves) {
      el.style.transition =
        "transform 200ms ease-in-out, width 200ms ease-in-out, height 200ms ease-in-out";
      el.style.transform = "";
    }
  });

  const onMove = useCallback(
    (e: { clientX: number; clientY: number }) => {
      const d = dragRef.current;
      if (!d) return;
      d.px = e.clientX;
      d.py = e.clientY;
      const cw = columnWidth(width || 1);
      /* LA CARTE RESTE SOUS LA SOURIS QUAND ON DÉFILE (07/11/2026, Luc) : le
         déplacement se compte par rapport à la grille, pas à l'écran. */
      const r = hostRef.current?.getBoundingClientRect();
      const dx = (e.clientX - d.sx - (r ? r.left - d.hx : 0)) / d.k;
      const dy = (e.clientY - d.sy - (r ? r.top - d.hy : 0)) / d.k;
      if (d.mode === "move") {
        const nx = Math.min(COLS - d.w, Math.max(0, d.x + Math.round(dx / (cw + GAP))));
        const ny = Math.max(0, d.y + Math.round(dy / (ROW + GAP)));
        /* LA CARTE SUIT LA MAIN SANS PASSER PAR REACT : son `transform` est
           écrit directement, et la grille n'est redessinée qu'au changement de
           case. Un `setOffset` par mouvement la redessinait en entier à chaque
           mouvement de souris (25/10/2026, Luc : « toujours laggy »). */
        moveRef.current = { dx, dy };
        const held = hostRef.current?.querySelector<HTMLElement>(`[data-widget="${CSS.escape(d.id)}"]`);
        if (held) held.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
        /* LA DISPOSITION NE CHANGE QU'AU CHANGEMENT DE CASE (25/10/2026, Luc :
           « laggy »). Elle était recalculée et renvoyée au profil à CHAQUE
           mouvement de souris, qui redessinait alors tout l'aperçu. Entre deux
           cases, seul `offset` bouge : la carte suit la main, rien d'autre. */
        /* DANS SA LIGNE, LE BLOC ÉCHANGE SA PLACE AVEC SON VOISIN, comme les
           cartes du Bingo (07/11/2026, Luc) : son centre posé sur un voisin
           suffit, et les blocs d'entre les deux se décalent. Hors de sa ligne,
           ou sur un trou, la pose case par case d'avant. */
        /* À l'horizontale dans sa rangée, ou à la verticale dans sa colonne
           (reorderLine, grid.ts : les blocs empilés à côté bougent ensemble).
           En diagonale, la pose d'avant. */
        const cxCol = d.x + d.w / 2 + dx / (cw + GAP);
        const cyRow = d.y + d.h / 2 + dy / (ROW + GAP);
        /* Revenu sur sa propre place : la disposition d'origine, telle quelle. */
        const home =
          cxCol >= d.x && cxCol < d.x + d.w && cyRow >= d.y && cyRow < d.y + d.h;
        const swapped = home
          ? d.base
          : ny === d.y
            ? reorderLine(d.base, d.id, cxCol, "x")
            : nx === d.x
              ? reorderLine(d.base, d.id, cyRow, "y")
              : null;
        const cur = layoutRef.current.find((o) => o.i === d.id);
        if (!swapped && cur && cur.x === nx && cur.y === ny) return;
        const moved = layoutRef.current.map((o) =>
          o.i === d.id ? { ...o, x: nx, y: ny } : o,
        );
        const next = swapped ?? compact(moved, d.id);
        if (
          swapped &&
          swapped.every((o) => {
            const c = layoutRef.current.find((p) => p.i === o.i);
            return c && c.x === o.x && c.y === o.y;
          })
        )
          return;
        layoutRef.current = next;
        setLive(next);
      } else {
        /* Le coin suit le curseur au pixel — c'est `offset` qui le fait, dans le
           rendu. Ici on ne s'occupe que de la case OÙ ÇA TOMBERA : elle est
           arrondie, elle repousse les voisins, et le fantôme la dessine. Sans
           ce partage des rôles le bloc avançait par bonds d'une colonne, avec
           200 ms de retard à chaque bond. */
        setOffset({ dx, dy });
        const b = boundsOf(d.id);
        const [nw, nh] = clampSize(
          Math.min(COLS - d.x, d.w + Math.round(dx / (cw + GAP))),
          d.h + Math.round(dy / (ROW + GAP)),
          b,
        );
        const cur = layoutRef.current.find((o) => o.i === d.id);
        if (!cur || (cur.w === nw && cur.h === nh)) return;
        const next = resizeItem(layoutRef.current, d.id, nw, nh, b);
        layoutRef.current = next;
        setLive(next);
      }
    },
    [boundsOf, width],
  );

  /* LE CONTENU D'UN BLOC QU'ON REDIMENSIONNE NE CLIGNOTE PLUS (25/10/2026,
     Luc). Enregistré à l'écran image par image : ce n'était pas le flou, c'était
     la LISTE DÉFILANTE du bloc (« En cours de visionnage ») qui manquait une
     image entière — Chrome peint une zone qui défile sur son propre calque, et
     ce calque, redimensionné à chaque mouvement, n'était pas toujours redessiné
     à temps. Le temps du geste, ces zones ne défilent donc plus (`hidden`, la
     position est gardée) : elles se peignent avec la carte. `scrollbar-gutter`
     garde la place de la barre, rien ne se décale. Seules celles qui défilent
     vraiment : les autres n'ont pas de calque à elles. */
  const resizingId = drag?.mode === "resize" ? drag.id : null;
  useIsoLayoutEffect(() => {
    if (!resizingId) return;
    const card = hostRef.current?.querySelector<HTMLElement>(
      `[data-widget="${CSS.escape(resizingId)}"]`,
    );
    if (!card) return;
    const frozen: HTMLElement[] = [];
    const freeze = (el: HTMLElement) => {
      const oy = getComputedStyle(el).overflowY;
      if ((oy === "auto" || oy === "scroll") && el.scrollHeight > el.clientHeight) {
        el.style.scrollbarGutter = "stable";
        el.style.overflowY = "hidden";
        frozen.push(el);
      }
    };
    for (const el of Array.from(card.querySelectorAll<HTMLElement>("*"))) freeze(el);
    /* ET LE CADRE QUI FAIT DÉFILER TOUT LE PROFIL (le studio, `.as-stage`) :
       second enregistrement, le contenu de TOUS les blocs manquait par carrés
       pendant une image, chaque fois que la grille se réorganisait — les tuiles
       pas encore redessinées d'une zone qui défile. La page elle-même
       (`scrollingElement`) n'est pas touchée. */
    for (let el = hostRef.current?.parentElement; el && el !== document.body; el = el.parentElement) {
      if (el !== document.scrollingElement) freeze(el);
    }
    return () => {
      for (const el of frozen) {
        el.style.overflowY = "";
        el.style.scrollbarGutter = "";
      }
    };
  }, [resizingId]);

  useEffect(() => {
    if (!drag) return;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", endDrag);
    window.addEventListener("pointercancel", endDrag);
    /* Un défilement (molette, ou le studio qui défile) sans bouger la souris :
       la carte doit suivre quand même. `capture` attrape aussi le défilement
       des cadres internes (`.as-stage`), dont l'événement ne remonte pas. */
    const onScroll = () => {
      const d = dragRef.current;
      if (d) onMove({ clientX: d.px, clientY: d.py });
    };
    window.addEventListener("scroll", onScroll, { capture: true, passive: true });
    /* ÉCHAP ANNULE LE GESTE, et une fenêtre qui perd le focus (Alt-Tab, une
       notification) le termine (17/11/2026) : sans `pointerup`, la carte
       restait accrochée au curseur au retour. Échap rend la disposition
       d'avant le geste ; la perte de focus pose la carte où elle est. */
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const d = dragRef.current;
      if (d) layoutRef.current = d.base;
      endDrag();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("blur", endDrag);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("blur", endDrag);
      window.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", endDrag);
      window.removeEventListener("pointercancel", endDrag);
    };
  }, [drag, onMove, endDrag]);

  /* AU DOIGT, ATTRAPER UN BLOC DEMANDE UN APPUI LONG.
     Toute la carte est la poignée ; à la souris c'est sans ambiguïté, mais au
     doigt les blocs couvrent tout l'aperçu, et un doigt posé dessus ne pouvait
     plus faire défiler le profil jusqu'aux blocs du bas. Un glisser direct
     défile donc (`touch-action: pan-y`), et un appui immobile de ~0,3 s attrape
     le bloc ; ensuite le défilement est bloqué tant qu'on le tient (écouteur
     `touchmove` non passif, posé dès l'édition pour être là au premier
     contact). La souris garde le glisser immédiat. */
  const touchArm = useRef<{ id: string; x: number; y: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  const disarm = () => {
    if (touchArm.current) clearTimeout(touchArm.current.timer);
    touchArm.current = null;
  };
  useEffect(() => {
    if (!editing) return;
    const host = hostRef.current;
    if (!host) return;
    const block = (e: TouchEvent) => {
      if (dragRef.current) e.preventDefault();
    };
    const onMoveArm = (e: PointerEvent) => {
      const a = touchArm.current;
      if (a && Math.hypot(e.clientX - a.x, e.clientY - a.y) > 8) disarm();
    };
    host.addEventListener("touchmove", block, { passive: false });
    window.addEventListener("pointermove", onMoveArm);
    window.addEventListener("pointerup", disarm);
    window.addEventListener("pointercancel", disarm);
    return () => {
      disarm();
      host.removeEventListener("touchmove", block);
      window.removeEventListener("pointermove", onMoveArm);
      window.removeEventListener("pointerup", disarm);
      window.removeEventListener("pointercancel", disarm);
    };
  }, [editing]);

  function startDrag(id: string, mode: Drag["mode"], e: React.PointerEvent) {
    if (!editing || e.button !== 0) return;
    const it = layoutRef.current.find((o) => o.i === id);
    if (!it) return;
    if (mode === "move" && e.pointerType === "touch") {
      // Pas de preventDefault ni de stopPropagation : si le doigt bouge avant
      // l'échéance, c'est un défilement, et il doit rester possible.
      disarm();
      const x = e.clientX;
      const y = e.clientY;
      touchArm.current = {
        id,
        x,
        y,
        timer: setTimeout(() => {
          touchArm.current = null;
          navigator.vibrate?.(10);
          beginDrag(id, mode, x, y);
        }, 300),
      };
      return;
    }
    e.preventDefault();
    /* Attraper une carte referme le panneau. L'écouteur `window` ci-dessus ne
       peut pas s'en charger : ce `stopPropagation`-ci coupe aussi l'événement
       natif, donc il ne remonte jamais jusqu'à lui. */
    e.stopPropagation();
    beginDrag(id, mode, e.clientX, e.clientY);
  }

  function beginDrag(id: string, mode: Drag["mode"], sx: number, sy: number) {
    const it = layoutRef.current.find((o) => o.i === id);
    if (!it) return;
    setSettings(null);
    const hr = hostRef.current?.getBoundingClientRect();
    const started: Drag = {
      id,
      mode,
      sx,
      sy,
      hx: hr?.left ?? 0,
      hy: hr?.top ?? 0,
      px: sx,
      py: sy,
      k: (() => {
        const host = hostRef.current;
        const k = host && host.offsetWidth ? host.getBoundingClientRect().width / host.offsetWidth : 1;
        return k > 0 ? k : 1;
      })(),
      x: it.x,
      y: it.y,
      w: it.w,
      h: it.h,
      base: layoutRef.current,
    };
    dragRef.current = started;
    moveRef.current = { dx: 0, dy: 0 };
    /* Le temps du geste, les animations en boucle du profil se figent
       (`html.as-dragging`, globals.css ; le mur d'animés, AnimeWall) : chacune
       repeint sous les cartes floutées, donc refait leur flou à chaque image. */
    document.documentElement.classList.add("as-dragging");
    /* La transition qu'un glissement FLIP a pu laisser sur la carte : tenue,
       elle doit suivre la main et le coin sans retard. */
    const el = hostRef.current?.querySelector<HTMLElement>(`[data-widget="${CSS.escape(id)}"]`);
    if (el) {
      el.style.transition = "";
      el.style.transform = "";
    }
    setOffset({ dx: 0, dy: 0 });
    setDrag(started);
  }

  const rows = rowCount(shown);
  /* TELEPHONE, EN LECTURE : UNE COLONNE. Quatre colonnes dans ~360 px, ce sont
     des blocs de 77 px — titres tronqués, contenus écrasés. Hors édition et
     sous 600 px, les blocs s'empilent dans l'ordre de lecture de la grille
     (ligne, puis colonne), chacun sur toute la largeur et à sa hauteur. La
     disposition enregistrée n'est pas touchée : en édition (le studio) on range
     la vraie grille, celle que voient les visiteurs sur PC. */
  const stacked = !editing && width > 0 && width < 600;
  const stackRects = new Map<string, { left: number; top: number; width: number; height: number }>();
  let stackH = 0;
  if (stacked) {
    for (const it of shown.slice().sort((a, b) => a.y - b.y || a.x - b.x)) {
      const grille = it.h * ROW + (it.h - 1) * GAP;
      /* « Reprendre » : l'image passe au-dessus du texte (styles/mobile.css),
         il lui faut la hauteur d'un 16:9 et de son texte. */
      /* Un bloc carre (le bingo) garde des cases carrees : sa hauteur suit sa
         largeur, plus son titre et sa ligne d'etat (BINGO_TETE). */
      const h = /^resume\b/.test(it.i)
        ? Math.max(grille, Math.round(((width - 40) * 9) / 16) + 200)
        : /^bingo\b/.test(it.i)
          ? Math.round(width - BINGO_BORDS + BINGO_TETE)
          : grille;
      stackRects.set(it.i, { left: 0, top: stackH, width, height: h });
      stackH += h + GAP;
    }
    stackH = Math.max(0, stackH - GAP);
  }
  const height = stacked
    ? stackH
    : Math.max(
        0,
        rows * (ROW + GAP) - GAP + (editing ? ROW * 0.5 : 0),
      );
  const dragged = drag ? shown.find((o) => o.i === drag.id) : null;

  /* Ce que le bloc tenu sous le curseur mesure À L'INSTANT, avant arrondi.
     Déplacer : sa case ne bouge pas tant qu'on n'a pas franchi la moitié d'une
     colonne, mais le bloc, lui, suit la main. Redimensionner : pareil pour le
     coin. Les deux se calculent depuis le rectangle de DÉPART — celui de la
     disposition a déjà sauté à la case suivante, s'en servir ferait rebondir le
     bloc à chaque franchissement. */
  function livePixels(it: GridItem) {
    const s = stackRects.get(it.i);
    if (s) return s;
    const rect = pixelRect(it, width || 1);
    if (!drag || drag.id !== it.i) return rect;
    const start = pixelRect(
      { i: it.i, x: drag.x, y: drag.y, w: drag.w, h: drag.h },
      width || 1,
    );
    if (drag.mode === "move") {
      return { ...start, left: start.left + moveRef.current.dx, top: start.top + moveRef.current.dy };
    }
    /* Le coin ne tire pas plus loin que ce que le bloc accepte : la carte
       s'arrête net à sa borne au lieu de suivre la main puis de revenir en
       arrière au relâchement. */
    const cw = columnWidth(width || 1);
    const b = boundsOf(it.i);
    const px = (n: number) => n * cw + (n - 1) * GAP;
    const py = (n: number) => n * ROW + (n - 1) * GAP;
    /* Bloc carré : la carte suit la DIAGONALE — le côté, en unités de grille,
       est la moyenne des deux axes tirés, bornée. */
    if (b.square) {
      const uw = (start.width + offset.dx + GAP) / (cw + GAP);
      const uh = (start.height + offset.dy + GAP) / (ROW + GAP);
      const lo = Math.max(b.minW, b.minH);
      const hi = Math.min(b.maxW, b.maxH, COLS - drag.x);
      const u = Math.min(hi, Math.max(lo, (uw + uh) / 2));
      return { ...start, width: u * (cw + GAP) - GAP, height: u * (ROW + GAP) - GAP };
    }
    return {
      ...start,
      width: Math.min(
        (width || 1) - start.left,
        px(Math.min(b.maxW, COLS - drag.x)),
        Math.max(px(b.minW), start.width + offset.dx),
      ),
      height: Math.min(py(b.maxH), Math.max(py(b.minH), start.height + offset.dy)),
    };
  }

  /* La première vague, au premier rendu qui connaît la largeur (celui qui
     précède la première peinture, cf. la mesure en `useLayoutEffect`). */
  if (width && shown.length && !waveDone && !wave.current) {
    const limit = (typeof window !== "undefined" ? window.innerHeight * 1.5 : Infinity) - hostTop.current;
    wave.current = new Set(shown.filter((it) => livePixels(it).top < limit).map((it) => it.i));
  }
  const revealed = (id: string) => waveDone || !!wave.current?.has(id);
  /* La suite : un bloc par image, dans l'ordre de lecture (cf. `wave`). */
  const gridIds = shown.map((it) => it.i).join(",");
  const waiting = !!width && !waveDone && shown.some((it) => !revealed(it.i));
  useEffect(() => {
    if (!waiting || scrolled) return;
    /* En capture : le défilement peut être celui d'un conteneur, pas de la page. */
    const on = (e: Event) => {
      if (e.target === document || (e.target as Node).contains?.(hostRef.current)) setScrolled(true);
    };
    window.addEventListener("scroll", on, { passive: true, capture: true });
    return () => window.removeEventListener("scroll", on, { capture: true });
  }, [waiting, scrolled]);
  useEffect(() => {
    const host = hostRef.current;
    if (!host || !wave.current) return;
    if (!waiting) {
      if (editing) setWaveDone(true);
      return;
    }
    const queue: string[] = [];
    let r = 0;
    let t = 0;
    /* Après une peinture (rAF puis tâche) : chaque bloc a sa propre tâche. */
    const pump = () => {
      r = requestAnimationFrame(() => {
        t = window.setTimeout(() => {
          r = 0;
          const id = queue.shift();
          if (id) {
            wave.current?.add(id);
            // Interruptible : le doigt passe avant un bloc qui se monte.
            startTransition(() => waveTick((n) => n + 1));
          }
          if (queue.length) pump();
        }, 0);
      });
    };
    const io = new IntersectionObserver(
      (es) => {
        const near = es
          .filter((e) => editing || e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top || a.boundingClientRect.left - b.boundingClientRect.left);
        for (const e of near) {
          io.unobserve(e.target);
          queue.push((e.target as HTMLElement).dataset.widget!);
        }
        if (!r && queue.length) pump();
      },
      { rootMargin: calme ? "100000px 0px" : scrolled ? "150% 0px" : "50% 0px" },
    );
    for (const card of Array.from(host.querySelectorAll<HTMLElement>("[data-widget]")))
      if (!wave.current.has(card.dataset.widget!)) io.observe(card);
    return () => {
      io.disconnect();
      cancelAnimationFrame(r);
      clearTimeout(t);
    };
  }, [waiting, scrolled, calme, editing, gridIds]);

  /* LES REGLAGES AU DOIGT : tout ce que portent les coins de la carte, en un
     panneau. Nom, taille, contenu, reglages, retrait. */
  function touchPanel() {
    if (settings) lastSettings.current = settings;
    const id = settings ?? lastSettings.current;
    const it = id ? layoutRef.current.find((o) => o.i === id) : null;
    const chrome = it ? renderBlock(it.i) : null;
    const close = () => setSettings(null);
    if (!it || !chrome) return <Sheet open={false} onClose={close}>{null}</Sheet>;
    const b = boundsOf(it.i);
    const step = (dw: number, dh: number) => onLayout(resizeItem(layoutRef.current, it.i, it.w + dw, it.h + dh, b));
    const can = (dw: number, dh: number) => {
      const [w, h] = clampSize(it.w + dw, it.h + dh, b);
      return w !== it.w || h !== it.h;
    };
    const stepper = (label: string, value: number, dw: number, dh: number) => (
      <div className="flex flex-1 items-center justify-between gap-2 rounded-xl bg-white/[0.05] p-1.5 pl-3">
        <span className="font-karla text-[13px] text-white/60">{label}</span>
        <span className="flex items-center">
          <button type="button" className="grid h-11 w-10 place-items-center text-xl disabled:opacity-25" aria-label={`${label} −`} disabled={!can(-dw, -dh)} onClick={() => step(-dw, -dh)}>−</button>
          <span className="min-w-[1.25rem] text-center font-outfit font-bold tabular-nums">{value}</span>
          <button type="button" className="grid h-11 w-10 place-items-center text-xl disabled:opacity-25" aria-label={`${label} +`} disabled={!can(dw, dh)} onClick={() => step(dw, dh)}>+</button>
        </span>
      </div>
    );
    return (
      <Sheet open={editing && !!settings} onClose={close} title={chrome.title} contentClassName="px-3 pb-4">
        <div className="flex flex-col gap-2 px-2 pb-2">
          {onRename ? (
            <input
              value={chrome.name ?? ""}
              onChange={(e) => onRename(it.i, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
              placeholder={chrome.defaultName ?? ""}
              maxLength={48}
              enterKeyHint="done"
              aria-label={t("profile.widgets.rename")}
              className="h-12 w-full rounded-xl bg-white/[0.06] px-3 text-white outline-none placeholder:text-white/35 focus:ring-1 focus:ring-action"
            />
          ) : null}
          <div className="flex gap-2">
            {b.square ? (
              stepper(t("profile.widgets.size"), it.w, 1, 1)
            ) : (
              <>
                {stepper(t("profile.widgets.width"), it.w, 1, 0)}
                {stepper(t("profile.widgets.height"), it.h, 0, 1)}
              </>
            )}
          </div>
          {chrome.editor ? (
            <button
              type="button"
              className="as-sheet-btn"
              onClick={() => {
                close();
                setContentEdit(it.i);
              }}
            >
              {chrome.editor.label}
            </button>
          ) : null}
        </div>
        <WidgetSettings bare options={options?.(it.i) ?? []} onOption={(key, value) => onOption?.(it.i, key, value)} onClose={close} />
        {removable ? (
          <div className="px-2 pt-2">
            <button
              type="button"
              className="as-sheet-btn w-full !text-[#ff8fa3]"
              onClick={() => {
                close();
                onLayout(compact(layoutRef.current.filter((o) => o.i !== it.i)));
              }}
            >
              {t("profile.widgets.remove")}
            </button>
          </div>
        ) : null}
      </Sheet>
    );
  }

  return (
    <div ref={hostRef} className={`relative w-full ${drag ? "as-grid-dragging" : ""}`} style={{ height }}>
      {/* Où le bloc tombera s'il est lâché maintenant — pour un déplacement
          comme pour un redimensionnement. C'est le seul repère qui dit la
          vérité pendant que le bloc lui-même flotte sous le curseur, et il
          glisse d'une case à l'autre au lieu d'y apparaître. */}
      {/* POUSSÉ DE 2 PX VERS LE HAUT ET LA GAUCHE (25/10/2026, Luc) : le
          repère et la carte tenue partagent le même coin haut-gauche, donc ses
          pointillés de ces deux côtés passaient sous le bord de la carte et
          ne se voyaient presque plus, quand ceux du bas et de droite, qui
          suivent la souris, dépassaient. */}
      {dragged
        ? (() => {
            const r = pixelRect(dragged, width || 1);
            return (
              <div
                /* AU COMPOSITEUR (25/10/2026) : il glissait en animant
                   `left/top`, donc mise en page et repeint à chaque image, juste
                   SOUS la carte floutée. Posé en (0, 0), il se déplace par
                   `transform` ; seule sa taille (redimensionnement) anime encore
                   la mise en page. */
                className="pointer-events-none absolute left-0 top-0 z-0 rounded-[22px] border-2 border-dashed border-action/50 bg-action/10 transition-[transform,width,height] duration-100 ease-out"
                /* …et de 2 px vers le bas et la droite, même demande. */
                style={{
                  transform: `translate3d(${r.left - 2}px, ${r.top - 2}px, 0)`,
                  width: r.width + 4,
                  height: r.height + 4,
                }}
              />
            );
          })()
        : null}

      {shown.map((it) => {
        /* PENDANT UN GESTE, LE CONTENU DES BLOCS EST CELUI DE L'IMAGE D'AVANT
           (25/10/2026, Luc : déplacer « pas smooth »). Chaque mouvement
           redessine la grille, et `renderBlock` recréait le contenu de TOUS les
           blocs — radar, frise, vignettes —, que React refaisait en entier.
           Rendre le MÊME objet le lui fait sauter. Seul le bloc qu'on
           redimensionne est refait : sa taille change, son contenu s'y adapte. */
        const reuse = drag && !(drag.mode === "resize" && drag.id === it.i);
        const chrome = (reuse && chromeCache.current.get(it.i)) || renderBlock(it.i);
        if (chrome) chromeCache.current.set(it.i, chrome);
        if (!chrome) return null;
        const rect = livePixels(it);
        const active = drag?.id === it.i;
        const sig = [
          Math.round(rect.left), Math.round(rect.top), Math.round(rect.width), Math.round(rect.height),
          active ? drag?.mode : "", editing, contentEdit === it.i, settings === it.i, !!width, placed,
          revealed(it.i),
        ].join("|");
        const hit = cardCache.current.get(it.i);
        /* La carte tenue est toujours refaite : sa position vient de `moveRef`. */
        if (!active && hit && hit.chrome === chrome && hit.sig === sig) return hit.el;
        const el = (
          <section
            key={it.i}
            data-widget={it.i}
            /* LA CARTE ENTIÈRE EST LA POIGNÉE, comme react-grid-layout sans
               `draggableHandle` : on attrape un bloc là où on le voit, pas là
               où une barre invisible le permet. Ce qui doit y échapper le fait
               en arrêtant la propagation du pointerdown — le coin de
               redimensionnement (dans startDrag) et le moins — ce qui est
               exactement le rôle du `draggableCancel` de la bibliothèque. */
            onPointerDown={(e) => startDrag(it.i, "move", e)}
            /* Au doigt : un appui bref ouvre les reglages du bloc (les icones de
               28 px ne tiennent pas dans une case de telephone), un appui long
               l'attrape. */
            onClick={
              touch && editing && contentEdit !== it.i
                ? () => {
                    if (performance.now() - droppedAt.current > 400) setSettings(it.i);
                  }
                : undefined
            }
            /* `as-widget` fait de la carte un CONTENEUR DE REQUETE (styles/
               globals.css) : le contenu d'un bloc peut alors grandir avec la
               taille qu'on lui a donnee, sans que ni la grille ni le bloc n'aient
               à se dire quoi que ce soit. */
            /* LE LISERÉ EST UN `outline` RENTRÉ D'UN PIXEL, pas un `ring`
               (24/10/2026, Luc : bords bleus nets en bas et à droite, pas à
               gauche ni en haut). Un ring est une ombre peinte HORS de la
               boîte : contre le bord de la grille il se faisait rogner à
               gauche et en haut. Un ring rentré (`inset`) n'aurait pas suffi :
               peint avec le fond de la carte, il passe SOUS le calque de flou
               (`::before`) qui le floute. L'outline se peint par-dessus tout,
               et il suit l'arrondi. */
            className={`as-widget absolute flex flex-col overflow-hidden rounded-[20px] px-5 py-4 outline outline-1 outline-offset-[-1px] ${
              /* En édition, la carte garde SA transparence (`as-stat-card`, la
                 même qu'en lecture) : on range le profil tel qu'il sera vu. Elle
                 ne fonce qu'au survol ou tenue, pour dire « c'est celle-ci
                 qu'on attrape ». Le liseré bleu dit le mode. */
              editing
                ? /* Le bleu du mode édition : celui que le ring donnait par
                     défaut (Tailwind, blue-500 à 50 %), gardé à la demande de
                     Luc (24/10/2026) — `ring-action/40` ne produisait rien. */
                  `as-stat-card as-widget-edit outline-blue-500/50 ${
                    active ? "is-held" : ""
                  } ${active && drag?.mode !== "move" ? "is-resizing" : ""} ${active && drag?.mode === "move" ? "cursor-grabbing" : "cursor-grab"}`
                : "as-stat-card outline-white/10"
            } ${
              /* AUCUNE transition sur le bloc tenu : il est déjà à la position
                 du curseur, l'animer ferait traîner la main. Les autres, qui se
                 réorganisent autour de lui, ont les 200 ms — c'est exactement le
                 partage que fait react-grid-layout entre `.react-grid-item` et
                 `.react-grid-item.react-draggable-dragging`. */
              active
                ? "z-30 shadow-[0_26px_60px_rgba(0,0,0,0.65)]"
                : /* Et AUCUNE transition tant que la largeur n'est pas connue :
                     sinon le premier vrai placement s'anime depuis la
                     disposition d'un pixel, ce qui est le glissement qu'on
                     cherche justement a supprimer. */
                  /* PENDANT UN GESTE, LES AUTRES BLOCS NE SE SURVOLENT PAS
                     (25/10/2026, Luc : « le widget de personnages s'assombrit
                     plusieurs fois ») : c'est la classe `as-grid-dragging` du
                     conteneur qui le dit (globals.css), une seule pour toutes
                     les cartes — une classe par carte les refaisait toutes. */
                  `z-10 ${placed ? "transition-[width,height] duration-200 ease-in-out" : ""}`
            }`}
            style={{
              /* LA CARTE TENUE SE DÉPLACE PAR `transform` (25/10/2026, Luc :
                 « laggy »). En `left`/`top`, chaque mouvement refaisait la mise
                 en page de la grille et repeignait la carte et son flou ; en
                 `transform` elle garde sa place de départ et c'est le
                 compositeur qui la promène. */
              ...(active && drag?.mode === "move"
                ? (() => {
                    const start = pixelRect({ i: it.i, x: drag.x, y: drag.y, w: drag.w, h: drag.h }, width || 1);
                    return {
                      left: Math.round(start.left),
                      top: Math.round(start.top),
                      transform: `translate3d(${moveRef.current.dx}px, ${moveRef.current.dy}px, 0)`,
                      willChange: "transform",
                    };
                  })()
                : { left: Math.round(rect.left), top: Math.round(rect.top) }),
              width: Math.round(rect.width),
              height: Math.round(rect.height),
              /* Le HTML du serveur porte forcement la disposition d'un pixel —
                 il n'a pas de fenetre a mesurer. On le laisse occuper sa place
                 (la hauteur du conteneur, elle, ne depend pas de la largeur)
                 mais on ne le montre pas : la premiere image visible est deja
                 la bonne. */
              visibility: width ? undefined : "hidden",
              /* Au doigt : un glisser vertical défile l'aperçu, un appui long
                 attrape le bloc (cf. `touchArm`). Sans effet à la souris. */
              touchAction: editing ? "pan-y" : undefined,
              /* La taille FIXE du calque de flou pendant un redimensionnement
                 (cf. `.is-resizing` dans globals.css) : jusqu'au bord droit de
                 la grille, et un écran de plus que la hauteur. */
              ...(active && drag?.mode === "resize"
                ? ({
                    "--as-frost-w": `${Math.max(1, (width || 1) - Math.round(rect.left) - 2)}px`,
                    "--as-frost-h": `${
                      Math.round(
                        pixelRect({ i: it.i, x: drag.x, y: drag.y, w: drag.w, h: drag.h }, width || 1)
                          .height,
                      ) + window.innerHeight
                    }px`,
                    /* La taille de la carte, pour découper ce calque à SON arrondi. */
                    "--as-card-w": `${Math.round(rect.width)}px`,
                    "--as-card-h": `${Math.round(rect.height)}px`,
                  } as React.CSSProperties)
                : null),
            }}
          >
            <header
              /* `pr-14` dès que ce coin est occupé : en édition par la roue et
                 le moins (deux fois 28 px), hors édition par les commandes que
                 le bloc y pose lui-même (`endRoom`). Dans les deux cas elles
                 sont en position absolue, donc invisibles au calcul de largeur
                 du titre — sans la réservation, il passe dessous au lieu de
                 s'arrêter avant. */
              /* `relative z-[1]` : le titre passe AU-DESSUS de la lumière
                 d'ambiance du contenu (« Reprendre la lecture », 24/10/2026,
                 Luc), qui est positionnée et peinte après lui. Sous les
                 pastilles du coin (flamme, moyenne : z-10). */
              className="relative z-[1] mb-3 flex shrink-0 items-center justify-between gap-2"
              /* En `style` et pas en classe Tailwind : `max(…, var(--as-end-room))`
                 n'arrivait pas intact dans la feuille générée (04/11/2026). */
              style={{
                paddingRight:
                  editing && chrome.editor
                    ? "max(5.25rem, var(--as-end-room, 0px))"
                    : editing || chrome.endRoom
                      ? "max(3.5rem, var(--as-end-room, 0px))"
                      : undefined,
              }}
            >
              {/* PAS DE PASTILLE DE COULEUR. Chaque bloc en portait une, et
                  réunies sur une grille elles faisaient une constellation de
                  points qui ne distinguait rien : le nom du bloc est écrit juste
                  à côté. La couleur reste où elle sert, sur les icônes de la
                  bibliothèque, où l'on choisit un bloc avant de savoir son nom. */}
              {/* `flex-1` + `min-w-0` ici ET sur le texte : sans eux le titre ne
                  rétrécit jamais sous sa propre longueur, et le « … » ne se
                  déclenche pas — il passait sous le coin (04/11/2026, Luc). */}
              <h2 className="as-widget-head flex min-w-0 flex-1 items-center gap-2 font-outfit text-lg font-bold text-white">
                {/* En réorganisation, le titre devient un champ — et le tireté
                    est ce qui le dit : c'est la convention du site pour « ceci
                    s'écrit », et elle évite un crayon de plus dans un en-tête
                    qui porte déjà la roue et le moins. Le champ garde la police
                    et la taille du titre, donc le nom ne saute pas en entrant
                    ni en sortant du mode.

                    `stopPropagation` sur le pointeur : sans lui, cliquer dans
                    le champ démarre le glissement de la carte qui le porte, et
                    on ne peut jamais poser le curseur. Même raison que pour le
                    moins et le coin. */}
                {editing && onRename && !touch ? (
                  <input
                    value={chrome.name ?? ""}
                    onChange={(e) => onRename(it.i, e.target.value)}
                    onPointerDown={(e) => e.stopPropagation()}
                    onKeyDown={(e) => {
                      /* Entrée et Échap rendent la main au clavier : la carte
                         écoute les flèches pour se déplacer, et taper un nom ne
                         doit pas la faire bouger. */
                      if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
                      e.stopPropagation();
                    }}
                    placeholder={chrome.defaultName ?? ""}
                    maxLength={48}
                    aria-label={t("profile.widgets.rename")}
                    title={t("profile.widgets.rename")}
                    /* Le cadre épouse le TEXTE et ne traverse plus la carte :
                       une boîte vide de 300 px sous un mot de six lettres se
                       lisait comme une zone de saisie de formulaire, pas comme
                       un titre qu'on peut reprendre. `field-sizing` fait ça
                       exactement, `size` le fait approximativement partout
                       ailleurs — d'où les deux, l'un couvrant l'autre. */
                    size={Math.max(6, (chrome.name || chrome.defaultName || "").length)}
                    className="[field-sizing:content] w-auto min-w-0 max-w-full rounded-md border border-dashed border-white/25 bg-transparent px-2 py-0.5 font-outfit text-lg font-bold text-white outline-none transition-colors placeholder:text-white/35 hover:border-white/45 focus:border-action focus:bg-white/[0.06]"
                  />
                ) : (
                  <span className="min-w-0 truncate">{chrome.title}</span>
                )}
                {chrome.meta ? (
                  <span className="shrink-0 font-karla text-[11px] font-medium text-white/35">
                    {chrome.meta}
                  </span>
                ) : null}
              </h2>

            </header>

            {/* Le contenu devient inerte en édition. Les blocs sont pleins de
                liens et de boutons — une jaquette, un titre, « relancer » — et
                maintenant que la carte entière se glisse, chaque glissement
                partirait de l'un d'eux et finirait en navigation. Réorganiser,
                c'est ranger, pas parcourir : le contenu reste visible, il ne
                répond plus. Le moins et le coin sont ailleurs dans la carte, ils
                gardent le leur. */}
            {/* SAUF le bloc dont le contenu est en édition (le crayon) : il
                reprend la main, et un appui dedans n'attrape plus la carte. */}
            {contentEdit === it.i && chrome.editor ? (
              /* En colonne flexible : une liste à faire défiler dedans (le
                 choix d'un épinglé) prend la hauteur qui reste au lieu de
                 s'allonger sous le bord de la carte (03/11/2026). */
              <div className="flex min-h-0 flex-1 flex-col" onPointerDown={(e) => e.stopPropagation()}>
                {chrome.editor.node}
              </div>
            ) : (
              <div
                className={`min-h-0 flex-1 ${editing ? "select-none [&_*]:pointer-events-none" : ""}`}
              >
                {revealed(it.i) ? chrome.body : null}
              </div>
            )}

            {/* Retirer le bloc. Repris des cartes du graphe des relations
                (gStyles.nodeClose) : un MOINS, sans cadre ni fond, glissé dans
                le coin — « enlève celui-ci ». Une croix cerclée poserait une
                seconde pastille sur une carte qui en a déjà une, celle de la
                couleur du bloc, et se lirait comme un élément du bloc plutôt
                que comme une commande. */}
            {editing && removable && !touch ? (
              <button
                type="button"
                /* Le `draggableCancel` du moins : sans lui, appuyer dessus
                   démarre un glissement de la carte qui le porte. */
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => onLayout(compact(layoutRef.current.filter((o) => o.i !== it.i)))}
                aria-label={t("profile.widgets.remove")}
                title={t("profile.widgets.remove")}
                /* Le miroir exact du coin de redimensionnement : même boîte de
                   28 px, même retrait de 7 px, même gris. Les deux commandes de
                   la carte se répondent en diagonale au lieu de flotter chacune
                   à sa propre distance du bord. */
                /* Plus grand et plus épais (09/12/2026, Luc : « très petit par
                   rapport aux autres boutons »), puis 1,4 px plus étroit (trait
                   de 9,3 px) et SORTI DU COIN : centré à 20 px du bord droit (le
                   rayon de la carte) et à 14 px du haut, la hauteur du centre de
                   la roue. Collé à 6 px du coin, il ne s'alignait sur rien. */
                className="absolute right-[8px] top-0 z-[2] flex h-7 w-6 items-center justify-center text-white/60 transition-colors hover:text-white"
              >
                <svg viewBox="0 -960 960 960" fill="currentColor" className="h-4 w-4">
                  <path d="M200-420v-120h560v120H200Z" />
                </svg>
              </button>
            ) : null}

            {/* Les réglages du bloc. Même boîte de 28 px que le moins, posée
                juste à sa gauche (`right-7`) : les deux commandes du coin se
                lisent comme une paire, pas comme deux trouvailles. */}
            {editing && !touch ? (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => setSettings((v) => (v === it.i ? null : it.i))}
                aria-label={t("profile.widgets.settings")}
                aria-expanded={settings === it.i}
                title={t("profile.widgets.settings")}
                className={`absolute ${removable ? "right-7" : "right-0"} top-0 z-[2] flex h-7 w-7 items-start justify-end p-[7px] transition-colors ${
                  settings === it.i ? "text-white" : "text-white/60 hover:text-white"
                }`}
              >
                <svg viewBox="0 -960 960 960" fill="currentColor" className="h-3.5 w-3.5">
                  <path d="m370-80-16-128q-13-5-24.5-12T307-235l-119 50L78-375l103-78q-1-7-1-13.5v-27q0-6.5 1-13.5L78-585l110-190 119 50q11-8 23-15t24-12l16-128h220l16 128q13 5 24.5 12t22.5 15l119-50 110 190-103 78q1 7 1 13.5v27q0 6.5-2 13.5l103 78-110 190-118-50q-11 8-23 15t-24 12L590-80H370Zm112-260q58 0 99-41t41-99q0-58-41-99t-99-41q-59 0-99.5 41T342-480q0 58 40.5 99t99.5 41Z" />
                </svg>
              </button>
            ) : null}

            {/* Le crayon, à gauche de la roue (`right-14`), même boîte de 28 px :
                il édite le CONTENU du bloc, la roue en règle l'affichage. */}
            {editing && chrome.editor && (!touch || contentEdit === it.i) ? (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => {
                  setSettings(null);
                  setContentEdit((v) => (v === it.i ? null : it.i));
                }}
                aria-label={chrome.editor.label}
                aria-pressed={contentEdit === it.i}
                title={chrome.editor.label}
                className={`absolute ${touch ? "right-0" : "right-14"} top-0 z-[2] flex h-7 w-7 items-start justify-end p-[7px] transition-colors ${
                  contentEdit === it.i ? "text-action" : "text-white/60 hover:text-white"
                }`}
              >
                {/* Le crayon plein de Material (« edit »), même famille que la
                    roue posée juste à droite. */}
                <svg viewBox="0 0 24 24" fill="currentColor" className="h-3.5 w-3.5">
                  <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" />
                </svg>
              </button>
            ) : null}

            {editing ? (
              <div
                onPointerDown={(e) => startDrag(it.i, "resize", e)}
                title={t("profile.widgets.resize")}
                className="as-widget-corner absolute bottom-0 right-0 flex h-7 w-7 cursor-nwse-resize items-end justify-end p-[7px]"
                style={{ touchAction: "none" }}
              >
                <svg viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.3" className="h-3 w-3 text-white/60">
                  <path d="M9.2 1v8.2H1" />
                  <path d="M9.2 5.4H5.4v3.8" />
                </svg>
              </div>
            ) : null}
          </section>
        );
        cardCache.current.set(it.i, { chrome, sig, el });
        return el;
      })}

      {/* LE PANNEAU DE RÉGLAGES, AU-DESSUS DE SA CARTE.
          Frère des cartes et non enfant de l'une d'elles : une carte coupe ce
          qui dépasse, celle-ci le tronquerait. Il retrouve sa carte par
          `livePixels`, la même mesure que les cartes utilisent — donc il la
          suit jusque pendant un déplacement, au lieu de rester en arrière.

          POSÉ AU-DESSUS, PAS DESSUS, ET SANS EXCEPTION. Il s'ouvrait sur la
          carte, sous la roue : il cachait précisément le bloc qu'on est en train
          de régler, ce qui est absurde quand le réglage change son apparence —
          on bascule la lumière d'ambiance sans voir la vignette qu'elle éclaire.
          Il est donc calé sur le BORD SUPÉRIEUR de la carte, par `bottom` : sa
          hauteur dépend du nombre d'interrupteurs et n'est pas mesurable au
          rendu, alors qu'ancré par le bas elle n'a pas besoin de l'être.

          Un repli sous la carte pour la première ligne a été essayé et retiré :
          la première ligne est justement celle qu'on règle le plus souvent, et
          le repli y ramenait exactement le défaut qu'on venait de corriger. La
          place existe — la grille a la barre d'outils et le bandeau du mode
          réorganisation au-dessus d'elle, que le panneau recouvre le temps qu'il
          est ouvert. Rien ici ne coupe : le conteneur ne masque pas ce qui
          déborde.

          Sa largeur suit la carte, entre 240 et 320 px — un bloc de quatre
          colonnes n'a pas besoin d'un panneau de 1 000 px de large. (180-260
          jusqu'au 25/10/2026, élargi avec ses textes : illisible, dit Luc.) */}
      {touch ? touchPanel() : null}
      {(() => {
        const it = editing && settings && !touch ? shown.find((o) => o.i === settings) : null;
        if (!it) return null;
        const rect = livePixels(it);
        const w = Math.max(240, Math.min(320, rect.width - 16));
        return (
          <div
            ref={panelRef}
            onPointerDown={(e) => e.stopPropagation()}
            className="as-widget-pop absolute z-40 origin-bottom-right"
            style={{
              /* Bord droit du panneau = bord droit de la carte (02/11/2026,
                 Luc) ; il rentrait de 8 px. */
              left: Math.round(rect.left + rect.width - w),
              // Depuis le bas du conteneur, seul repère qui ne demande pas de
              // connaître la hauteur du panneau.
              bottom: Math.round(height - rect.top + 8),
              width: w,
            }}
          >
            <WidgetSettings
              options={options?.(it.i) ?? []}
              onOption={(key, value) => onOption?.(it.i, key, value)}
              onClose={() => setSettings(null)}
            />
          </div>
        );
      })()}
    </div>
  );
}
