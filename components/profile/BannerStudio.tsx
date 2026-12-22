import { WIDGETS_SAVE_EVENT } from "@/lib/profile/widgetBridge";
import Image from "next/image";
import { audioFirst } from "@/lib/animethemes/audioUrl";
import { useScrollMemory } from "@/lib/profile/scrollMemory";
import {
  startTransition,
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  memo,
  type ReactNode,
} from "react";

/* Le recalage du défilement doit passer avant que l'écran ne se peigne ; côté
   serveur, `useLayoutEffect` ne fait qu'avertir. */
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** cubic-bezier(.22,1,.36,1), la courbe des glissements de la barre, en JS :
    le passage du lecteur entre la barre et le menu se calcule image par
    image (voir `barMusic`). */
function dockEase(x: number): number {
  const [x1, y1, x2, y2] = [0.22, 1, 0.36, 1];
  const bx = (t: number) => 3 * x1 * t * (1 - t) ** 2 + 3 * x2 * t * t * (1 - t) + t ** 3;
  const by = (t: number) => 3 * y1 * t * (1 - t) ** 2 + 3 * y2 * t * t * (1 - t) + t ** 3;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 30; i++) {
    const m = (lo + hi) / 2;
    if (bx(m) < x) lo = m;
    else hi = m;
  }
  return by((lo + hi) / 2);
}
import { useTranslation } from "react-i18next";
import { createPortal } from "react-dom";
import {
  ArrowUpTrayIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  ArrowsUpDownIcon,
  Bars4Icon,
  BookmarkIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  FilmIcon,
  FunnelIcon,
  LinkIcon,
  MagnifyingGlassIcon,
  MinusIcon,
  MusicalNoteIcon,
  PlusIcon,
  PhotoIcon,
  QueueListIcon,
  RectangleGroupIcon,
  RectangleStackIcon,
  ScissorsIcon,
  SparklesIcon,
  SpeakerWaveIcon,
  Squares2X2Icon,
  SwatchIcon,
  TrophyIcon,
  UserCircleIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import {
  BookmarkIcon as BookmarkSolidIcon,
  PauseIcon,
  PlayIcon,
} from "@heroicons/react/24/solid";
import { HeartIcon } from "@/components/profile/HeartIcon";

/* LES COCHES DU STUDIO (22/10/2026, Luc) : la coche d'Heroicons, pleine puis
   en contour épaissi, restait pixelisée à 12-18 px. C'est la coche arrondie
   de Material Symbols que Luc a fournie : une forme pleine aux bouts ronds. */
const CheckIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden className={className}>
    <path d="m382-354 339-339q12-12 28-12t28 12q12 12 12 28.5T777-636L410-268q-12 12-28 12t-28-12L182-440q-12-12-11.5-28.5T183-497q12-12 28.5-12t28.5 12l142 143Z" />
  </svg>
);

import type { TrailerRemote } from "@/components/profile/PlateBackground";
import MusicCard from "@/components/profile/MusicCard";
import { useAboveFooter } from "@/lib/profile/sceneCard";
import { setWidgetsMenuOpen, useWidgetBridge, WIDGETS_MENU_EVENT } from "@/lib/profile/widgetBridge";
import WidgetAddIcon from "@/components/profile/WidgetAddIcon";
import WidgetMenuTile from "@/components/profile/WidgetMenuTile";
import { BLOCKS } from "@/lib/profile/blocks";
import YouTubeMusic, { type MusicMedia } from "@/components/profile/YouTubeMusic";
import HoverVolume from "@/components/shared/HoverVolume";
import SoundTip, { soundTipNever } from "@/components/profile/SoundTip";
import { availableServers, fetchEpisodes, serverLabel, type StudioEpisode } from "@/lib/profile/episodeStream";
import { DEFAULT_SERVER_ID } from "@/lib/servers";
import type { StudioBridge } from "@/components/profile/ProfileHero";
import { FrameTileImage, cropStyle } from "@/components/profile/FramedAvatar";
import LayoutThumb from "@/components/profile/LayoutThumb";
import BadgePicker from "@/components/profile/BadgePicker";
import Sheet from "@/components/mobile/Sheet";
import { isTouchUI, useTouchUI } from "@/lib/mobile/useTouchUI";
import StudioTour, { type TourScope } from "@/components/profile/StudioTour";
import { FEATURED_MAX } from "@/components/profile/FeaturedBadges";
import BadgeDefs from "@/components/profile/badges/BadgeDefs";
import BadgeToken from "@/components/profile/badges/BadgeToken";
import { BY_ID, RARITY_ORDER, type Rarity } from "@/lib/badges/catalog";
import { RING_HUE, ringSwatch } from "@/components/profile/badges/rarity";
import { Dropdown } from "@/components/profile/WidgetSettings";
import type { FrameCollection } from "@/lib/profile/frames";
import { collectArtworks, customListColor, LIST_COLORS, listLabel, STATUS_TO_LIST } from "@/components/anime/v2/helpers";
import { Range as ScoreRange } from "@/components/profile/WidgetSettings";
import { customListNames, entryTitle } from "@/lib/profile/insights";
import {
  clampWallSpeed,
  defaultWall,
  inList,
  wallCandidates,
  wallEntries,
  WALL_DIRS,
  WALL_SPEED_MAX,
  WALL_SPEED_MIN,
  type DressingWall,
} from "@/lib/profile/wall";
import { fetchFanarts, useFanarts } from "@/lib/hooks/useFanarts";
import { fetchTmdbArtworks, useTmdbArtworks } from "@/lib/hooks/useTmdbArtworks";
import { fetchPage, useWallhaven } from "@/lib/hooks/useWallhaven";
import { byQuality } from "@/lib/images/artQuality";
import ColorPicker from "@/components/shared/ColorPicker";
import {
  clampPatternSpeed,
  clampPatternZoom,
  PATTERN_IDS,
  PATTERN_SPEED_MAX,
  PATTERN_SPEED_MIN,
  PATTERN_ZOOM_MAX,
  PATTERN_ZOOM_MIN,
  PATTERN_ZOOM_STEP,
  patternBackground,
} from "@/lib/profile/patterns";
import { ACCENT_PRESETS, useAccent } from "@/lib/prefs/accentColor";
import { PREVIEW_DEFAULT_VOLUME } from "@/lib/prefs/previewVolume";
import {
  profileMusicNow,
  readProfileVolume,
  rememberAutoplay,
  resumeVideo,
  useBgMuted,
  useBgPaused,
  writeProfileVolume,
} from "@/lib/profile/playback";
import {
  DEFAULT_VIDEO_FADE,
  DEFAULT_VIDEO_VOLUME,
  DRESSING_KINDS,
  HERO_LAYOUTS,
  MAX_BLUR,
  SCALE_MAX,
  SCALE_MIN,
  clampScale,
  clampBlur,
  MIN_BLUR,
  clampFade,
  clampVolume,
  emptyDressing,
  fadeGain,
  hasOwnPlate,
  isHexColor,
  isVideoKind,
  pleineTaille,
  type Dressing,
  type DressingKind,
  type DressingMusic,
} from "@/lib/profile/dressing";
import type { BannerOption, ProfileEntry } from "@/lib/profile/types";
import { FONDS, fondOf, fondsParAnime, isFondMuet } from "@/lib/profile/fonds";
import { animeCharsCached, animeCharsDone, loadAnimeChars, loadCharCounts, loadFavouriteChars, searchChars, type AvatarChar } from "@/lib/profile/avatarChoices";
import AvatarCropper from "@/components/profile/AvatarCropper";
import { notify } from "@/lib/notifications/noticeStore";
import { MAX_IMPORTS, fileToAvatarUrl, readImports, writeImports, type AvatarImport } from "@/lib/profile/avatarImport";
import { deleteUpload, fileHash, uploadBlob, uploadMedia, videoPoster } from "@/lib/upload/client";
import { isVideoUpload } from "@/lib/upload/media";
import MediaThumb from "@/components/profile/MediaThumb";
import { readBgImports, writeBgImports, type BgImport } from "@/lib/profile/bgImport";

/** Le message d'un import raté (cf. les erreurs de lib/upload/client.ts). */
function importErrorKey(e: unknown, typeKey: string, failKey: string): string {
  const m = (e as Error)?.message;
  if (m === "type") return typeKey;
  if (m === "size") return "profile.studioImportSize";
  if (m === "auth") return "profile.studioImportAuth";
  if (m === "quota") return "profile.studioImportQuota";
  if (m === "space") return "profile.studioImportSpace";
  return failKey;
}

/**
 * Le studio : l'écran plein où l'on habille son profil.
 *
 * Deux partis pris, tenus depuis les maquettes et à ne pas défaire par
 * commodité :
 *
 *   1. L'APERÇU EST LE PROFIL. Plus d'écran à part : depuis le 09/10/2026 le
 *      studio est fusionné avec le mode réorganisation des widgets. La VRAIE
 *      page recule dans un cadre (« mode scène », ProfileStage) et montre le
 *      brouillon (via `onDraft`, cf. `previewBanner` dans ProfileHero) ; les
 *      outils occupent la marge libérée, rien ne flotte plus par-dessus le
 *      profil. La flèche rend au profil sa taille et ne garde qu'une pilule.
 *      Une grille de propositions à droite a existé dans une première
 *      version — elle doublait ce que la palette montre déjà.
 *
 *   2. UN SEUL MENU. Les huit boutons du dock ouvrent le MÊME objet, une
 *      palette de recherche cadrée sur le type cliqué. La recherche continue
 *      d'y traverser les autres types : taper « chainsaw » depuis « Clip »
 *      remonte aussi sa bannière et son opening. C'est ce qui évite huit
 *      panneaux à apprendre.
 *
 * Rien n'est écrit tant qu'« Appliquer » n'est pas cliqué : le brouillon vit
 * ici, et l'aperçu le montre. Fermer sans appliquer ne change rien — la leçon
 * du premier sélecteur, où cliquer une vignette sauvegardait aussitôt et où le
 * premier retour d'usage a été « la bannière a changé toute seule ».
 */

/** La recherche d'animés du studio chez AniList : le strict nécessaire pour
    une ligne (titre, affiche). Le reste vient de la fiche quand on l'ouvre. */
type CustomVideo = { id: string; title: string };
const CUSTOM_KEY = "as-studio-custom-videos";
const CUSTOM_MAX = 24;
function readCustomVideos(): CustomVideo[] {
  try {
    const raw = JSON.parse(localStorage.getItem(CUSTOM_KEY) || "[]");
    return Array.isArray(raw)
      ? raw.filter((v) => typeof v?.id === "string" && /^[A-Za-z0-9_-]{11}$/.test(v.id)).map((v) => ({ id: v.id, title: String(v.title || "YouTube") }))
      : [];
  } catch {
    return [];
  }
}

/* LES PRESETS (21/10/2026, demande de Luc) : un choix de musique ou de fond
   vidéo gardé AVEC ses bornes et son fondu, pour changer vite sans tout
   redécouper. Dans CE navigateur, comme « Mes vidéos » : une commodité du
   studio ; ce qui est porté part avec le profil. */
type VideoSnap = Pick<
  Dressing,
  | "kind"
  | "url"
  | "trailerId"
  | "episode"
  | "videoFrom"
  | "videoTo"
  | "videoFade"
  | "videoVolume"
  | "animeId"
  | "title"
  | "source"
>;
type Presets = {
  /** `name` : le nom donné au preset en mode édition (sinon son titre). */
  music: { id: string; name?: string | null; music: DressingMusic }[];
  /** `label` : le titre de l'épisode, que le choix lui-même ne garde pas.
      `tab` : l'onglet où il a été gardé — Vidéo et Génériques ont chacun les
      leurs (21/10/2026). */
  video: {
    id: string;
    thumb: string | null;
    label?: string | null;
    name?: string | null;
    tab?: "video" | "oped";
    /** Le slug du générique (OP1, ED2…), gardé avec lui : sans, la puce
        attendait que les génériques de l'anime soient chargés (23/10/2026). */
    slug?: string | null;
    v: VideoSnap;
  }[];
};
const PRESET_KEY = "as-studio-presets";
const PRESET_MAX = 30;
function readPresets(): Presets {
  try {
    const raw = JSON.parse(localStorage.getItem(PRESET_KEY) || "{}");
    return {
      music: Array.isArray(raw.music) ? raw.music.filter((p: Presets["music"][0]) => p?.id && p.music) : [],
      video: Array.isArray(raw.video)
        ? raw.video
            .filter((p: Presets["video"][0]) => p?.id && p.v)
            /* Un preset d'épisode a pu garder le fichier d'un générique
               choisi avant lui (21/10/2026) : l'épisode gagne. */
            .map((p: Presets["video"][0]) => (p.v.episode && p.v.url ? { ...p, v: { ...p.v, url: null } } : p))
        : [],
    };
  } catch {
    return { music: [], video: [] };
  }
}
const videoSnap = (d: Dressing): VideoSnap => ({
  kind: d.kind,
  url: d.url,
  trailerId: d.trailerId,
  episode: d.episode,
  videoFrom: d.videoFrom,
  videoTo: d.videoTo,
  videoFade: d.videoFade,
  videoVolume: d.videoVolume ?? 0,
  animeId: d.animeId,
  title: d.title,
  source: d.source,
});
/** L'onglet d'un preset vidéo ; ceux d'avant le champ `tab` se rangent par
    nature : un épisode dans Vidéo, le reste dans Génériques. */
const presetTab = (p: Presets["video"][0]) => p.tab ?? (p.v.episode ? "video" : "oped");
/** Un preset porté garde SEUL la coche : la ligne d'épisode ou de générique
    qu'il reprend ne se coche plus en double plus bas. */
/* Et LE ROSE DIT « CHOISI » (21/10/2026) : le cadre de l'animé ouvert n'est
   rose que si l'une de ses lignes est le choix en cours. En passant de Vidéo
   à Génériques, l'animé reste ouvert, mais ce qu'on porte peut venir de
   l'autre onglet : le cadre passe alors au gris. */
const presetFirst = (list: Section[], forget?: () => void): Section[] => {
  const preset = list.some((s) => s.rows.some((r) => r.pink && r.selected));
  const inPanel = list.some((s) => s.panel && !s.calm && s.rows.some((r) => r.selected));
  return list.map((s) => ({
    ...s,
    muted: s.panel && (s.calm || preset || !inPanel),
    rows: s.rows.map((r) => {
      let o = preset && !r.pink && r.selected ? { ...r, selected: false } : r;
      /* Une ligne qui CHOISIT (pas un preset, pas un animé qui s'ouvre)
         oublie le preset en cours, à la souris comme au clavier. */
      if (forget && !r.pink && !r.cover && r.run) {
        const run = r.run;
        o = { ...o, run: () => (forget(), run()) };
      }
      return o;
    }),
  }));
};
/** Deux choix sont le même preset quand tout ce qu'il garde est égal. */
const sameSnap = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const span = (from: number | null, to: number | null) =>
  from == null && to == null ? null : `${clock(from ?? 0)} → ${to == null ? "…" : clock(to)}`;

const STUDIO_SEARCH =`query ($search: String) {
  Page(perPage: 12) {
    media(search: $search, type: ANIME, sort: SEARCH_MATCH, isAdult: false) {
      id
      title { userPreferred english romaji }
      coverImage { medium }
      trailer { id site }
      episodes
      status
      nextAiringEpisode { episode }
    }
  }
}`;

export type StudioAnime = {
  mediaId: number;
  title: string;
  cover?: string | null;
  /** Identifiant YouTube de la bande-annonce, quand AniList en connaît une. */
  trailer?: string | null;
  /** Les épisodes PARUS, quand on les connaît (AniList : `episodes`, ou
      `nextAiringEpisode − 1` pour un anime en cours), et s'il est en cours. */
  aired?: number | null;
  airing?: boolean;
};

/** Ce qu'AniList dit des épisodes d'un anime : parus, et en cours ou non. */
type Airing = { episodes?: number | null; status?: string | null; nextAiringEpisode?: { episode?: number } | null };
export const airedOf = (m: Airing): { aired: number | null; airing: boolean } => {
  const airing = m.status === "RELEASING";
  const next = m.nextAiringEpisode?.episode;
  return { aired: airing ? (next ? next - 1 : null) : m.episodes ?? null, airing };
};

/* Les épisodes parus des animes de la liste, demandés à AniList par paquets
   de 50 (21/10/2026) : la ligne dit « 25 vidéos » avant d'être ouverte. En
   direct depuis le navigateur — aucune fonction Vercel —, une fois par
   session. */
const AIRED = new Map<number, { aired: number | null; airing: boolean }>();
const AIRED_QUERY = `query ($ids: [Int]) {
  Page(perPage: 50) {
    media(id_in: $ids, type: ANIME) { id episodes status nextAiringEpisode { episode } }
  }
}`;
let airedRun: Promise<void> | null = null;
function loadAired(ids: number[], onBatch: () => void): Promise<void> {
  if (airedRun) return airedRun;
  airedRun = (async () => {
    const todo = ids.filter((id) => !AIRED.has(id));
    for (let i = 0; i < todo.length; i += 50) {
      try {
        const r = await fetch("https://graphql.anilist.co/", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: AIRED_QUERY, variables: { ids: todo.slice(i, i + 50) } }),
        });
        if (r.status === 429) break; /* AniList limite : on s'arrête là, sans insister */
        const json = r.ok ? await r.json() : null;
        for (const m of json?.data?.Page?.media ?? []) AIRED.set(m.id, airedOf(m));
        onBatch();
      } catch {
        break;
      }
      /* Un paquet toutes les 700 ms : bien sous la limite d'AniList. */
      await new Promise((res) => setTimeout(res, 700));
    }
  })().finally(() => {
    airedRun = null;
  });
  return airedRun;
}

type Props = {
  open: boolean;
  onClose: () => void;
  /** Les titres à proposer, préféré en tête (la tête du classement). */
  animes: StudioAnime[];
  /** L'habillage épinglé, ou null quand le profil suit son anime préféré. */
  value: Dressing | null;
  /** Ce que l'automatique donne — sert d'aperçu quand rien n'est épinglé. */
  auto: { url: string | null; source: BannerOption["source"] | null; title: string | null };
  /** `stats` : les quatre chiffres du haut de profil, déjà formatés — les
      vignettes d'agencement les écrivent à leur place. */
  identity: { name: string; avatar: string | null; stats?: string[]; /** Le compte AniList : ses personnages favoris (onglet Avatar). */ anilistName?: string | null };
  /** `null` dépingle et rend le profil à son anime préféré. */
  onApply: (value: Dressing | null) => void;
  /** Le brouillon, à chaque changement : la page le montre en direct. */
  onDraft?: (draft: Dressing) => void;
  /** Le lecteur du fond vidéo vit dans la page (ProfileHero), pas ici. */
  bridge?: StudioBridge;
  /** Réduit ou non : la page sort de la scène quand le studio est réduit. */
  onMini?: (mini: boolean) => void;
  /** La liste du profil : le mur d'animés y prend ses affiches. */
  entries?: ProfileEntry[];
  /** Les badges obtenus (id → date) : le menu Badges y choisit les cinq mis en avant. */
  earned?: Record<string, number> | null;
};

/** L'icône de l'agencement : UNE pour tous (16/10/2026), quatre tuiles
    (Material Symbols « grid_view », choisie par Luc). Une par agencement
    (lignes, cercle, colonnes, devanture…) ne se lisait jamais comme la forme
    qu'elle voulait évoquer ; le nom écrit à côté suffit à les distinguer. */
function LayoutIcon({ className }: { className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="0 -960 960 960" fill="currentColor" className={className} aria-hidden>
      <path d="M200-520q-33 0-56.5-23.5T120-600v-160q0-33 23.5-56.5T200-840h160q33 0 56.5 23.5T440-760v160q0 33-23.5 56.5T360-520H200Zm0 400q-33 0-56.5-23.5T120-200v-160q0-33 23.5-56.5T200-440h160q33 0 56.5 23.5T440-360v160q0 33-23.5 56.5T360-120H200Zm400-400q-33 0-56.5-23.5T520-600v-160q0-33 23.5-56.5T600-840h160q33 0 56.5 23.5T840-760v160q0 33-23.5 56.5T760-520H600Zm0 400q-33 0-56.5-23.5T520-200v-160q0-33 23.5-56.5T600-440h160q33 0 56.5 23.5T840-360v160q0 33-23.5 56.5T760-120H600ZM200-600h160v-160H200v160Zm400 0h160v-160H600v160Zm0 400h160v-160H600v160Zm-400 0h160v-160H200v160Zm400-400Zm0 240Zm-240 0Zm0-240Z" />
    </svg>
  );
}

const KIND_ICON: Record<DressingKind | "fonds", typeof PhotoIcon> = {
  /* L'onglet des fonds animés : des boucles, comme une bannière animée. */
  fonds: SparklesIcon,
  color: SwatchIcon,
  wall: RectangleGroupIcon,
  banner: PhotoIcon,
  anim: SparklesIcon,
  /* Une image, pas une grille : c'est l'icône du groupe « Fond » du dock
     (image, bannière, mur), le premier choix qu'on y fait (16/10/2026). */
  image: PhotoIcon,
  video: FilmIcon,
  oped: MusicalNoteIcon,
  clip: ScissorsIcon,
  upload: ArrowUpTrayIcon,
};

/** Les hachures de ce qui est écarté d'un extrait — jaunes, comme les poignées
    qui les délimitent : c'est la même information, elle a la même couleur. Le
    trait est épais et espacé, sinon la rayure se referme en aplat sur un rail
    de 8 px de haut et ne se lit plus comme une rayure. */
const HATCH =
  "repeating-linear-gradient(-45deg, rgba(250,204,21,.5) 0 3px, rgba(250,204,21,0) 3px 8px)";

/** Le fondu qu'on pose quand on active la bascule — plus court, on entend encore
    le raccord ; plus long, il mange le refrain d'un extrait de vingt secondes. */
const DEFAULT_FADE = 1.5;

/**
 * La position de lecture telle que le studio l'AFFICHE, au dixième de seconde.
 * Les boucles de lecture tournent à chaque image (raccord et fondu l'exigent),
 * mais une position brute changeait l'état à chaque image : le studio entier se
 * rendait soixante fois par seconde tant qu'un fond vidéo jouait, et la scène
 * saccadait en reculant. Arrondie, la valeur ne change que dix fois par seconde
 * et React ignore les rendus intermédiaires — sur un rail de générique, un
 * dixième de seconde ne se voit pas.
 */
const railTime = (s: number) => Math.round(s * 10) / 10;

/* Les comptes d'illustrations par animé et par type (/api/v2/art-counts),
   pour la session : un studio rouvert ne les redemande pas. */
let ART_TYPES: Record<number, Record<string, number>> = {};
const ART_DEMANDES = new Set<number>();

/**
 * DES LOTS QUI NE BOUGENT PAS (22/10/2026). Les routes groupées (art-counts,
 * theme-counts) sont cachées au bord PAR ADRESSE. Découpée par position (40
 * premiers, 40 suivants…), une liste où l'on ajoute un seul animé décalait
 * TOUS les lots : chaque adresse changeait, chaque appel retombait sur une
 * fonction Vercel. Ici, un id tombe dans le seau `id % K`, K une puissance
 * de deux fixée par la taille de la liste (≈ un lot plein par seau) : un
 * ajout ne change que son seau, et K ne double qu'au doublement de la liste.
 * Un seau qui déborde est coupé en lots de `max`. (Des tranches par numéro
 * d'id, essayées d'abord, faisaient 59 lots pour 800 animés : les ids
 * AniList s'étalent de 1 à 190 000.)
 */
/* Les comptes de personnages déjà demandés (menu Avatar), pour la session. */
const CHAR_DEMANDES = new Set<number>();

function stableBatches(ids: number[], max: number): number[][] {
  const uniq = [...new Set(ids)];
  let k = 1;
  while (k * max < uniq.length) k *= 2;
  const seaux: number[][] = Array.from({ length: k }, () => []);
  for (const id of uniq) seaux[id % k].push(id);
  const lots: number[][] = [];
  for (const s of seaux) {
    s.sort((a, b) => a - b);
    for (let i = 0; i < s.length; i += max) lots.push(s.slice(i, i + max));
  }
  return lots;
}

/* LA VIGNETTE D'UNE TUILE fanart.tv. Le proxy sert l'image entière
   (1920×1080, ~115 Ko) et, sous `/preview/`, une réduction de 200×112
   (4,7 Ko) : trop petite pour la tuile, elle tient lieu de fond flou le temps
   que l'image arrive — et c'est elle qu'on précharge en premier. */
const apercuDe = (url: string | null | undefined): string | null =>
  url && /^https:\/\/fanart-proxy\.[^/]+\/fanart\//.test(url)
    ? url.replace("/fanart/", "/preview/")
    : null;

/* Les images déjà demandées au navigateur pendant la session : une URL ne part
   qu'une fois, même si l'on rouvre l'animé. */
const PRECHARGEES = new Set<string>();
/** Téléchargements de préchargement simultanés : assez pour remplir la file
    vite, pas assez pour voler la bande passante des tuiles visibles. */
const PRECHARGE_PARALLELE = 4;
/** La taille de page de /api/v2/wallhaven (PAR_PAGE de lib/wallhaven/artworks.ts). */
const WALL_PAR_PAGE = 24;

/** m:ss — un générique dure une minute et demie, l'heure n'a pas lieu d'être. */
const clock = (s: number) =>
  Number.isFinite(s) && s > 0
    ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`
    : "0:00";

/** Une entrée de la palette. `run` est ce que ⏎ ou le clic déclenche. */
type Row = {
  key: string;
  label: string;
  hint?: string | null;
  /** Pastille de nature — OP en accent, ED en bleu, comme sur la fiche anime. */
  chip?: { text: string; op: boolean; color?: string } | null;
  thumb?: string | null;
  /** Grille : un aperçu flou minuscule (data: URL), en fond de tuile le temps
      que `thumb` arrive (les fonds animés). */
  placeholder?: string | null;
  /** Vignette carrée (pochette d'un générique) plutôt qu'en paysage. */
  square?: boolean;
  color?: string | null;
  icon?: typeof PhotoIcon;
  disabled?: boolean;
  selected?: boolean;
  /** Une ligne d'accordéon (fermée) : un chevron au bout dit qu'elle se déplie. */
  expand?: boolean;
  /** La vignette est une affiche : en portrait, pas en 16/9. */
  cover?: boolean;
  /** Grisée sans être désactivée : rien à y prendre, mais on peut l'ouvrir. */
  dim?: boolean;
  /** Survol prolongé : précharge ce que le clic ouvrira (`null` à la sortie). */
  hover?: (on: boolean) => void;
  run?: () => void;
  /** Une croix au survol, qui retire la ligne (vidéos ajoutées à la main). */
  remove?: () => void;
  /** L'intitulé de la croix de `remove` (« Mes vidéos » par défaut). */
  removeLabel?: string;
  /** Choisie, la ligne se teinte de rose (les presets). */
  pink?: boolean;
  /** Mode édition des presets : le titre devient un champ (cadre en
      pointillés, comme le nom d'un widget) et la croix reste visible. */
  rename?: { value: string; placeholder: string; onChange: (v: string) => void };
};

/** Une section liste des `rows`, OU porte un bloc à elle (`node`) : le
    sélecteur de couleur n'est pas une ligne qu'on parcourt aux flèches, mais il
    appartient bien à l'onglet Couleur. */
type Section = {
  /** La clé de rendu, quand deux menus partagent la même liste (Vidéo et
      Génériques) : sans elle, le titre en tient lieu et tout se remonte. */
  id?: string;
  title: string;
  rows: Row[];
  node?: ReactNode;
  /** L'intitulé reste même sans ligne : l'animé ouvert est le premier de la
      liste, et « Musique » / « Génériques » disparaissait au-dessus de lui. */
  heading?: boolean;
  /** Cadre `panel` en gris : un preset porté a déjà le rose. */
  muted?: boolean;
  /** Le cadre de « Mes presets » : toujours gris, et compté à part. */
  calm?: boolean;
  /** L'intitulé se replie : un clic montre ou cache les lignes (Mes presets). */
  fold?: {
    open: boolean;
    toggle: () => void;
    /** Le compte de l'en-tête : un nombre, ou « 3/10 » quand il y a un plafond. */
    count?: number | string;
    /** Le crayon de l'en-tête (renommer, supprimer), comme Mes presets. */
    edit?: { on: boolean; toggle: () => void };
  };
  /** Le bloc prend toute la hauteur que la colonne laisse (le sélecteur de
      couleur) : le menu est rempli, sans barre de défilement. */
  grow?: boolean;
  /** Avec `grow` : le bloc tient DANS la colonne (`min-h-0`) et fait défiler
      son propre contenu, au lieu d'allonger la colonne (le mur d'animés). */
  fill?: boolean;
  /* Les illustrations se rendent EN GRILLE, cote a cote et en grand : une
     image ne se choisit pas a son nom (elles n'en ont pas), elle se choisit a
     l'oeil, et une vignette de 64 px posee au bout d'une ligne ne permet pas de
     voir ce qu'on prend. */
  grid?: boolean;
  /* La grille de l'onglet Bannière. Les tuiles carrées de la grille normale
     conviennent à une image de page ; une bande de 1000×185 y apparaissait en
     filet au milieu de deux tiers de noir, et on ne distinguait pas deux
     bannières l'une de l'autre. Moins de colonnes, au format de ce qu'elles
     montrent. */
  bande?: boolean;
  /* L'animé ouvert de l'accordéon : ses sections (en-tête, puces, grille,
     « montrer plus ») se suivent dans UN même cadre teinté, pour qu'on voie où
     sa galerie commence et où reprend la liste. */
  panel?: boolean;
  /** Une grille tronquée : un fondu sur sa dernière rangée porte le bouton
      qui la déroule. */
  fondu?: { label: string; run: () => void };
  /** La grille continue d'elle-même : un repère sous sa dernière rangée
      demande la suite quand il approche de l'écran. */
  suite?: () => void;
};

/** Ce que la palette montre : un type de fond, ou la musique. */
/* `fonds` : un ONGLET du groupe Vidéo, pas une nature de fond — ce qu'il pose
   est une vidéo (`kind: "video"` + l'URL du fond, lib/profile/fonds.ts). */
/** Le voile du menu Widgets verrouillé : ni molette ni doigt ne font défiler
    la liste dessous (08/11/2026, Luc). Écouteurs natifs, non passifs — ceux
    de React le sont, et ne peuvent pas annuler le défilement. Fonction hors
    composant : passée en `ref`, elle ne s'accroche qu'une fois par voile. */
let unlockVeil: (() => void) | null = null;
function blockScroll(el: HTMLElement | null) {
  /* React 18 rappelle la ref avec `null` au démontage : on y défait le
     blocage de la barre de défilement. */
  if (!el) {
    unlockVeil?.();
    unlockVeil = null;
    return;
  }
  const stop = (e: Event) => e.preventDefault();
  el.addEventListener("wheel", stop, { passive: false });
  el.addEventListener("touchmove", stop, { passive: false });
  /* NI LA BARRE DE DÉFILEMENT (08/11/2026, Luc : « qu'on ne puisse pas
     interagir avec ») : un cache transparent est posé EXACTEMENT sur elle,
     elle reste visible mais ne se saisit plus. Ramener la position à chaque
     défilement la faisait trembler. */
  let box: HTMLElement | null = el.parentElement;
  while (box) {
    const oy = getComputedStyle(box).overflowY;
    if ((oy === "auto" || oy === "scroll") && box.scrollHeight > box.clientHeight) break;
    box = box.parentElement;
  }
  unlockVeil?.();
  unlockVeil = null;
  if (box) {
    const col = box;
    const cover = document.createElement("div");
    cover.setAttribute("aria-hidden", "true");
    const place = () => {
      const r = col.getBoundingClientRect();
      const k = col.offsetWidth ? r.width / col.offsetWidth : 1;
      /* La barre : ce que la boîte a en largeur au-delà de son contenu, et au
         moins 12 px pour les barres flottantes qui n'en prennent pas. */
      const bar = Math.max(12, (col.offsetWidth - col.clientWidth) * k);
      Object.assign(cover.style, {
        position: "fixed",
        left: `${r.right - bar}px`,
        top: `${r.top}px`,
        width: `${bar}px`,
        height: `${r.height}px`,
        zIndex: "2147483000",
      });
    };
    place();
    cover.addEventListener("wheel", stop, { passive: false });
    document.body.appendChild(cover);
    const ro = new ResizeObserver(place);
    ro.observe(col);
    window.addEventListener("resize", place);
    unlockVeil = () => {
      ro.disconnect();
      window.removeEventListener("resize", place);
      cover.remove();
    };
  }
  /* IL ARRIVE EN FONDU (08/11/2026, Luc : en quittant l'Aperçu, flou et
     message apparaissaient d'un coup). En JS : le Chrome de Luc est en
     `prefers-reduced-motion`. */
  el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 280, easing: "ease-out" });
}
/** Le flou du menu verrouillé arrive en fondu. */
function veilFadeIn(el: HTMLElement | null) {
  el?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 280, easing: "ease-out" });
}
/** Le message du menu verrouillé : il monte un peu en apparaissant. */
function lockMessageIn(el: HTMLElement | null) {
  el?.animate(
    [
      { opacity: 0, transform: "translateY(10px) scale(0.95)" },
      { opacity: 1, transform: "none" },
    ],
    { duration: 320, delay: 80, easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" },
  );
}

type PaletteScope = DressingKind | "music" | "layout" | "widgets" | "frame" | "avatar" | "badges" | "fonds";

/** Les tris de la grille des cadres. Les quatre premiers gardent les sections
    par collection ; les trois derniers mettent tout À PLAT, une seule grille. */
type FrameSort =
  | "recent"
  | "oldest"
  | "collection"
  | "biggest"
  | "name"
  | "name_desc"
  | "random";
const FRAME_SORTS: FrameSort[] = ["recent", "oldest", "collection", "biggest", "name", "name_desc", "random"];

/** Un ordre « au hasard » STABLE : le même tirage tant qu'on ne relance pas,
    sans quoi la grille se rebattrait à chaque frappe dans la recherche. */
function shuffleKey(asset: string, seed: number): number {
  let h = seed | 0;
  for (let i = 0; i < asset.length; i++) h = Math.imul(h ^ asset.charCodeAt(i), 16777619);
  return h >>> 0;
}
/* Le menu ouvert à gauche de la scène, retenu d'une édition à l'autre sur cet
   appareil. Une commodité : sans stockage, on retombe sur Image. */
const LAST_SCOPE_KEY = "as-studio-scope";
const SCOPES: PaletteScope[] = [
  "color", "banner", "image", "wall", "video", "oped", "fonds", "upload",
  "music", "layout", "widgets", "frame", "avatar", "badges",
];

/** Le dock regroupe les fonds de même nature : un bouton par groupe, et un
    onglet par fond dans l'en-tête du menu quand le groupe en compte plusieurs.
    Le bouton porte le nom et l'icône du premier. */
const DOCK_GROUPS: (DressingKind | "fonds")[][] = [
  ["color"],
  /* Le mur d'animés à côté des images : c'est un fond fixe lui aussi, fait
     d'affiches au lieu d'une illustration. */
  ["image", "banner", "wall"],
  /* Les fonds animés, troisième onglet de Vidéo (23/10/2026, Luc). */
  ["video", "oped", "fonds"],
  ["upload"],
];
const groupOf = (k: PaletteScope | null) =>
  DOCK_GROUPS.find((g) => g.includes(k as DressingKind | "fonds")) ?? null;
/** AVATAR ET CADRE, UN SEUL MENU À DEUX ONGLETS (24/10/2026, Luc) : comme
    Image | Bannière | Mur, mais hors du bloc Fond. */
const AVATAR_GROUP: PaletteScope[] = ["avatar", "frame"];
/** Le groupe d'onglets d'un menu : ceux du dock, plus Avatar | Cadre. */
const tabGroupOf = (k: PaletteScope | null): PaletteScope[] | null =>
  groupOf(k) ?? (k && AVATAR_GROUP.includes(k) ? AVATAR_GROUP : null);
/** Le fond porté est-il un fond animé (son onglet, plutôt que Vidéo) ? */
const isFondUrl = (url: string | null | undefined) => !!fondOf(url);
function readLastScope(): PaletteScope {
  try {
    const v = localStorage.getItem(LAST_SCOPE_KEY) as PaletteScope | null;
    if (v && SCOPES.includes(v)) return v;
  } catch {
    /* stockage refusé : le défaut */
  }
  return "image";
}
function writeLastScope(s: PaletteScope) {
  try {
    localStorage.setItem(LAST_SCOPE_KEY, s);
  } catch {
    /* stockage refusé : rien à retenir */
  }
}

/* LE CACHE MUSIQUE SURVIT AU RECHARGEMENT (16/10/2026). Génériques et
   pochettes d'un anime ne bougent pas d'un jour à l'autre : rouvrir le studio,
   ou un anime déjà vu, ne refait plus aucune requête. Sept jours, cent
   cinquante animés au plus (les plus anciens sortent). */
/* v2 (18/10/2026) : les listes portent les musiques d'AnisongDB ; v3 le même
   jour : avec leur pochette et triées par popularité (v4 : la v3 avait
   enregistré la réponse périmée du navigateur, cf. `?v=` plus bas ; v5 :
   casse normale). À CHANGER, avec le `?v=` d'/api/v2/anisongs, dès que la
   forme ou l'ordre des listes change, sinon l'ancienne revient sept jours. */
/* v9 + UN JOUR (24/10/2026) : les listes portent les morceaux d'AniPlaylist,
   relevés chaque jour — sept jours de cache cachaient ceux du jour. */
/* v10 (26/11/2026) : les listes portent les BGM (table anime_bgm). */
const MUSIC_KEY = "as-music-cache-v10";
const MUSIC_TTL = 24 * 3600 * 1000;
type MusicStore = Record<string, { t?: ThemeRow[]; c?: Record<string, string | null>; at: number }>;
function readMusicStore(): MusicStore {
  try {
    const raw = JSON.parse(localStorage.getItem(MUSIC_KEY) || "{}") as MusicStore;
    const now = Date.now();
    /* Une liste VIDE gardée par une version d'avant n'est pas relue : cf.
       `remember` (Cyberpunk: Edgerunners 2, 24/10/2026). */
    for (const k of Object.keys(raw))
      if (!(now - raw[k].at < MUSIC_TTL) || (Array.isArray(raw[k].t) && !raw[k].t!.length)) delete raw[k];
    return raw;
  } catch {
    return {};
  }
}
function writeMusicStore(store: MusicStore) {
  try {
    const keys = Object.keys(store).sort((a, b) => store[b].at - store[a].at);
    for (const k of keys.slice(150)) delete store[k];
    localStorage.setItem(MUSIC_KEY, JSON.stringify(store));
  } catch {
    /* stockage plein ou refusé : le cache reste en mémoire */
  }
}

/* LA DENSITÉ DE LA GRILLE D'ILLUSTRATIONS (Image, Bannière) : une image par
   rangée pour bien voir, deux ou trois pour comparer, beaucoup pour balayer.
   Retenue par navigateur, comme le dernier onglet. */
type Densite = 1 | 2 | 3;
const DENSITE_KEY = "aniscroll:studioDensite";
function readDensite(): Densite {
  try {
    const v = Number(localStorage.getItem(DENSITE_KEY));
    if (v === 1 || v === 2 || v === 3) return v;
  } catch {
    /* stockage refusé : le défaut */
  }
  return 2;
}
function writeDensite(d: Densite) {
  try {
    localStorage.setItem(DENSITE_KEY, String(d));
  } catch {
    /* stockage refusé : rien à retenir */
  }
}
/** L'icône d'une densité : la grille qu'elle produit, en d×d carrés. */
function DensiteIcon({ d, className }: { d: Densite; className?: string }) {
  const gap = 1.6;
  const c = (16 - gap * (d - 1)) / d;
  return (
    <svg viewBox="0 0 16 16" fill="currentColor" className={className} aria-hidden>
      {Array.from({ length: d * d }, (_, i) => (
        <rect
          key={i}
          x={(i % d) * (c + gap)}
          y={Math.floor(i / d) * (c + gap)}
          width={c}
          height={c}
          rx={d === 1 ? 2.5 : 1.2}
        />
      ))}
    </svg>
  );
}

/* LA TAILLE DES LIGNES du choix des animés du mur : petite pour balayer 685
   titres, grande pour reconnaître les affiches. Retenue par navigateur, comme
   la densité de la grille. */
type TailleLigne = 1 | 2 | 3;
const TAILLE_LIGNE_KEY = "aniscroll:wallRowSize";
function readTailleLigne(): TailleLigne {
  try {
    const v = Number(localStorage.getItem(TAILLE_LIGNE_KEY));
    if (v === 1 || v === 2 || v === 3) return v;
  } catch {
    /* stockage refusé : le défaut */
  }
  return 2;
}
function writeTailleLigne(v: TailleLigne) {
  try {
    localStorage.setItem(TAILLE_LIGNE_KEY, String(v));
  } catch {
    /* stockage refusé : rien à retenir */
  }
}
/** Affiche et texte de chaque taille : 1 petite, 2 moyenne, 3 grande. */
const LIGNE: Record<TailleLigne, { cover: string; sizes: string; text: string }> = {
  1: { cover: "h-9 w-[26px]", sizes: "26px", text: "text-[12px]" },
  2: { cover: "h-16 w-[46px]", sizes: "46px", text: "text-[13.5px]" },
  3: { cover: "h-28 w-20", sizes: "80px", text: "text-[15px]" },
};
/** La hauteur d'une ligne du choix des animés : h-9, h-16 ou h-28, + `py-1`. */
const LIGNE_H: Record<TailleLigne, number> = { 1: 44, 2: 72, 3: 120 };
/** L'icône d'une taille : la FORME de la liste qu'elle donne — des lignes
    serrées, une liste à vignettes, des cartes empilées. (Une loupe disait
    « zoom » sans dire sur quoi.) */
const LIGNE_ICON: Record<TailleLigne, typeof PhotoIcon> = {
  1: Bars4Icon,
  2: QueueListIcon,
  3: RectangleStackIcon,
};
const FRAME_COLS_MIN = 1;
const FRAME_COLS_MAX = 10;

/** L'icône du cadre d'avatar : un portrait dans des coins de cadrage (Material
    Symbols). Même signature que les icônes Heroicons du dock. */
function FrameIcon({ className }: { className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="0 -960 960 960" fill="currentColor" className={className} aria-hidden>
      <path d="M480-480q-51 0-85.5-34.5T360-600q0-50 34.5-85t85.5-35q50 0 85 35t35 85q0 51-35 85.5T480-480Zm0-80q17 0 28.5-11.5T520-600q0-17-11.5-28.5T480-640q-17 0-28.5 11.5T440-600q0 17 11.5 28.5T480-560ZM240-280v-36q0-21 10.5-39.5T279-385q46-27 96.5-41T480-440q54 0 104.5 14t96.5 41q18 11 28.5 29.5T720-316v36q0 17-11.5 28.5T680-240H280q-17 0-28.5-11.5T240-280Zm160-70q-39 10-74 30h308q-35-20-74-30t-80-10q-41 0-80 10Zm80-250Zm80 280h74-308 234ZM160-80q-33 0-56.5-23.5T80-160v-120q0-17 11.5-28.5T120-320q17 0 28.5 11.5T160-280v120h120q17 0 28.5 11.5T320-120q0 17-11.5 28.5T280-80H160ZM80-680v-120q0-33 23.5-56.5T160-880h120q17 0 28.5 11.5T320-840q0 17-11.5 28.5T280-800H160v120q0 17-11.5 28.5T120-640q-17 0-28.5-11.5T80-680ZM800-80H680q-17 0-28.5-11.5T640-120q0-17 11.5-28.5T680-160h120v-120q0-17 11.5-28.5T840-320q17 0 28.5 11.5T880-280v120q0 33-23.5 56.5T800-80Zm0-600v-120H680q-17 0-28.5-11.5T640-840q0-17 11.5-28.5T680-880h120q33 0 56.5 23.5T880-800v120q0 17-11.5 28.5T840-640q-17 0-28.5-11.5T800-680Z" />
    </svg>
  );
}

type ThemeRow = {
  slug: string;
  /** `ins` : une autre musique de l'anime, venue d'AnisongDB (/api/v2/anisongs).
      `bgm` : la bande originale (table anime_bgm), YouTube seul (`youtubeId`). */
  kind: "op" | "ed" | "ins" | "bgm";
  song: string | null;
  /** Pochette Deezer jointe par /api/v2/anisongs ; les OP/ED d'AnimeThemes
      passent par /api/v2/theme-covers. */
  cover?: string | null;
  artists: string[];
  /* `episodes` est du texte libre côté AnimeThemes ("1-13", "2, 5") : on
     l'affiche tel quel, il situe un ED parmi douze. */
  video: { url: string; episodes?: string | null; audio?: string | null } | null;
  videoNc: { url: string; episodes?: string | null; audio?: string | null } | null;
  /** Version COMPLÈTE sur YouTube, attachée par /api/v2/themes/{id} depuis la
      table oped_youtube. Absent tant que le morceau n'a pas été résolu — le
      profil retombe alors sur les 90 s d'AnimeThemes. */
  youtubeId?: string | null;
};

/** La pastille des BGM (bande originale) : ni OP (accent), ni ED (bleu), ni
    SONG (violet), ni TRL (vert). */
const BGM_COLOR = "#2dd4bf";

/** Une piste qui a une VIDÉO (AnimeThemes, .webm) et pas seulement un mp3
    d'AnisongDB : la seule qu'on puisse poser en fond. */
const hasVideo = (th: ThemeRow) =>
  (th.kind === "op" || th.kind === "ed") &&
  [th.videoNc?.url, th.video?.url].some((u) => !!u && !/\.(mp3|ogg|m4a|opus)(\?|$)/i.test(u));

/** Les comptes de génériques déjà reçus, et ceux en route : pour la session. */
const musicCountsSeen: Record<number, number> = {};
const musicCountsAsked = new Set<number>();

/**
 * LES ONGLETS D'UN GROUPE (Image | Bannière | Mur, Vidéo | Génériques | Custom).
 *
 * À part du studio (23/10/2026) : l'onglet VISÉ — celui où la pastille glisse
 * dès le clic, pendant que le menu se prépare en transition — était un état du
 * studio entier, et le poser redessinait tout, liste de ~700 animés comprise,
 * avant que la pastille ne bouge (50 à 70 ms mesurés au CDP). Ici le clic ne
 * redessine que ces quelques boutons ; le studio, lui, change de menu en
 * transition (`onPick`).
 */
const ScopeTabs = memo(function ScopeTabs({
  group,
  scope,
  onPick,
  labels,
}: {
  group: PaletteScope[];
  scope: PaletteScope;
  onPick: (k: PaletteScope) => void;
  labels: string[];
}) {
  const [vise, setVise] = useState<PaletteScope | null>(null);
  // Le menu visé est arrivé : la pastille suit de nouveau le vrai menu.
  useEffect(() => {
    setVise((v) => (v === scope ? null : v));
  }, [scope]);
  const actif = vise ?? scope;
  return (
    <div
      role="tablist"
      className="relative flex min-w-0 flex-1 gap-1 rounded-xl bg-white/[0.04] p-1 ring-1 ring-white/[0.06]"
    >
      {/* LA PASTILLE GLISSE d'un onglet à l'autre au lieu de sauter. Transition
          simple, sans condition `prefers-reduced-motion` : ce poste répond
          `reduce`, et ce n'est qu'un déplacement court. */}
      <span
        aria-hidden
        className="absolute bottom-1 left-1 top-1 rounded-lg bg-white/[0.1] transition-transform duration-300 ease-[cubic-bezier(.3,.7,.2,1)]"
        style={{
          width: `calc((100% - 0.5rem - ${(group.length - 1) * 0.25}rem) / ${group.length})`,
          transform: `translateX(calc(${Math.max(0, group.indexOf(actif as PaletteScope))} * (100% + 0.25rem)))`,
        }}
      />
      {group.map((k, i) => (
        <button
          key={k}
          type="button"
          role="tab"
          aria-selected={actif === k}
          onClick={() => {
            if (actif === k) return;
            setVise(k);
            onPick(k);
          }}
          className={`relative min-w-0 flex-1 truncate rounded-lg py-1.5 font-karla text-[12px] font-bold transition-colors duration-300 group ${
            actif === k ? "text-white" : "text-white/40 hover:text-white/75"
          }`}
        >
          {/* Le libellé actif grossit d'un cheveu en s'allumant. */}
          <span
            className={`inline-block transition-transform duration-300 ${
              actif === k ? "scale-105" : "scale-100"
            } group-active:scale-95`}
          >
            {labels[i]}
          </span>
        </button>
      ))}
    </div>
  );
});

export default function BannerStudio({
  open,
  onClose,
  animes,
  value,
  auto,
  identity,
  onApply,
  onDraft,
  bridge,
  onMini,
  entries = [],
  earned = null,
}: Props) {
  const { t } = useTranslation();
  const accent = useAccent();

  const [draft, setDraft] = useState<Dressing>(() => value ?? emptyDressing());
  const [scope, setScope] = useState<PaletteScope | null>(null);
  const [query, setQuery] = useState("");
  /* Le champ suit la frappe tout de suite ; le menu, lui, se recalcule en
     différé et ne retarde plus la touche suivante. */
  const listQuery = useDeferredValue(query);
  const [cursor, setCursor] = useState(0);
  /* L'onglet VISÉ, pour la pastille : elle glisse au clic, pendant que le
     contenu du nouvel onglet se prépare en arrière-plan (`startTransition`). */
  /* L'onglet VISÉ (la pastille qui glisse au clic) vit dans <ScopeTabs> : le
     tenir ici redessinait tout le studio pour déplacer une pastille. */
  /** Le menu VISÉ depuis la barre du bas : le liseré y va tout de suite. */
  const [barVise, setBarVise] = useState<PaletteScope | null>(null);
  /* LA LIGNE DU CURSEUR NE S'ALLUME QU'AU CLAVIER. Le curseur vaut 0 par
     défaut, et la souris ne le déplace plus (le survol est en CSS) : la
     première ligne restait allumée comme si on la survolait (15/10/2026). Les
     flèches l'allument, le premier mouvement de souris l'éteint. */
  const [clavier, setClavier] = useState(false);
  /** L'anime dans lequel la palette cherche. */
  const [animeId, setAnimeId] = useState<number | null>(null);
  const [art, setArt] = useState<BannerOption[]>([]);
  const [themes, setThemes] = useState<ThemeRow[]>([]);
  /** Le catalogue des cadres, chargé à la première ouverture de l'onglet. */
  const [frames, setFrames] = useState<FrameCollection[] | null>(null);
  /** Tri de la grille des cadres (cf. FRAME_SORTS), et le menu qui le choisit. */
  const [frameSort, setFrameSort] = useState<FrameSort>("recent");
  /** Le filtre de rareté du menu Badges (le tri, lui, est fixe : les plus rares d'abord). */
  const [badgeRarity, setBadgeRarity] = useState<"all" | Rarity>("all");
  const [frameSortOpen, setFrameSortOpen] = useState(false);
  /** Le tirage du tri « au hasard » : rechoisir ce tri relance la donne. */
  const [frameSeed, setFrameSeed] = useState(1);
  const frameSortRef = useRef<HTMLDivElement | null>(null);
  const touch = useTouchUI();
  useEffect(() => {
    if (!frameSortOpen || touch) return;
    const close = (e: PointerEvent) => {
      if (!frameSortRef.current?.contains(e.target as Node)) setFrameSortOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [frameSortOpen, touch]);
  /* TELEPHONE ET TABLETTE EN HAUTEUR : le menu occupe la moitie basse. Sa
     poignee (appui, ou glisser vers le haut / le bas) l'agrandit par-dessus le
     profil. Le clavier le fait monter de lui-meme, au-dessus des touches. */
  const [menuTall, setMenuTall] = useState(false);
  const gripFrom = useRef<number | null>(null);
  const gripDrag = useRef(-1e4);
  const menuBox = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!touch || !vv) return;
    const fit = () => {
      const covered = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      const kb = covered > 80 && vv.scale < 1.05 && menuBox.current?.contains(document.activeElement) ? covered : 0;
      menuBox.current?.style.setProperty("--as-studio-kb", `${kb}px`);
      menuBox.current?.toggleAttribute("data-kb", kb > 0);
    };
    vv.addEventListener("resize", fit);
    vv.addEventListener("scroll", fit);
    return () => {
      vv.removeEventListener("resize", fit);
      vv.removeEventListener("scroll", fit);
    };
  }, [touch]);
  /** Cases par ligne : moins = plus grandes. */
  const [frameCols, setFrameCols] = useState(4);
  /* LES CADRES SE MONTENT PAR LOTS. 688 cases d'un coup figeaient l'onglet
     au clic ; on monte un écran, puis le reste par paquets dans les temps
     morts (transition : un clic ou une frappe passe devant). */
  const FRAME_FIRST = 48;
  const [frameBudget, setFrameBudget] = useState(FRAME_FIRST);
  /* Remis à zéro PENDANT le rendu : dans un effet, quitter Cadres rendait tout
     le menu d'arrivée une seconde fois. */
  const frameKey = `${scope}|${query}|${frameSort}|${frameSeed}`;
  const [frameKeySeen, setFrameKeySeen] = useState(frameKey);
  if (frameKey !== frameKeySeen) {
    setFrameKeySeen(frameKey);
    setFrameBudget(FRAME_FIRST);
  }
  /* Le lot suivant à l'APPROCHE du bas (21/11/2026) : montés d'office dans les
     temps morts, les 688 cadres finissaient tous dans la page. */
  const moreFrames = useCallback(() => startTransition(() => setFrameBudget((b) => b + 96)), []);
  /** La densité du menu Badges, au bouton de la galerie : 1 = un par ligne
      (en liste), 2 = 3, 3 = 5. */
  const [badgeDens, setBadgeDens] = useState<Densite>(2);
  const badgeCols = badgeDens === 1 ? 1 : badgeDens === 2 ? 3 : 5;
  const [loading, setLoading] = useState(false);
  const search = useRef<HTMLInputElement | null>(null);
  /* Une palette rouverte ne doit pas resservir la liste de l'anime précédent
     pendant que la nouvelle charge — d'où le cache, par anime, pour la durée de
     l'écran seulement. */
  const artCache = useRef(new Map<number, BannerOption[]>());
  /* La galerie du profil d'un anime, partagée entre l'ouverture et le
     préchargement au survol : une requête en vol n'est pas relancée. Un échec
     se range comme « rien », sinon la planche attendrait indéfiniment une
     réponse qui ne viendra pas. */
  const artEnVol = useRef(new Map<number, Promise<BannerOption[]>>());
  const profileArt = (id: number): Promise<BannerOption[]> => {
    const hit = artCache.current.get(id);
    if (hit) return Promise.resolve(hit);
    const vol = artEnVol.current.get(id);
    if (vol) return vol;
    const p = fetch(`/api/v2/profile-banner?anime=${id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => (Array.isArray(json?.options) ? (json.options as BannerOption[]) : []))
      .catch(() => [] as BannerOption[])
      .then((options) => {
        artCache.current.set(id, options);
        artEnVol.current.delete(id);
        return options;
      });
    artEnVol.current.set(id, p);
    return p;
  };
  /* Le nombre d'illustrations de chaque animé déjà ouvert, une fois toutes ses
     sources arrivées — par onglet (`image:123`, `banner:123`) : on ne le sait
     qu'après l'avoir ouvert une fois. Sonder toute la liste d'avance coûterait
     une requête par anime et par source. Zéro grise la ligne. */
  const artCompte = useRef(new Map<string, number>());
  /* Ce que la grille de l'animé ouvert tient CACHÉ (sous le fondu), écrit par
     le mémo des sections : la file de préchargement le lit après le rendu. */
  const aPrecharger = useRef<{ id: number | null; urls: string[] }>({ id: null, urls: [] });
  const themeCache = useRef(new Map<number, ThemeRow[]>());
  /** Pochette par slug (« OP1 » → URL Deezer, ou null), par anime. */
  const [coverState, setCoverState] = useState<{ id: number | null; covers: Record<string, string | null> }>({
    id: null,
    covers: {},
  });
  const coverCache = useRef(new Map<number, Record<string, string | null>>());
  const musicStore = useRef<MusicStore | null>(null);
  /* Relu une fois, au premier usage (le rendu serveur n'a pas de stockage). */
  const store = () => {
    if (!musicStore.current) {
      musicStore.current = readMusicStore();
      for (const [k, v] of Object.entries(musicStore.current)) {
        if (v.t && !themeCache.current.has(+k)) themeCache.current.set(+k, v.t);
        if (v.c && !coverCache.current.has(+k)) coverCache.current.set(+k, v.c);
      }
    }
    return musicStore.current;
  };
  const persistTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const remember = useCallback((id: number, part: { t?: ThemeRow[]; c?: Record<string, string | null> }) => {
    if (part.t) themeCache.current.set(id, part.t);
    if (part.c) coverCache.current.set(id, part.c);
    /* « AUCUN GÉNÉRIQUE » NE SE GARDE PAS SEPT JOURS (24/10/2026, Luc) :
       Cyberpunk: Edgerunners 2, ouvert le jour de sa sortie, avant
       qu'AnimeThemes n'ajoute ses trois thèmes, restait vide une semaine dans
       ce navigateur. Un vide reste en mémoire pour la session, jamais dans le
       stockage. */
    if (part.t && !part.t.length) return;
    const st = store();
    st[id] = { ...st[id], ...part, at: Date.now() };
    if (persistTimer.current) clearTimeout(persistTimer.current);
    persistTimer.current = setTimeout(() => writeMusicStore(st), 800);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /* Les génériques d'un anime, une seule requête en vol par anime. La réponse
     porte aussi les pochettes quand /api/v2/theme-covers a déjà fini cet anime
     (`coversDone`) : on les range, et la seconde requête n'a pas lieu. */
  const themesInflight = useRef(new Map<number, Promise<ThemeRow[]>>());
  /* LES OP/ED SANS ATTENDRE (18/10/2026). AnimeThemes répond vite, AnisongDB
     plus lentement (une recherche Deezer par musique) : la liste partielle
     s'affiche dès la première réponse, et les autres musiques arrivent à la
     place gardée pour elles. MÉMOIRE SEULEMENT : jamais dans `themeCache` (le
     nombre de la ligne d'anime le lit) ni dans le stockage. */
  const themeBase = useRef(new Map<number, ThemeRow[]>());
  /** Le générique dont `url` est la vidéo : un fond « oped » ne garde que
      l'URL, et c'est son slug (OP1, ED2) et son titre qu'on veut lire. */
  const themeOf = useCallback((url: string | null | undefined): ThemeRow | null => {
    if (!url) return null;
    for (const m of [themeCache.current, themeBase.current])
      for (const list of m.values())
        for (const th of list) if (th.videoNc?.url === url || th.video?.url === url) return th;
    return null;
  }, []);
  const [baseTick, setBaseTick] = useState(0);
  const loadThemes = useCallback((id: number): Promise<ThemeRow[]> => {
    store();
    const hit = themeCache.current.get(id);
    if (hit) return Promise.resolve(hit);
    const going = themesInflight.current.get(id);
    if (going) return going;
    /* Les inserts (et les OP/ED qu'AnimeThemes n'a pas) viennent d'AnisongDB,
       en parallèle (18/10/2026). Strict par identifiant et dédoublonné côté
       serveur ; ici, un OP/ED déjà donné par AnimeThemes n'est pas repris. */
    /* `?v=` : à monter avec la forme de la réponse. Sans lui, le navigateur
       resservait la v1 (24 h de max-age), sans pochettes ni tri (18/10/2026). */
    /* `null` = panne ou réponse partielle : la liste s'affiche sans elles,
       mais N'EST PAS gardée — sinon une seule panne (ou un serveur en train de
       recompiler) effaçait ces musiques pour sept jours (18/10/2026). */
    const extra = fetch(`/api/v2/anisongs/${id}?v=7`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => (Array.isArray(json?.songs) && !json.partial ? (json.songs as ThemeRow[]) : null))
      .catch(() => null);
    const main = fetch(`/api/v2/themes/${id}?v=4`).then((r) => (r.ok ? r.json() : null));
    main
      .then((json) => {
        if (!Array.isArray(json?.themes) || themeCache.current.has(id)) return;
        themeBase.current.set(id, json.themes);
        setBaseTick((n) => n + 1);
      })
      .catch(() => {});
    const p = Promise.all([main, extra])
      .then(([json, more]) => {
        themeBase.current.delete(id);
        /* Une panne n'est pas « aucun générique » : rien n'est retenu. */
        if (!json) return [] as ThemeRow[];
        const base: ThemeRow[] = Array.isArray(json.themes) ? json.themes : [];
        const have = new Set(base.map((x) => x.slug.toUpperCase()));
        const list = [...base, ...(more ?? []).filter((x) => !have.has(x.slug.toUpperCase()))];
        if (more === null) {
          /* En mémoire pour l'affichage, jamais dans le stockage. */
          themeCache.current.set(id, list);
          return list;
        }
        if (json.coversDone && json.covers) remember(id, { t: list, c: json.covers });
        else remember(id, { t: list });
        return list;
      })
      .catch(() => [] as ThemeRow[])
      .finally(() => themesInflight.current.delete(id));
    themesInflight.current.set(id, p);
    return p;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remember]);
  /* L'anime dont on liste les musiques, tel qu'on l'AFFICHE. Il ne vient pas
     toujours de `animes` : le sélecteur de saison peut mener sur une saison que
     l'utilisateur n'a pas dans sa liste, et cette saison a quand même une
     affiche et un titre à montrer. */
  const [meta, setMeta] = useState<StudioAnime | null>(null);
  const metaCache = useRef(new Map<number, StudioAnime>());
  /** Les autres saisons de la même franchise, pour le menu déroulant. */

  /* L'écoute, dans le menu Musique. Elle ne sert qu'à choisir : le lecteur vit
     avec le menu et s'arrête en même temps que lui, puisqu'il en est retiré du
     DOM. On écoute ce que le profil jouera : le fichier d'AnimeThemes (90 s),
     ou la vidéo YouTube quand la musique en a une (version complète, lien
     collé, bande-annonce) — d'où un type commun aux deux lecteurs. */
  const preview = useRef<MusicMedia | null>(null);
  /** La version complète qu'on a quittée pour la version TV, par fichier :
      revenir à « Complète » la retrouve, même collée à la main. */
  const [fullFor, setFullFor] = useState<Record<string, string>>({});
  /** Le champ « lien YouTube » du pied : ouvert ou non, et ce qu'on y tape. */
  const [ytLink, setYtLink] = useState<string | null>(null);
  const [ytBad, setYtBad] = useState(false);
  /* LES VIDÉOS AJOUTÉES À LA MAIN (21/10/2026, demande de Luc) : chaque lien
     YouTube collé dans Vidéo ou Génériques rejoint une section à lui, pour y
     revenir sans le recoller. Gardées dans CE navigateur — c'est une
     commodité du studio ; le fond choisi, lui, part avec le profil. */
  const [customVideos, setCustomVideos] = useState<CustomVideo[]>([]);
  useEffect(() => setCustomVideos(readCustomVideos()), []);
  const saveCustomVideos = useCallback((next: (l: CustomVideo[]) => CustomVideo[]) => {
    setCustomVideos((l) => {
      const out = next(l).slice(0, CUSTOM_MAX);
      try {
        localStorage.setItem(CUSTOM_KEY, JSON.stringify(out));
      } catch {
        /* stockage refusé : la liste vit le temps de la session */
      }
      return out;
    });
  }, []);
  const [presets, setPresets] = useState<Presets>({ music: [], video: [] });
  /* LE PRESET CLIQUÉ, et non celui qui se trouve égal au choix (21/10/2026) :
     reprendre la bande-annonce dans la liste recochait son preset, et deux
     presets d'une même vidéo se cochaient ensemble. Choisir une ligne qui
     n'est pas un preset l'oublie. */
  const [activePreset, setActivePreset] = useState<{ music: string | null; video: string | null }>({
    music: null,
    video: null,
  });
  useEffect(() => setPresets(readPresets()), []);
  const savePresets = useCallback((next: (p: Presets) => Presets) => {
    setPresets((p) => {
      const n = next(p);
      const out = { music: n.music.slice(0, PRESET_MAX), video: n.video.slice(0, PRESET_MAX) };
      try {
        localStorage.setItem(PRESET_KEY, JSON.stringify(out));
      } catch {
        /* stockage refusé : les presets vivent le temps de la session */
      }
      return out;
    });
  }, []);
  /* Les presets de générique gardés avant le champ `slug` : on charge les
     génériques de leur anime une fois, et on y écrit le slug trouvé. */
  useEffect(() => {
    const missing = presets.video.filter(
      (p) => p.slug === undefined && !p.v.episode && !p.v.trailerId && p.v.url && p.v.animeId != null,
    );
    for (const id of new Set(missing.map((p) => p.v.animeId as number)))
      loadThemes(id).then((list) =>
        /* Liste vide = panne possible : on ne fige rien, on retentera. */
        list.length === 0 ? undefined : savePresets((s) => ({
          ...s,
          video: s.video.map((x) =>
            x.slug === undefined && x.v.animeId === id
              ? { ...x, slug: list.find((th) => th.videoNc?.url === x.v.url || th.video?.url === x.v.url)?.slug ?? null }
              : x,
          ),
        })),
      );
  }, [presets.video, loadThemes, savePresets]);
  /* UN PRESET CLIQUÉ SE MODIFIE (21/10/2026, Luc) : bornes, fondu, lecteur
     d'un épisode, version TV ou complète — tout réglage fait ensuite s'écrit
     dans le preset. Passer à une AUTRE vidéo ou un autre morceau (lien collé,
     autre onglet…) l'oublie au lieu de l'écraser. */
  useEffect(() => {
    const id = activePreset.video;
    if (!id) return;
    const p = presets.video.find((x) => x.id === id);
    const cur = videoSnap(draft);
    if (p && sameSnap(cur, p.v)) return;
    const meme =
      p &&
      cur.kind === p.v.kind &&
      cur.url === p.v.url &&
      cur.trailerId === p.v.trailerId &&
      cur.animeId === p.v.animeId &&
      cur.episode?.n === p.v.episode?.n;
    if (meme) savePresets((s) => ({ ...s, video: s.video.map((x) => (x.id === id ? { ...x, v: cur } : x)) }));
    else setActivePreset((a) => ({ ...a, video: null }));
  }, [draft, activePreset.video, presets.video, savePresets]);
  useEffect(() => {
    const id = activePreset.music;
    if (!id) return;
    const p = presets.music.find((x) => x.id === id);
    const cur = draft.music;
    if (p && sameSnap(cur, p.music)) return;
    /* Le même morceau : même fichier, ou même vidéo quand il n'a que YouTube. */
    const meme = p && cur && (cur.url ? cur.url === p.music.url : cur.videoId === p.music.videoId);
    if (meme) savePresets((s) => ({ ...s, music: s.music.map((x) => (x.id === id ? { ...x, music: { ...cur } } : x)) }));
    else setActivePreset((a) => ({ ...a, music: null }));
  }, [draft.music, activePreset.music, presets.music, savePresets]);
  /* LA MUSIQUE PASSE AVANT LE SON DE LA VIDÉO (24/11/2026, Luc) : une bulle
     au-dessus du volume de la vidéo (SoundTip), CHAQUE fois qu'une vidéo a du
     son alors qu'une musique est choisie (même en pause) — plus la fenêtre
     centrée montrée une seule fois par navigateur. Fermée, elle ne revient
     que si la vidéo change ou si le son de la vidéo est recoupé puis remis. */
  const [soundTip, setSoundTip] = useState(false);
  const videoSounds =
    (draft.videoVolume ?? 0) > 0 &&
    (!!draft.trailerId || (isVideoKind(draft.kind) && !!draft.url) || (draft.kind === "video" && !!draft.episode));
  /* Seulement une vidéo qui A du son (24/11, Luc) : un fond du catalogue sans
     piste son (`audio: false`) n'a rien à céder à la musique. */
  const soundTipKey =
    open && videoSounds && draft.music && !(isVideoKind(draft.kind) && isFondMuet(draft.url)) ? `${draft.trailerId}|${draft.url}|${draft.episode?.n}|${draft.episode?.server}` : null;
  const soundTipFor = useRef<string | null>(null);
  const closeSoundTip = useCallback(() => setSoundTip(false), []);
  useEffect(() => {
    if (!soundTipKey) {
      soundTipFor.current = null;
      setSoundTip(false);
      return;
    }
    if (soundTipFor.current === soundTipKey || soundTipNever()) return;
    soundTipFor.current = soundTipKey;
    setSoundTip(true);
  }, [soundTipKey]);
  /** Le mode édition de « Mes presets » : renommer, supprimer. */
  const [presetEdit, setPresetEdit] = useState(false);
  /* Ouverte ou repliée, « Mes presets » le reste d'une visite à l'autre. */
  const [presetsOpen, setPresetsOpen] = useState(true);
  useEffect(() => {
    try {
      setPresetsOpen(localStorage.getItem(PRESET_KEY + "-open") !== "0");
    } catch {
      /* stockage refusé : ouverte */
    }
  }, []);
  const togglePresets = useCallback(() => {
    setPresetsOpen((o) => {
      try {
        localStorage.setItem(PRESET_KEY + "-open", o ? "0" : "1");
      } catch {
        /* stockage refusé : le choix vit le temps de la session */
      }
      return !o;
    });
  }, []);
  /** Le lecteur de musique posé SUR la barre du bas, à la place des menus —
      comme le rail de la vidéo (`barVideo`). */
  const [barMusic, setBarMusic] = useState(false);
  /** La case YouTube a déjà joué ce morceau : elle reste là, même en pause. */
  const [ytShown, setYtShown] = useState(false);
  useEffect(() => setYtShown(false), [draft.music?.videoId, draft.music?.url]);
  /* La copie de la barre reste montée le temps qu'elle sorte (500 ms), puis
     disparaît : deux lecteurs montés, et le champ du lien (autoFocus)
     prenait le focus dans celui qu'on ne voit pas. */
  const [barMusicMounted, setBarMusicMounted] = useState(false);
  /** La hauteur du lecteur au pied du menu : la place qu'il prend à la liste. */
  const [footH, setFootH] = useState(0);
  const footEl = useRef<HTMLDivElement | null>(null);
  const barLayerEl = useRef<HTMLDivElement | null>(null);
  const menusEl = useRef<HTMLDivElement | null>(null);
  const firstBarMusic = useRef(true);
  /* La hauteur de la barre du bas : le lecteur au pied du menu prend la même,
     et son bord haut tombe pile au niveau de celui de la barre (les deux
     bas sont déjà calés à 22 px). */
  const [barH, setBarH] = useState(0);
  useEffect(() => {
    const box = menusEl.current?.parentElement;
    if (!open || !box) return;
    const ro = new ResizeObserver(() => setBarH(Math.round(box.getBoundingClientRect().height)));
    ro.observe(box);
    return () => ro.disconnect();
  }, [open, scope]);
  /* LA LISTE ATTEND LA FIN DU GLISSEMENT (03/11/2026, Luc : « dans un menu
     un peu lourd comme musique ou vidéo, l'animation est beaucoup plus
     longue »). Monter des dizaines de lignes à pochettes bloque le fil
     principal pendant que le cadre recule : le menu (0,45 s) et la barre
     (0,5 s + 0,08 s) part en retard et saccade. Le squelette, presque gratuit,
     tient la place jusque-là ; changer d'onglet ensuite n'attend plus. */
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!open) {
      setSettled(false);
      return;
    }
    const id = setTimeout(() => setSettled(true), 600);
    return () => clearTimeout(id);
  }, [open]);
  /*
   * LE LECTEUR PASSE D'UNE FENÊTRE À L'AUTRE, D'UN SEUL TENANT (16/10/2026).
   *
   * Le menu et la barre sont sur la même ligne ; le lecteur est un seul objet
   * qui file vers la gauche (retour au menu) ou vers la droite (pose sur la
   * barre), vu à travers deux fenêtres. Ses deux copies doivent donc être à
   * la MÊME abscisse à chaque image. En CSS, chacune parcourait sa propre
   * largeur (1 370 px pour la barre, 440 pour le menu) dans le même temps :
   * deux vitesses, et on voyait le lecteur en double, les menus à la traîne.
   *
   * Ici une seule course `o` (la couche de la barre, de 0 à −largeur) ; les
   * menus la suivent bord à bord, et la copie du menu suit le BORD DROIT de
   * celle de la barre : elle arrive à son pied à l'instant exact où la
   * dernière parcelle de la barre en sort, et inversement. Aligner les bords
   * gauches ne suffisait pas : la copie de la barre est trois fois plus large,
   * son volume restait sur la barre quand le menu avait fini (16/10/2026).
   */
  useBeforePaint(() => {
    if (firstBarMusic.current) {
      firstBarMusic.current = false;
      return;
    }
    const layer = barLayerEl.current;
    const menus = menusEl.current;
    const foot = footEl.current;
    const box = layer?.parentElement;
    if (!layer || !menus || !box) return;
    const W = box.getBoundingClientRect().width;
    const panel = foot?.parentElement;
    const N = 40;
    const at = (k: number) => {
      const e = dockEase(k / N);
      return barMusic ? -W * (1 - e) : -W * e;
    };
    const frames = (f: (o: number) => number) =>
      Array.from({ length: N + 1 }, (_, k) => ({ transform: `translateX(${f(at(k)).toFixed(1)}px)` }));
    const opts: KeyframeAnimationOptions = { duration: 500, easing: "linear", fill: "backwards" };
    slidingRef.current = true;
    const glisse = layer.animate(frames((o) => o), opts);
    glisse.onfinish = glisse.oncancel = () => {
      slidingRef.current = false;
    };
    menus.animate(frames((o) => o + W), opts);
    if (foot && panel) foot.animate(frames((o) => o + W), opts);
  }, [barMusic]);
  /* La liste rend sa place au lecteur en même temps qu'il part, mais ne la
     reprend qu'une fois qu'il est revenu : avant, le bas de la liste se
     vidait d'un coup puis le lecteur arrivait sur du vide. */
  const [footSpace, setFootSpace] = useState(true);
  useEffect(() => {
    if (barMusic) {
      setFootSpace(false);
      return;
    }
    const id = window.setTimeout(() => setFootSpace(true), 500);
    return () => window.clearTimeout(id);
  }, [barMusic]);
  useEffect(() => {
    if (barMusic) {
      setBarMusicMounted(true);
      return;
    }
    const id = window.setTimeout(() => setBarMusicMounted(false), 520);
    return () => window.clearTimeout(id);
  }, [barMusic]);
  /* LA LARGEUR DE LA CARTE, MESURÉE (18/10/2026). Des requêtes de conteneur
     CSS le faisaient, mais `container-type` rend le conteneur référent des
     éléments `fixed` : le curseur du volume (HoverVolume) se plaçait mal. Un
     ResizeObserver pose `data-size` (xs < 250 px, sm < 310, lg ≥ 500), lu par
     globals.css. Une instance par copie de la carte (menu, barre). */
  const mfObs = useRef(new WeakMap<HTMLElement, ResizeObserver>());
  const mfSize = useCallback((el: HTMLDivElement | null) => {
    if (!el || mfObs.current.has(el) || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => {
      const w = e.contentRect.width;
      el.dataset.size = w < 250 ? "xs" : w < 310 ? "sm" : w >= 500 ? "lg" : "md";
    });
    ro.observe(el);
    mfObs.current.set(el, ro);
  }, []);
  const [playing, setPlaying] = useState(false);
  /* LE MENU PASSE AVANT LE RAIL (18/10/2026). Changer de menu se prépare en
     transition (rendu lourd : 686 animés, 688 cadres) ; or pendant une lecture
     la position du morceau ET celle de la vidéo de fond s'écrivent ici dix fois
     par seconde, en mises à jour urgentes. Chacune interrompait la transition,
     qui repartait de zéro et ne finissait jamais : l'onglet changeait, le menu
     restait sur l'ancien (« le mur d'animés reste sur les images »). Le temps
     qu'un menu se prépare, les rails ne s'écrivent plus. */
  /* `startTransition` NU, et non `useTransition` (23/10/2026) : ce dernier
     passe `isPending` à vrai par un rendu URGENT de tout le studio au moment
     du clic — 50 à 70 ms où la pastille de l'onglet restait figée, à
     redessiner les ~700 lignes de la liste qu'on quitte. On ne s'en servait
     que pour cette ref : elle est tenue à la main, vraie du clic jusqu'au
     rendu du nouveau menu (effet sur `scope`), avec un filet de 2 s. */
  const menuPendingRef = useRef(false);
  const menuPendingTimer = useRef<number | undefined>(undefined);
  const startMenu = useCallback((fn: () => void) => {
    menuPendingRef.current = true;
    // Un seul filet à la fois : celui d'un clic précédent coupait le suivant.
    window.clearTimeout(menuPendingTimer.current);
    menuPendingTimer.current = window.setTimeout(() => (menuPendingRef.current = false), 2000);
    startTransition(fn);
  }, []);
  /* PENDANT QUE LA CARTE GLISSE (pied du menu ↔ barre, 500 ms), les rails ne
     s'écrivent plus non plus : chaque position rendait tout le studio, et ses
     deux copies de la carte, au milieu de l'animation — elle saccadait
     (21/10/2026). La position reprend à l'arrivée. */
  const slidingRef = useRef(false);
  const [at, setAtNow] = useState(0);
  const setAt = useCallback((v: number) => {
    if (!menuPendingRef.current && !slidingRef.current) setAtNow(v);
  }, []);
  const [len, setLen] = useState(0);
  /** Le fichier a repris la main sur la lecture — on attend des données. */
  const [buffering, setBuffering] = useState(false);
  /**
   * Le volume de l'ESSAI seulement — le profil garde le sien, les deux ne sont
   * pas liés. Il part du niveau des bandes-annonces au survol : c'est du son
   * qu'on n'a pas vraiment demandé, il doit s'entendre comme une ambiance et
   * non comme une annonce.
   */
  const [vol, setVol] = useState(PREVIEW_DEFAULT_VOLUME);
  /* LE VOLUME DE LA MUSIQUE EST CELUI DU PROFIL (21/10/2026, Luc) : coupé ou
     baissé sur le profil, il l'est ici, et l'inverse (lib/profile/playback). */
  const volRead = useRef(false);
  useEffect(() => {
    const v = readProfileVolume();
    if (v != null) setVol(v);
    volRead.current = true;
  }, []);
  useEffect(() => {
    if (volRead.current) writeProfileVolume(vol);
  }, [vol]);
  const lastVol = useRef(PREVIEW_DEFAULT_VOLUME);
  /** Le dernier son de vidéo audible, rendu quand on la remet. */
  const lastVideoVol = useRef(DEFAULT_VIDEO_VOLUME);
  /* Cliquer une piste doit la faire entendre — mais la source ne change qu'au
     rendu suivant, d'où le drapeau plutôt qu'un `play()` immédiat sur l'ancien
     fichier. */
  const [wantPlay, setWantPlay] = useState(false);
  /* LA MUSIQUE QUI JOUAIT SUR LE PROFIL JOUE ICI (22/10/2026, Luc), depuis
     le début ; en pause sur le profil, elle reste en pause. */
  /* EN SORTANT : une musique changée et enregistrée repart (`exitPlay`, posé
     par `finish`) ; sinon le choix du visiteur reste celui de la case. */

  /* La case en bas à droite suit le cadre en CSS (`.as-scene-follow`) ;
     montée après le départ du recul, elle rattrape le temps perdu (mesuré au
     CDP le 22/10/2026 : ~90 ms de retard, visibles tout le recul). */
  const aboveFooter = useAboveFooter();
  const catchUp = useCallback((el: HTMLDivElement | null) => {
    /* Elle reste aussi au-dessus du pied de page (05/11/2026, Luc). */
    aboveFooter(el);
    if (!el) return;
    const html = document.documentElement;
    const at = Number(html.dataset.sceneShrunkAt);
    if (!(at > 0) || !html.classList.contains("as-scene-shrunk") || html.classList.contains("as-scene-docked")) return;
    const late = performance.now() - at;
    if (late > 0 && late < 500) el.style.setProperty("--as-follow-late", `${-Math.round(late)}ms`);
  }, [aboveFooter]);
  const exitPlay = useRef<boolean | null>(null);
  useEffect(() => {
    if (!open) return;
    exitPlay.current = null;
    /* REPART DU DÉBUT à chaque passage profil ↔ studio (22/10/2026, Luc) :
       la musique depuis sa borne de départ, le fond vidéo aussi. */
    /* SAUF EN PAUSE (22/10/2026, Luc) : une vidéo arrêtée garde son image —
       ramenée au début, elle montrait un écran noir à 0:00. */
    if (!bgPausedRef.current) remote.current?.seek(value?.videoFrom ?? 0);
    if (profileMusicNow().playing && value?.music) setWantPlay(true);
    return () => {
      /* Seule une musique NOUVELLE réécrit le choix (elle repart). Sortir du
         studio avec la musique arrêtée ne vaut PAS pause (24/11/2026, Luc) :
         le studio ne la lance que si elle jouait sur le profil, donc un profil
         qui ne démarrait pas enregistrait « pas de lecture auto » à chaque
         passage, pour toujours. Comme le fond vidéo : seule une pause donnée
         sur la case du profil est retenue. */
      if (exitPlay.current) rememberAutoplay(true);
      /* Le retour au début en sortant est fait par le fond lui-même
         (PlateBackground) : ici la télécommande est déjà reprise. */
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- à l'ouverture et à la fermeture
  }, [open]);

  /* ── La bande-annonce ────────────────────────────────────────────────────
     Elle se découpe comme un morceau, et sur le MÊME aperçu : ce qui joue en
     fond de l'écran est déjà la vidéo, il n'y a donc pas de second lecteur à
     monter — le pied du panneau ne fait que la piloter (PlateBackground rend
     la télécommande, et rapporte la position que le lecteur annonce). */
  const ownRemote = useRef<TrailerRemote | null>(null);
  const remote = bridge?.remote ?? ownRemote;
  const [vAt, setVAt] = useState(0);
  const [vLen, setVLen] = useState(0);
  const [vPlaying, setVPlaying] = useState(false);
  const onVideoProgress = useCallback(
    (at: number, duration: number, playing: boolean) => {
      /* Voir `menuPending` et `slidingRef` : la position suivante arrive dans
         un instant. */
      if (menuPendingRef.current || slidingRef.current) return;
      setVAt(railTime(at));
      setVLen(duration);
      setVPlaying(playing);
    },
    [],
  );
  /* LA PAUSE ET LE MUET DU PROFIL VALENT ICI (21/10/2026, Luc) : un fond mis
     en pause ou coupé sur le profil le reste dans le menu d'édition, et
     inversement (lib/profile/playback). */
  const [bgPaused, setBgPaused] = useBgPaused();
  const bgPausedRef = useRef(bgPaused);
  bgPausedRef.current = bgPaused;
  const [bgMuted, setBgMuted] = useBgMuted();
  /** Lecture / pause du fond, par l'état partagé que le fond écoute. */
  const toggleVideo = () => {
    if (vPlaying) setBgPaused(true);
    else {
      setBgPaused(false);
      remote.current?.play();
    }
  };
  /* UNE AUTRE VIDÉO REPART DE ZÉRO (21/10/2026, Luc) : le rail gardait la
     position de la précédente (0:15) le temps que la nouvelle se charge, et
     on croyait qu'elle commençait au même endroit. Même chose pour la
     musique. */
  const videoIdentity = `${draft.kind}|${draft.url}|${draft.trailerId}|${draft.animeId}|${draft.episode?.n}|${draft.episode?.server}`;
  const firstVideo = useRef(true);
  useEffect(() => {
    setVAt(0);
    setVLen(0);
    setVPlaying(false);
    /* CHOISIR UN FOND, C'EST VOULOIR LE VOIR (24/10/2026, Luc) : une pause
       gardée du profil (`bg-paused`) figeait chaque fond essayé au studio —
       « les vidéos ne se jouent pas ». À l'ouverture la pause tient ; un
       autre fond choisi la lève (le muet, lui, reste). */
    if (firstVideo.current) firstVideo.current = false;
    else if (bgPausedRef.current) setBgPaused(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- au changement de vidéo seulement
  }, [videoIdentity]);
  const musicIdentity = `${draft.music?.url}|${draft.music?.videoId}`;
  useEffect(() => {
    setAtNow(0);
    setLen(0);
  }, [musicIdentity]);
  useEffect(() => {
    if (!bridge) return;
    bridge.progress.current = onVideoProgress;
    return () => {
      bridge.progress.current = null;
    };
  }, [bridge, onVideoProgress]);

  /** Réduit : le profil reprend sa taille, il ne reste qu'une pilule. */
  const [mini, setMini] = useState(false);
  const miniOut = useRef(onMini);
  miniOut.current = onMini;
  useEffect(() => {
    if (open) miniOut.current?.(mini);
  }, [open, mini]);

  /* Rouvrir repart de ce que le profil porte VRAIMENT, pas d'un brouillon
     abandonné la fois d'avant. */
  useEffect(() => {
    if (!open) return;
    setDraft(value ?? emptyDressing());
    /* Le menu de gauche est ouvert d'entrée — il l'est toujours — sur le
       dernier choisi, et sur Image la toute première fois. */
    setScope(readLastScope());
    setPick(null);
    setMini(false);
    setQuery("");
    setAnimeId(value?.animeId ?? animes[0]?.mediaId ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (animeId == null && animes.length) setAnimeId(animes[0].mediaId);
  }, [animes, animeId]);

  /* La page montre le brouillon : elle le reçoit à chaque changement. Plus de
     verrou de défilement — le profil sous le dock EST l'aperçu, on le parcourt. */
  const draftOut = useRef(onDraft);
  draftOut.current = onDraft;
  useEffect(() => {
    if (open) draftOut.current?.(draft);
  }, [open, draft]);

  const currentAnime = animes.find((a) => a.mediaId === animeId) ?? null;

  /* « chainsawman » doit trouver « Chainsaw Man » : on compare sans espaces ni
     ponctuation, sinon un titre en deux mots ne se tape qu'avec son espace. */
  const fold = (s: string) =>
    s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]/g, "");
  /* LE FILTRE DES TITRES, COMME LA BARRE DE RECHERCHE DU SITE (24/10/2026,
     Luc) : chaque mot tapé doit COMMENCER un mot du titre. Comparer les titres
     sans espaces faisait trouver « Insomniacs After School » à « saf »
     (insomniac-SAF-terschool). « chainsawman » collé trouve toujours
     « Chainsaw Man » : le titre replié COMMENCE par la frappe repliée. */
  const words = (s: string) =>
    s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/).filter(Boolean);
  const titleMatch = (title: string, q: string) => {
    const qw = words(q);
    if (!qw.length) return true;
    const tw = words(title);
    return qw.every((w) => tw.some((t) => t.startsWith(w))) || (fold(q).length >= 3 && fold(title).startsWith(fold(q)));
  };

  /* CHERCHER HORS DE SA LISTE (14/10/2026). Les onglets Image et Bannière ne
     proposaient que les animés de la liste : impossible de poser une
     illustration d'un titre qu'on n'a pas noté. Dès trois lettres, la frappe
     part aussi chez AniList — DEPUIS LE NAVIGATEUR, comme la page de
     recherche, donc sans invocation de fonction ni file d'attente du limiteur
     partagé du site. `vus` garde l'identité de chaque titre trouvé : la ligne
     ouverte doit survivre à une recherche qui ne la trouve plus. */
  const [found, setFound] = useState<StudioAnime[]>([]);
  const vus = useRef(new Map<number, StudioAnime>());
  useEffect(() => {
    const q = query.trim();
    if ((scope !== "image" && scope !== "banner" && scope !== "music" && scope !== "video" && scope !== "avatar") || fold(q).length < 3) {
      setFound([]);
      return;
    }
    let alive = true;
    /* AniList ET notre base (24/10/2026, Luc : « fais comme la barre de
       recherche ») : la recherche d'AniList rate les titres français et les
       synonymes, que notre table `anime` indexe (/api/v2/search, la même
       route que la barre du site). AniList d'abord, nos trouvailles ensuite,
       sans doublon. */
    type Found = Airing & {
      id: number;
      title?: { userPreferred?: string; english?: string; romaji?: string };
      coverImage?: { medium?: string; large?: string };
      trailer?: { id?: string; site?: string } | null;
      isAdult?: boolean;
    };
    const timer = setTimeout(() => {
      const ani = fetch("https://graphql.anilist.co/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: STUDIO_SEARCH, variables: { search: q } }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => (json?.data?.Page?.media ?? []) as Found[])
        .catch(() => [] as Found[]);
      const local = fetch(`/api/v2/search?q=${encodeURIComponent(q.replace(/\s+/g, " ").toLowerCase())}&limit=8`)
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => ((json?.results ?? []) as Found[]).filter((m) => m?.id && m.title && !m.isAdult))
        .catch(() => [] as Found[]);
      Promise.all([ani, local])
        .then(([a, l]) => {
          if (!alive) return;
          const seen = new Set(a.map((m) => m.id));
          const media = [...a, ...l.filter((m) => !seen.has(m.id))];
          const out = media.map((m) => {
            const a = airedOf(m);
            AIRED.set(m.id, a);
            return {
              mediaId: m.id,
              title: m.title?.userPreferred || m.title?.english || m.title?.romaji || `#${m.id}`,
              cover: m.coverImage?.medium ?? m.coverImage?.large ?? null,
              /* La bande-annonce d'un titre HORS de la liste : sans elle, le
                 menu Vidéo ne la proposait pas (21/10/2026). */
              trailer: m.trailer?.site === "youtube" ? m.trailer.id ?? null : null,
              ...a,
            };
          });
          for (const a of out) vus.current.set(a.mediaId, a);
          setFound(out);
        })
        .catch(() => alive && setFound([]));
    }, 350);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
    // `fold` est une fonction pure redéfinie à chaque rendu : hors dépendances.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, query]);

  /* Les comptes d'illustrations, par animé et par type, pour le sous-titre des
     lignes — en UNE requête pour toute la liste (cf. /api/v2/art-counts), puis
     une par recherche pour les titres qu'elle ajoute. Demandés DÈS L'OUVERTURE
     du studio, pas au passage sur l'onglet : la réponse est là quand on y
     arrive. Gardés au niveau du module, un studio rouvert les a d'emblée. */
  const [artTypes, setArtTypes] = useState(ART_TYPES);
  /* SEULEMENT DANS IMAGE ET BANNIÈRE (22/10/2026) : demandés à l'ouverture
     du studio, ces comptes partaient pour tout le monde — 20 appels pour une
     liste de 800, menu Vidéo compris, et chacun relançait le rendu des 800
     lignes. Maintenant : quand l'un des deux menus qui les affichent est
     ouvert, en lots STABLES (`stableBatches`, cache du bord), et un seul rendu
     à l'arrivée du dernier lot. */
  useEffect(() => {
    if (!open || (scope !== "banner" && scope !== "image")) return;
    const ids = [...animes, ...found]
      .map((a) => a.mediaId)
      .filter((id) => !ART_DEMANDES.has(id));
    if (!ids.length) return;
    for (const id of ids) ART_DEMANDES.add(id);
    // La route borne à 200 ids par appel.
    void Promise.all(
      stableBatches(ids, 200).map((lot) =>
        fetch(`/api/v2/art-counts?ids=${lot.join(",")}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((json) => (json?.counts ?? null) as typeof ART_TYPES | null)
          .catch(() => null),
      ),
    ).then((parts) => {
      const got = Object.assign({}, ...parts.filter(Boolean));
      if (!Object.keys(got).length) return;
      ART_TYPES = { ...ART_TYPES, ...got };
      setArtTypes(ART_TYPES);
    });
  }, [open, scope, animes, found]);

  /* L'anime OUVERT, dans les onglets qui se parcourent en deux écrans —
     Vidéo, Bannière et Image. `null` : on est encore devant la liste des
     animés. Un seul état pour les trois : un seul onglet est ouvert à la fois,
     et `openScope` le remet à zéro.

     POURQUOI DEUX ÉCRANS. La liste des animés d'abord, ses illustrations
     ensuite, comme partout ailleurs sur le site. L'onglet Bannière ne montrait
     que les illustrations d'UN anime — celui du profil — et rien ne permettait
     d'en atteindre un autre : la recherche filtrait des images qui n'ont pas de
     nom, donc elle ne trouvait rien. */
  const [pick, setPick] = useState<number | null>(null);
  /* L'accordéon des onglets Image et Bannière : la ligne de la liste qui est
     ouverte (voir `ouvert`), et sa galerie déroulée en entier ou non. */
  const [artRoot, setArtRoot] = useState<number | null>(null);
  const [artAll, setArtAll] = useState(false);
  /* Lue après le montage : le rendu serveur ne connaît pas le stockage. */
  const [densite, setDensite] = useState<Densite>(2);
  useEffect(() => setDensite(readDensite()), []);
  /* L'ACCORDÉON NE DOIT PAS FAIRE SAUTER LA COLONNE. Ouvrir un animé replie
     celui d'avant ; s'il était plus haut, tout ce qui suit remontait de la
     hauteur de sa galerie et la ligne cliquée filait hors de vue. On note où
     était la ligne au clic, et on recale le défilement après le rendu pour
     qu'elle — ou l'en-tête qui la remplace — reste sous le pointeur. */
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  /* Rouvrir le studio sur le même menu le rend à la même hauteur ; en changer
     repart du haut (lib/profile/scrollMemory.ts). */
  useScrollMemory(scrollerRef, open && !mini && scope ? scope : null);
  const anchor =useRef<{ key: string; top: number } | null>(null);
  const holdAnchor = useCallback((key: string) => {
    const el = scrollerRef.current?.querySelector<HTMLElement>(`[data-anchor="${key}"]`);
    anchor.current = el ? { key, top: el.getBoundingClientRect().top } : null;
  }, []);
  useBeforePaint(() => {
    const a = anchor.current;
    const box = scrollerRef.current;
    if (!a || !box) return;
    anchor.current = null;
    const el = box.querySelector<HTMLElement>(`[data-anchor="${a.key}"]`);
    if (el) box.scrollTop += el.getBoundingClientRect().top - a.top;
  });
  /* Musique y est depuis le 16/10/2026 : même accordéon que Image — la liste
     des animés (et la recherche AniList), un anime ouvert déplie ses
     génériques sous sa ligne. */
  /* Génériques aussi depuis le 21/10/2026 : le même accordéon que Vidéo, son
     voisin d'onglet — passer de l'un à l'autre perdait le cadre de l'anime ouvert. */
  const twoScreens =
    scope === "video" || scope === "oped" || scope === "banner" || scope === "image" || scope === "music";

  const listedAnime = twoScreens
    ? (meta?.mediaId === pick
        ? meta
        : animes.find((a) => a.mediaId === pick) ?? (pick != null ? vus.current.get(pick) : undefined)) ?? null
    : currentAnime;
  const listedAnimeId = twoScreens ? pick : listedAnime?.mediaId ?? animeId;

  /* ── Les épisodes du menu Vidéo (20/10/2026) ─────────────────────────────
     L'anime ouvert déplie ses épisodes sous sa ligne, comme Image ses
     illustrations. `null` en cache = la route a échoué. */
  const epCache = useRef(new Map<number, StudioEpisode[] | null>());
  const [epTick, setEpTick] = useState(0);
  /* Lancé au SURVOL d'une ligne, comme les illustrations (`prefetchArt`) :
     au clic, la liste est souvent déjà là. La requête est partagée
     (lib/profile/episodeStream), survol et clic n'en font qu'une. */
  const loadEpisodes = useCallback((id: number) => {
    if (epCache.current.has(id)) return;
    /* Un anime EN COURS demande la liste fraîche (cache court côté route) :
       l'épisode de la semaine doit y être. */
    fetchEpisodes(id, AIRED.get(id)?.airing ?? false)
      .then((list) => epCache.current.set(id, list))
      .catch(() => epCache.current.set(id, null))
      .finally(() => setEpTick((n) => n + 1));
  }, []);
  useEffect(() => {
    if (scope === "video" && pick != null) loadEpisodes(pick);
  }, [scope, pick, loadEpisodes]);
  /* Les épisodes parus de toute la liste, dès l'ouverture du menu Vidéo. */
  useEffect(() => {
    if (scope !== "video") return;
    void loadAired(
      animes.map((a) => a.mediaId),
      () => setEpTick((n) => n + 1),
    );
  }, [scope, animes]);
  /* Au survol, après 150 ms seulement, comme les illustrations : balayer la
     liste du pointeur ne doit pas coûter une invocation par ligne traversée
     (quota Fluid, 21/10/2026). */
  const epSurvol = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoverEpisodes = useCallback(
    (id: number | null) => {
      if (epSurvol.current) clearTimeout(epSurvol.current);
      epSurvol.current = id == null ? null : setTimeout(() => loadEpisodes(id), 150);
    },
    [loadEpisodes],
  );

  /* Les lecteurs qui ont l'épisode choisi, pour le menu de la barre. Le lecteur
     posé au clic n'est qu'une supposition (le dernier choisi) : s'il n'a pas
     l'épisode, le premier lecteur disponible le remplace. */
  const lastServer = useRef<string>(DEFAULT_SERVER_ID);
  const [epServers, setEpServers] = useState<{ key: string; ids: string[]; done: boolean } | null>(null);
  const epAnime = draft.kind === "video" && draft.episode ? draft.animeId : null;
  const epN = epAnime != null ? draft.episode?.n ?? null : null;
  useEffect(() => {
    if (epAnime == null || epN == null) return;
    const key = `${epAnime}:${epN}`;
    const ac = new AbortController();
    setEpServers({ key, ids: [], done: false });
    /* Le menu se remplit lecteur par lecteur. Le lecteur supposé est remplacé
       DÈS qu'on le sait sans l'épisode et qu'un autre l'a — pas à la fin des
       sept sondes. */
    void availableServers(
      epAnime,
      epN,
      (ids, failed, done) => {
        setEpServers({ key, ids, done });
        setDraft((d) => {
          const e = d.episode;
          if (!e || d.animeId !== epAnime || e.n !== epN || !ids.length || ids.includes(e.server)) return d;
          if (!failed.has(e.server) && !done) return d;
          const server = ids.includes(lastServer.current) ? lastServer.current : ids[0];
          return { ...d, episode: { ...e, server } };
        });
      },
      ac.signal,
    ).catch(() => {
      if (!ac.signal.aborted) setEpServers({ key, ids: [], done: true });
    });
    return () => ac.abort();
  }, [epAnime, epN]);

  /* TOUTE la galerie de l'anime ouvert, et pas seulement les formats larges :
     ce sont les deux memes points d'entree que l'onglet Illustrations de la
     fiche anime (fanart.tv puis TMDB), avec leurs propres memos — ouvrir ici un
     titre deja consulte ne coute donc rien. `bannerOptions` seul en laissait la
     moitie dehors : il ne collecte que les types larges, pas les affiches, les
     logos, les clear arts, ni le fonds TMDB.
     `null` hors de ces deux onglets : les hooks ne demandent alors rien. */
  const galerieId = scope === "banner" || scope === "image" ? pick : null;
  const { fanarts, loading: fanartsLoading } = useFanarts(galerieId);
  const { tmdbArts } = useTmdbArtworks(galerieId ?? 0);
  /* Wallhaven, la troisieme source — mais seulement pour l'onglet Image : elle
     sert des fonds d'ecran en 16/9, et n'a a peu pres rien en bande (mesure le
     10/09/2026 : 10 resultats en 21/9 et 32/9 sur One Piece, contre 506 au
     total). Depuis le 13/09/2026 ce n'est plus une question de quota — la
     lecture vient de `wallhaven_image`, remplie depuis le poste, et non plus
     d'un appel sortant contre les 45 requetes/minute de l'IP de la lambda.
     C'est desormais une question de pertinence : l'onglet Banniere n'a rien a
     tirer d'un catalogue en 16/9. */
  const {
    wallpapers,
    hasMore: wallHasMore,
    loading: wallLoading,
    loadMore: loadMoreWall,
    facettes,
    facette,
    setFacette,
  } = useWallhaven(scope === "image" ? galerieId ?? 0 : 0);

  /* Les illustrations d'un anime : le même point d'entrée, partagé et mis en
     cache à la périphérie, que celui dont le profil tire déjà sa plaque —
     ouvrir le studio sur son propre profil ne coûte donc en général rien. */
  useEffect(() => {
    if (!open || listedAnimeId == null) return;
    if (scope !== "banner" && scope !== "image") return;
    const cible = listedAnimeId;
    const hit = artCache.current.get(cible);
    if (hit) {
      setArt(hit);
      /* Une requête interrompue par ce changement d'anime ne passe plus par
         son `finally` : sans cette ligne, `loading` restait vrai pour de bon. */
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    profileArt(cible)
      .then((options) => alive && setArt(options))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // `profileArt` ne lit que des refs : identité stable dans les faits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, listedAnimeId, scope]);

  /* Les deux hôtes d'images de la galerie que `_document` ne prépare pas
     (fanart-proxy y est déjà) : la connexion TLS se fait pendant qu'on choisit
     un anime, pas au moment où les tuiles la demandent. Une fois par page. */
  useEffect(() => {
    if (!open) return;
    for (const href of ["https://image.tmdb.org", "https://th.wallhaven.cc"]) {
      if (document.head.querySelector(`link[rel="preconnect"][href="${href}"]`)) continue;
      const l = document.createElement("link");
      l.rel = "preconnect";
      l.href = href;
      document.head.appendChild(l);
    }
  }, [open]);

  /* PRÉCHARGER AU SURVOL. Une ligne survolée 150 ms est presque toujours la
     prochaine cliquée : ses sources partent alors, et le clic trouve les mémos
     des hooks (et `artCache`) déjà remplis. Un passage rapide de la souris sur
     la liste ne déclenche rien. Seulement les routes de l'onglet — Wallhaven
     n'existe que pour Image — et toutes sont en cache d'edge. */
  const survol = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prefetchArt = useCallback(
    (id: number | null) => {
      if (survol.current) clearTimeout(survol.current);
      survol.current = null;
      if (id == null) return;
      survol.current = setTimeout(() => {
        void fetchFanarts(id);
        void fetchTmdbArtworks(id);
        if (scope === "image") void fetchPage(id, "tout", 1);
        void profileArt(id);
      }, 150);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scope],
  );

  /* MUSIQUE : LE SURVOL PRÉPARE L'OUVERTURE. Même délai que les images
     (150 ms, un passage de souris ne coûte rien) : la liste des génériques et
     la première vague de pochettes arrivent dans les caches, et les images
     sont déjà téléchargées par le navigateur — l'accordéon s'ouvre plein. Une
     seule fois par anime. */
  const musicAsked = useRef(new Set<number>());
  const warmMusic = useCallback(
    async (id: number) => {
      if (musicAsked.current.has(id)) return;
      musicAsked.current.add(id);
      await loadThemes(id);
      let covers = coverCache.current.get(id);
      if (!covers) {
        const json = await fetch(`/api/v2/theme-covers/${id}?v=4`)
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null);
        covers = json?.covers ?? undefined;
        if (json?.covers && !json.partial) remember(id, { c: json.covers });
      }
      for (const u of Object.values(covers ?? {})) if (u) new window.Image().src = u;
    },
    [loadThemes, remember],
  );
  const prefetchMusic = useCallback(
    (id: number | null) => {
      if (survol.current) clearTimeout(survol.current);
      survol.current = null;
      if (id == null || musicAsked.current.has(id)) return;
      survol.current = setTimeout(() => void warmMusic(id), 150);
    },
    [warmMusic],
  );
  /* À l'ouverture du menu Musique, les six premiers animés de la liste se
     préparent dans les temps morts, l'un après l'autre : les plus probables
     s'ouvrent pleins, et leur ligne affiche déjà son nombre de génériques.
     Six seulement — chaque anime neuf coûte une invocation ; les autres
     passent par le survol. */
  useEffect(() => {
    if (!open || scope !== "music") return;
    const ids = animes.slice(0, 6).map((a) => a.mediaId);
    let alive = true;
    let cancel = () => {};
    let i = 0;
    const step = () => {
      if (!alive || i >= ids.length) return;
      const id = ids[i++];
      cancel = whenIdle(() => void warmMusic(id).finally(step), 1500);
    };
    step();
    return () => {
      alive = false;
      cancel();
    };
  }, [open, scope, animes, warmMusic]);

  /* Un anime ouvert SANS générique : est-il seulement sorti ? « Aucun
     générique connu » se lisait comme un manque du site sur un titre annoncé
     (Boku no Kokoro no Yabai Yatsu 3rd Season, 16/10/2026). Une requête, et
     seulement dans ce cas-là. */
  const [notAired, setNotAired] = useState<Record<number, boolean>>({});

  /* Le nombre de génériques de CHAQUE ligne du menu Musique, sans avoir à
     l'ouvrir : une requête groupée par paquet de 100 (/api/v2/theme-counts,
     un seul appel AnimeThemes). Gardé pour la session (`musicCountsSeen`),
     comme les génériques eux-mêmes. */
  const [musicCounts, setMusicCounts] = useState<Record<number, number>>(() => ({ ...musicCountsSeen }));
  useEffect(() => {
    if (!open || (scope !== "music" && scope !== "oped" && barVise !== "music")) return;
    const ids = [...animes, ...found]
      .map((a) => a.mediaId)
      .filter((id) => !(id in musicCountsSeen) && !musicCountsAsked.has(id) && !themeCache.current.has(id));
    if (!ids.length) return;
    for (const id of ids) musicCountsAsked.add(id);
    /* Lots STABLES et un seul rendu à la fin (22/10/2026) : voir les comptes
       d'illustrations plus haut — même mal, même remède. */
    void Promise.all(
      stableBatches(ids, 100).map((lot) =>
        /* `&v=2` : les comptes incluent les musiques d'AnisongDB (18/10/2026) ;
           sans lui, le navigateur resservait ceux d'avant (une heure). */
        fetch(`/api/v2/theme-counts?ids=${lot.join(",")}&v=4`)
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            const c: Record<number, number> = d?.counts ?? {};
            if (!Object.keys(c).length) for (const id of lot) musicCountsAsked.delete(id);
            return c;
          })
          .catch(() => {
            for (const id of lot) musicCountsAsked.delete(id);
            return {} as Record<number, number>;
          }),
      ),
    ).then((parts) => {
      const c: Record<number, number> = Object.assign({}, ...parts);
      if (!Object.keys(c).length) return;
      Object.assign(musicCountsSeen, c);
      setMusicCounts((m) => ({ ...m, ...c }));
    });
  }, [open, scope, barVise, animes, found]);
  useEffect(() => {
    if (!open || (scope !== "music" && scope !== "oped") || pick == null || pick in notAired) return;
    if (themeCache.current.get(pick)?.length !== 0) return;
    let alive = true;
    const id = pick;
    fetch(`/api/v2/media/${id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((m) => alive && setNotAired((s) => ({ ...s, [id]: m?.status === "NOT_YET_RELEASED" })))
      .catch(() => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, scope, pick, themes]);

  /* L'identité de l'anime listé : prise dans la liste de l'utilisateur quand
     elle s'y trouve, sinon demandée au site. Une saison atteinte par le menu
     déroulant n'est pas forcément dans sa liste — sans ce repli, l'en-tête
     serait vide sur la moitié des franchises. */
  /* Les cadres : une seule requête, au premier passage sur l'onglet. La réponse
     est la même pour tout le monde et cachée au bord (/api/v2/avatar-frames),
     et la table se met à jour seule chaque nuit avec la boutique Discord. */
  /* Demandée dès l'ouverture du studio, dans un temps mort : l'onglet trouve
     le catalogue prêt au lieu d'attendre le réseau au clic. Visé tout de suite
     (clic dans la barre), la requête part sans attendre. Une seule fois. */
  const framesAsked = useRef(false);
  useEffect(() => {
    if (!open || frames || framesAsked.current) return;
    const go = () => {
      if (framesAsked.current) return;
      framesAsked.current = true;
      fetch("/api/v2/avatar-frames")
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => setFrames(Array.isArray(d?.collections) ? d.collections : []))
        .catch(() => setFrames([]));
    };
    if (scope === "frame" || barVise === "frame") {
      go();
      return;
    }
    return whenIdle(go, 2000);
  }, [open, scope, barVise, frames]);

  useEffect(() => {
    if (!open || listedAnimeId == null) return;
    /* Bannière et Image en sont depuis qu'elles se parcourent par anime : leur
       en-tête porte la même affiche et le même sélecteur de saison, et une
       saison atteinte par ce sélecteur n'est pas forcément dans la liste. */
    if (scope === "color" || scope === "layout" || scope === "widgets" || scope === "frame" || scope === "avatar" || scope === "badges" || scope === "wall" || !scope) return;
    const known = animes.find((a) => a.mediaId === listedAnimeId);
    /* Une saison connue de la liste peut n'avoir aucune bande-annonce SUE : le
       cache d'animés ne l'avait pas au rendu de la page. On la redemande alors
       au site, qui la lit dans le même cache mais à jour. */
    /* La musique aussi la veut : la bande-annonce se prend comme musique. */
    if (known && ((scope !== "video" && scope !== "music") || known.trailer)) {
      setMeta(known);
      return;
    }
    const hit = metaCache.current.get(listedAnimeId);
    if (hit) {
      setMeta(hit);
      return;
    }
    let alive = true;
    fetch(`/api/v2/media/${listedAnimeId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((m) => {
        if (!alive || !m) return;
        const row: StudioAnime = {
          mediaId: listedAnimeId,
          title: m.title?.english || m.title?.romaji || m.title?.userPreferred || `#${listedAnimeId}`,
          cover: m.coverImage?.large || m.coverImage?.extraLarge || (known?.cover ?? null),
          /* Seulement YouTube : AniList publie aussi des identifiants
             Dailymotion, qu'un embed YouTube transformerait en vidéo absente. */
          trailer:
            m.trailer?.site === "youtube" && m.trailer?.id
              ? String(m.trailer.id)
              : known?.trailer ?? null,
        };
        metaCache.current.set(listedAnimeId, row);
        setMeta(row);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [open, scope, listedAnimeId, animes]);

  /* Openings et endings — AnimeThemes, via le proxy que la fiche anime utilise
     déjà pour son menu OP/ED. */
  useEffect(() => {
    if (!open || listedAnimeId == null) return;
    if (scope !== "oped" && scope !== "music") return;
    store();
    const hit = themeCache.current.get(listedAnimeId);
    if (hit) {
      setThemes(hit);
      return;
    }
    let alive = true;
    setLoading(true);
    /* `?v=4` (dans loadThemes) : les réponses d'avant, gardées un jour par le
       navigateur, n'ont ni le lien audio ni les pochettes jointes. */
    loadThemes(listedAnimeId)
      .then((list) => alive && setThemes(list))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, listedAnimeId, scope]);

  /* La pochette de chaque générique (/api/v2/theme-covers). Une requête à
     part, lancée une fois les thèmes là : la liste n'attend jamais les images,
     et la note reste en place tant qu'une pochette manque. Un anime à
     vingt-cinq génériques se résout en plusieurs fois : tant que la réponse est
     `partial`, on redemande la suite (8 fois au plus), et les pochettes
     arrivent par vagues. */
  useEffect(() => {
    /* Lancée EN MÊME TEMPS que la liste des génériques, pas après : la route
       relit elle-même les thèmes, et attendre les uns pour demander les autres
       ajoutait un aller-retour complet avant la première pochette. */
    if (!open || listedAnimeId == null) return;
    if (scope !== "oped" && scope !== "music") return;
    const id = listedAnimeId;
    store();
    const hit = coverCache.current.get(id);
    if (hit) {
      setCoverState({ id, covers: hit });
      return;
    }
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setCoverState({ id, covers: {} });
    const ask = (round: number) =>
      fetch(`/api/v2/theme-covers/${id}?v=4`)
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => {
          if (!alive || !json?.covers) return;
          const partial = !!json.partial && round < 8;
          /* Partielle : seulement les pochettes trouvées. Un `null` y veut dire
             « pas encore cherché », et l'affiche de repli s'afficherait trop
             tôt. */
          const covers: Record<string, string | null> = partial
            ? Object.fromEntries(Object.entries(json.covers as Record<string, string | null>).filter(([, v]) => v))
            : json.covers;
          setCoverState({ id, covers });
          if (partial) timer = setTimeout(() => ask(round + 1), 400);
          else remember(id, { c: covers });
        })
        .catch(() => {});
    /* La réponse des génériques porte peut-être déjà les pochettes : on
       l'attend un quart de seconde au plus avant de les demander à part. */
    void Promise.race([loadThemes(id), new Promise((r) => setTimeout(r, 250))]).then(() => {
      if (!alive) return;
      const ready = coverCache.current.get(id);
      if (ready) setCoverState({ id, covers: ready });
      else void ask(1);
    });
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [open, listedAnimeId, scope]);

  /* LES VIGNETTES DE CUSTOM PARTENT DÈS L'OUVERTURE DU GROUPE VIDÉO, au repos :
     46 × ~8 Ko. Le temps de cliquer sur l'onglet, elles sont en cache et la
     grille s'affiche d'un coup au lieu de se remplir tuile par tuile. Une fois
     par session (PRECHARGEES). */
  useEffect(() => {
    if (scope !== "video" && scope !== "oped" && scope !== "fonds") return;
    const go = () => {
      for (const f of FONDS) {
        if (PRECHARGEES.has(f.thumb)) continue;
        PRECHARGEES.add(f.thumb);
        const img = new window.Image();
        img.decoding = "async";
        img.src = f.thumb;
      }
    };
    const ric = (window as any).requestIdleCallback;
    if (typeof ric === "function") {
      const id = ric(go, { timeout: 1500 });
      return () => (window as any).cancelIdleCallback?.(id);
    }
    const tid = window.setTimeout(go, 300);
    return () => window.clearTimeout(tid);
  }, [scope]);

  const patch = useCallback(
    (next: Partial<Dressing>) =>
      setDraft((d) => {
        const n = { ...d, ...next };
        /* Un épisode et un fichier ne vont jamais ensemble : le plus récent
           gagne (un EP2 portait encore le fichier de l'ED1, qui jouait à sa
           place). */
        if (next.episode) n.url = null;
        else if (next.url) n.episode = null;
        return n;
      }),
    [],
  );

  /* LA POCHETTE RATTRAPÉE (17/10/2026). Un morceau choisi avant l'arrivée des
     pochettes garde l'affiche de l'anime (le repli du clic), et la case, le
     pied du menu et la barre montraient une autre image que la liste. Dès que
     la liste de CET anime a la sienne, le morceau la prend. */
  useEffect(() => {
    const { id, covers } = coverState;
    if (id == null) return;
    const liste = themeCache.current.get(id);
    if (!liste) return;
    setDraft((d) => {
      const m = d.music;
      if (!m?.url) return d;
      const th = liste.find((x) =>
        [x.videoNc?.url, x.video?.url, x.videoNc?.audio, x.video?.audio].includes(m.url),
      );
      const cover = th ? (th.cover ?? covers[th.slug]) : null;
      return cover && cover !== m.cover ? { ...d, music: { ...m, cover } } : d;
    });
  }, [coverState]);

  /* Le volume est posé sur l'élément et non sur la source : il survit donc au
     changement de morceau, comme dans n'importe quel lecteur. */
  useEffect(() => {
    if (preview.current) preview.current.volume = vol;
  }, [vol, draft.music?.url, draft.music?.videoId]);

  /** La durée du fondu de l'extrait, en secondes — 0 quand la coupe est franche. */
  const fadeSec = draft.music?.fade ?? 0;

  /* LA CASE EN BAS À DROITE REPART DANS L'EXTRAIT (24/11/2026, Luc) : elle
     relançait là où le lecteur était, c'est-à-dire à 0 après un retour au
     studio ou un preset. Même règle que le bouton ▶ de la barre. */
  const playInClip = (el: MusicMedia) => {
    const f = draft.music?.from ?? 0;
    const to = draft.music?.to ?? 0;
    if ((f > 0 && el.currentTime < f - 0.5) || (to > f && el.currentTime > to)) el.currentTime = f;
    playSafe(el);
  };

  /* UN play() INTERROMPU N'EST PAS UN REFUS (24/11/2026, mesuré au CDP sur
     dev). À l'ouverture du studio, son lecteur vient d'être créé et charge
     encore : le premier `play()` tombe en `AbortError`, la musique restait
     arrêtée sous une case qui affichait ⏸. On retente quand le fichier est
     prêt (trois fois au plus) ; seul un vrai refus arrête. */
  function playSafe(el: MusicMedia, tries = 0): void {
    /* Le fondu d'entrée AVANT le premier son : la boucle qui le tient ne
       démarre qu'une fois la lecture partie. */
    if (fadeSec > 0) {
      const f = draft.music?.from ?? 0;
      el.volume = vol * fadeGain(Math.max(el.currentTime, f), f, draft.music?.to || el.duration || 0, fadeSec);
    }
    void el.play().catch((err: unknown) => {
      const media = el as unknown as HTMLMediaElement;
      if ((err as { name?: string })?.name === "AbortError" && tries < 3 && typeof media.addEventListener === "function") {
        media.addEventListener("canplay", () => playSafe(el, tries + 1), { once: true });
        return;
      }
      setPlaying(false);
    });
  }

  /**
   * La boucle de l'extrait, tenue à l'image près.
   *
   * `timeupdate` ne parle que toutes les 250 ms environ : en s'en servant pour
   * reboucler, on entendait à chaque tour jusqu'à un quart de seconde de ce
   * qu'on venait justement d'exclure, et le retour tombait à un endroit
   * différent à chaque fois. Une boucle d'animation regarde soixante fois par
   * seconde — le raccord se fait au même endroit, et la barre avance sans
   * saccade au passage. Elle ne tourne que pendant la lecture.
   *
   * Rien à précharger pour autant : `preload="auto"` télécharge le fichier
   * depuis son premier octet, donc le début de l'extrait est en mémoire bien
   * avant le premier tour de boucle.
   */
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      const el = preview.current;
      if (el) {
        const f = draft.music?.from ?? 0;
        const end = draft.music?.to ?? 0;
        if (end > f && el.currentTime >= end) el.currentTime = f;
        setAt(railTime(el.currentTime));
        /* Le fondu se pose ici, dans la boucle qui tient déjà le raccord : le
           volume réglé donne le PLAFOND, le fondu le rabaisse aux extrémités. */
        const g = fadeGain(el.currentTime, f, end || el.duration || 0, fadeSec);
        const want = vol * g;
        if (Math.abs(el.volume - want) > 0.005) el.volume = want;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, draft.music?.from, draft.music?.to, fadeSec, vol]);

  useEffect(() => {
    const el = preview.current;
    if (!el || !wantPlay) return;
    setWantPlay(false);
    /* Le rail appartient au nouveau morceau : garder la position du
       précédent, c'est afficher une seconde de mensonge. */
    setAt(0);
    el.currentTime = draft.music?.from ?? 0;
    playSafe(el);
  }, [wantPlay, draft.music?.url, draft.music?.videoId]);

  /* LE VERROU DU TOUR (14/11, Luc) : pendant une étape, seuls les onglets du
     menu présenté s'ouvrent (Image → Image | Bannière | Mur) ; un clic sur une
     autre case de la barre, ou sur la scène, ne fait rien. `[]` = étape sans
     menu (intro, Enregistrer) : rien ne s'ouvre. `null` = pas de tour. */
  const tourLock = useRef<PaletteScope[] | null>(null);
  const lockTour = useCallback((s: TourScope | null | false) => {
    tourLock.current =
      s === false ? null : s ? (tabGroupOf(s as PaletteScope) ?? [s as PaletteScope]) : [];
  }, []);
  const openScope = useCallback((s: PaletteScope) => {
    if (tourLock.current && !tourLock.current.includes(s)) return;
    /* La barre réagit au clic (`barVise`, urgent) ; le menu lui-même se prépare
       en arrière-plan. Monter les 688 cases des cadres bloquait le clic, le
       liseré et la barre le temps du rendu. */
    setBarVise(s);
    writeLastScope(s);
    setMini(false);
    startMenu(() => {
      setScope(s);
      setQuery("");
      setCursor(0);
      /* Un onglet à deux écrans s'ouvre TOUJOURS sur la liste des animés :
         rouvrir un menu et tomber sur le titre d'avant, c'est se demander où
         est passée la liste. */
      setPick(null);
    });
    /* Au doigt, le champ leverait le clavier sur le menu qu'on vient d'ouvrir. */
    if (!isTouchUI()) requestAnimationFrame(() => search.current?.focus());
  }, []);
  /* Le menu ouvert, lu par le tour du studio à son départ (pour le rouvrir
     à la fin) sans le redessiner à chaque changement. */
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const readScope = useCallback(() => scopeRef.current, []);

  /* Les chiffres arrivent dans un tableau neuf à chaque rendu de la page : la
     clé en texte évite de recalculer toute la palette pour rien. */
  const statsKey = identity.stats?.join("\u0001") ?? "";

  /* ── Ce que la palette liste ─────────────────────────────────────────── */
  /* ── L'ONGLET AVATAR (24/10/2026, Luc) : l'image d'avatar du profil, prise
     parmi les personnages AniList — tes favoris, ceux d'un anime qu'on déplie
     (accordéon, comme Image), ou une recherche par nom —, puis cadrée dans
     l'éditeur en tête du menu. Tout part du navigateur (lib/profile/avatarChoices). */
  const [avFav, setAvFav] = useState<AvatarChar[] | null>(null);
  const [avHits, setAvHits] = useState<{ q: string; chars: AvatarChar[] } | null>(null);
  /** L'anime déplié de l'accordéon, et un compteur qui annonce l'arrivée de ses personnages. */
  const [avOpen, setAvOpen] = useState<number | null>(null);
  const [avTick, setAvTick] = useState(0);
  /** Les nombres de personnages de toute la liste, lus dans notre copie (Turso). */
  const [avCounts, setAvCounts] = useState<Record<number, number>>({});
  /** Cases par ligne des grilles de personnages (boutons − / + de l'en-tête). */
  const [avCols, setAvCols] = useState(4);
  /** Les sections repliables de l'onglet : favoris et imports. */
  const [avFavOpen, setAvFavOpen] = useState(true);
  const [avImpOpen, setAvImpOpen] = useState(true);
  const [avDefOpen, setAvDefOpen] = useState(true);
  const [avImpEdit, setAvImpEdit] = useState(false);
  /* LES IMPORTS (24/10/2026) : réduits dans le navigateur (lib/profile/avatarImport),
     gardés dans CE navigateur ; celui qu'on porte part avec le profil. */
  const [avImports, setAvImports] = useState<AvatarImport[]>([]);
  useEffect(() => setAvImports(readImports()), []);
  const [avImporting, setAvImporting] = useState(false);
  const avFile = useRef<HTMLInputElement | null>(null);
  /* La liste à jour, lue par l'import (une fonction créée une seule fois). */
  const avImportsRef = useRef(avImports);
  avImportsRef.current = avImports;
  const onAvFile = useCallback(
    async (file: File | undefined) => {
      if (!file) return;
      setAvImporting(true);
      try {
        /* L'empreinte d'abord : un GIF ou une vidéo déjà importés ne repartent
           pas au serveur (chaque envoi y reçoit une adresse neuve). */
        const h = await fileHash(file);
        const twin = avImportsRef.current.find((x) => x.h === h);
        const url = twin ? twin.url : await fileToAvatarUrl(file);
        setAvImpOpen(true);
        /* LA MÊME IMAGE DEUX FOIS (24/10/2026, Luc) : elle n'est pas
           réimportée — le message le dit, et c'est l'import déjà là qu'on
           porte, au lieu d'un clic qui ne faisait rien en silence. */
        const known = twin ?? avImportsRef.current.find((x) => x.url === url);
        if (known) {
          notify.error(t("profile.studioAvatarImportDup"));
        } else {
          /* Son nom : celui du fichier, sans l'extension (renommable au crayon). */
          const name = file.name.replace(/\.[^.]+$/, "").trim().slice(0, 40) || undefined;
          setAvImports((l) => writeImports([{ id: String(Date.now()), url, name, h }, ...l]));
        }
        patch({
          avatar: url,
          avatarCrop: null,
          avatarName: known ? known.name ?? null : file.name.replace(/\.[^.]+$/, "").trim().slice(0, 40) || null,
        });
      } catch (e) {
        notify.error(t(importErrorKey(e, "profile.studioAvatarImportType", "profile.studioAvatarImportFail")));
      } finally {
        setAvImporting(false);
        if (avFile.current) avFile.current.value = "";
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `patch` et `t` sont stables pour ce qu'on en fait
    [],
  );
  /* ── L'ONGLET IMPORT : LES FONDS QU'ON DÉPOSE (24/10/2026, Luc) ─────────
     Exactement les règles des imports d'avatar — dix au plus, gardés dans ce
     navigateur, renommables, doublon refusé — pour une image ou une vidéo,
     envoyée au Worker (lib/upload/client.ts) puis portée en fond. */
  const [bgImports, setBgImports] = useState<BgImport[]>([]);
  useEffect(() => setBgImports(readBgImports()), []);
  const [bgImporting, setBgImporting] = useState(false);
  const [bgImpOpen, setBgImpOpen] = useState(true);
  const [bgImpEdit, setBgImpEdit] = useState(false);
  const bgFile = useRef<HTMLInputElement | null>(null);
  const bgImportsRef = useRef(bgImports);
  bgImportsRef.current = bgImports;
  /* L'affiche d'une vidéo importée, fabriquée si elle manque (import d'avant
     le 25/10, ou capture ratée) : une image de la vidéo, envoyée à côté. La
     case du profil la montre (`videoThumb`, figé dans `videoCover`). */
  const posterBusy = useRef(new Set<string>());
  const ensurePoster = useCallback(async (im: BgImport, file?: File) => {
    if (!isVideoUpload(im.url) || im.poster || posterBusy.current.has(im.id)) return;
    posterBusy.current.add(im.id);
    try {
      const blob = await videoPoster(file ?? im.url);
      if (!blob) return;
      const poster = await uploadBlob(blob);
      setBgImports((l) => writeBgImports(l.map((x) => (x.id === im.id ? { ...x, poster } : x))));
    } catch {
      /* Sans affiche, la case reste sans image : jamais celle d'un autre fond. */
    } finally {
      posterBusy.current.delete(im.id);
    }
  }, []);
  /** Porter un fond importé : image → `kind: "image"`, vidéo → `kind: "video"`. */
  const wearBg = useCallback(
    (im: BgImport) => {
      void ensurePoster(im);
      patch({
        kind: isVideoUpload(im.url) ? ("video" as const) : ("image" as const),
        url: im.url,
        trailerId: null,
        episode: null,
        videoFrom: null,
        videoTo: null,
        color: null,
        source: "background",
        animeId: null,
        title: im.name ?? null,
        videoCover: im.poster ?? null,
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `patch` est stable pour ce qu'on en fait
    [ensurePoster],
  );
  const onBgFile = useCallback(
    async (file: File | undefined) => {
      if (!file) return;
      setBgImporting(true);
      try {
        const h = await fileHash(file);
        const twin = bgImportsRef.current.find((x) => x.h === h);
        if (twin) {
          notify.error(t("profile.studioBgImportDup"));
          wearBg(twin);
          return;
        }
        /* 2560 px au plus grand côté : net sur un écran 1440p, sous 5 Mo. */
        const { url } = await uploadMedia(file, { maxSide: 2560, allow: ["image", "gif", "video"] });
        const name = file.name.replace(/\.[^.]+$/, "").trim().slice(0, 40) || undefined;
        const im: BgImport = { id: String(Date.now()), url, name, h };
        setBgImpOpen(true);
        setBgImports((l) => writeBgImports([im, ...l]));
        /* L'affiche tirée du fichier local : pas besoin de retélécharger. */
        void ensurePoster(im, file);
        wearBg(im);
      } catch (e) {
        notify.error(t(importErrorKey(e, "profile.studioBgImportType", "profile.studioBgImportFail")));
      } finally {
        setBgImporting(false);
        if (bgFile.current) bgFile.current.value = "";
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `t` est stable pour ce qu'on en fait
    [wearBg, ensurePoster],
  );
  const avChars = useCallback((id: number) => {
    if (animeCharsDone(id)) return;
    /* Chaque lot arrivé se montre : la grille s'allonge. */
    void loadAnimeChars(id, () => setAvTick((n) => n + 1));
  }, []);
  /* Au survol, après 150 ms : balayer la liste ne doit pas tout demander. */
  const avSurvol = useRef<ReturnType<typeof setTimeout> | null>(null);
  const avHover = useCallback(
    (id: number | null) => {
      if (avSurvol.current) clearTimeout(avSurvol.current);
      if (id != null) avSurvol.current = setTimeout(() => avChars(id), 150);
    },
    [avChars],
  );
  /* LES COMPTEURS, COMME CEUX DES ILLUSTRATIONS (24/10/2026, Luc) : lus dans
     notre copie des personnages (anime_characters), 200 animes par appel, en
     lots stables pour le cache du bord, un seul rendu à la fin. */
  useEffect(() => {
    if (!open || scope !== "avatar") return;
    /* Les portraits viennent du CDN d'AniList : la connexion (DNS + TLS) s'ouvre
       dès l'onglet, pas à la première image. */
    if (!document.querySelector('link[data-as-preconnect="anilist"]')) {
      const l = document.createElement("link");
      l.rel = "preconnect";
      l.href = "https://s4.anilist.co";
      l.dataset.asPreconnect = "anilist";
      document.head.appendChild(l);
    }
    const ids = [...animes, ...found].map((a) => a.mediaId).filter((id) => !CHAR_DEMANDES.has(id));
    if (!ids.length) return;
    for (const id of ids) CHAR_DEMANDES.add(id);
    void Promise.all(stableBatches(ids, 200).map(loadCharCounts)).then((parts) => {
      const got = Object.assign({}, ...parts);
      if (Object.keys(got).length) setAvCounts((c) => ({ ...c, ...got }));
    });
  }, [open, scope, animes, found]);
  useEffect(() => {
    if (!open || scope !== "avatar" || avFav != null) return;
    if (identity.anilistName) void loadFavouriteChars(identity.anilistName).then(setAvFav);
    else setAvFav([]);
  }, [open, scope, avFav, identity.anilistName]);
  useEffect(() => {
    if (scope !== "avatar") return;
    const q = query.trim();
    if (q.length < 2) {
      setAvHits(null);
      return;
    }
    /* Une requête par pause de frappe, pas par lettre. */
    const id = window.setTimeout(() => void searchChars(q).then((chars) => setAvHits({ q, chars })), 350);
    return () => window.clearTimeout(id);
  }, [scope, query]);

  /** Les blocs posés sur la grille de l'Aperçu, et de quoi en poser. */
  const widgets = useWidgetBridge();
  /* LE VOILE DU MENU WIDGETS VERROUILLÉ (autre onglet que l'Aperçu) entre ET
     sort en fondu (08/11/2026, Luc). « out » : l'Aperçu est revenu, mais le
     voile reste le temps de s'effacer, puis il est retiré. */
  const locked = !widgets.add;
  const [veil, setVeil] = useState<"off" | "in" | "out">(locked ? "in" : "off");
  useEffect(() => {
    if (locked) setVeil("in");
    else setVeil((v) => (v === "in" ? "out" : v));
  }, [locked]);
  useEffect(() => {
    if (veil !== "out") return;
    const els = Array.from(document.querySelectorAll<HTMLElement>("[data-widgets-veil]"));
    const runs = els.map(
      (el) => el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, easing: "ease-in", fill: "forwards" }).finished,
    );
    let live = true;
    void Promise.all(runs)
      .catch(() => undefined)
      .then(() => live && setVeil((v) => (v === "out" ? "off" : v)));
    return () => {
      live = false;
    };
  }, [veil]);
  const lastAvatarTab = useRef<"avatar" | "frame">("avatar");
  useEffect(() => {
    if (scope === "avatar" || scope === "frame") lastAvatarTab.current = scope;
  }, [scope]);

  const sections: Section[] = useMemo(() => {
    if (!scope) return [];
    const q = listQuery.trim().toLowerCase();
    const match = (s: string) => !q || s.toLowerCase().includes(q);
    const out: Section[] = [];
    const ready = DRESSING_KINDS.find((k) => k.id === scope)?.ready ?? true;

    /* « Mes presets » : en tête, un clic remet le morceau ou le fond AVEC ses
       bornes et son fondu. La section se replie à son intitulé. */
    /** Un preset de musique est porté : les lignes du morceau ne le retirent pas. */
    const musicPresetOn = presets.music.some(
      (p) => p.id === activePreset.music,
    );
    const forgetPreset =
      scope === "music"
        ? () => setActivePreset((a) => ({ ...a, music: null }))
        : scope === "video" || scope === "oped" || scope === "fonds"
          ? () => setActivePreset((a) => ({ ...a, video: null }))
          : undefined;
    /* UN VRAI MENU, COMME UN ANIMÉ (21/10/2026, Luc) : replié, une ligne à
       chevron ; ouvert, un en-tête et ses presets dans un cadre. Le cadre
       reste gris (`calm`) : le preset porté a déjà le rose. */
    const presetSection = (rows: Row[]): Section[] => {
      const head: Section = {
        title: "",
        rows: [],
        node: (
          <PresetHead
            open={presetsOpen}
            count={rows.length}
            onToggle={() => {
              /* Replier referme aussi l'édition. */
              setPresetEdit(false);
              togglePresets();
            }}
            editing={presetEdit}
            onEdit={() => setPresetEdit((e) => !e)}
            t={t}
          />
        ),
      };
      return presetsOpen
        ? [
            { ...head, panel: true, calm: true },
            { title: "", rows, panel: true, calm: true },
          ]
        : [head];
    };
    if (scope === "music" && presets.music.length) {
      const rows = presets.music
        .filter((p) => match(`${p.name ?? ""} ${p.music.title} ${p.music.artist ?? ""}`))
        .map(
          (p): Row => ({
            key: `preset-music-${p.id}`,
            label: p.name || p.music.title,
            rename: presetEdit
              ? {
                  value: p.name ?? "",
                  placeholder: p.music.title,
                  onChange: (v) =>
                    savePresets((s) => ({
                      ...s,
                      music: s.music.map((x) => (x.id === p.id ? { ...x, name: v || null } : x)),
                    })),
                }
              : undefined,
            chip: p.music.slug
              ? p.music.slug === "TRL"
                ? { text: "TRL", op: false, color: "#4ade80" }
                : p.music.slug === "SONG"
                  ? { text: "SONG", op: false, color: "#c084fc" }
                  : p.music.slug === "BGM"
                    ? { text: "BGM", op: false, color: BGM_COLOR }
                    : { text: p.music.slug, op: p.music.slug.startsWith("OP") }
              : undefined,
            hint: [span(p.music.from, p.music.to), p.music.artist].filter(Boolean).join(" · ") || null,
            icon: MusicalNoteIcon,
            thumb: p.music.cover,
            square: true,
            selected: activePreset.music === p.id,
            pink: true,
            /* En édition, cliquer une ligne ne la porte pas. */
            run: presetEdit
              ? undefined
              : () => {
                  setActivePreset((a) => ({ ...a, music: p.id }));
                  patch({ music: { ...p.music } });
                  setAt(0);
                  setLen(0);
                  setWantPlay(true);
                },
            /* La croix seulement en mode édition (21/10/2026). */
            remove: presetEdit ? () => savePresets((s) => ({ ...s, music: s.music.filter((x) => x.id !== p.id) })) : undefined,
            removeLabel: t("profile.studioPresetRemove"),
          }),
        );
      if (rows.length) out.push(...presetSection(rows));
    }
    if ((scope === "video" || scope === "oped") && presets.video.length) {
      const rows = presets.video
        .filter((p) => presetTab(p) === scope && match(`${p.name ?? ""} ${p.label ?? ""} ${p.v.title ?? ""}`))
        .map((p): Row => {
          /* Un générique se nomme par son morceau, avec SON slug (OP1, ED1). */
          const th = !p.v.episode && !p.v.trailerId ? themeOf(p.v.url) : null;
          const label = p.label || th?.song || null;
          return {
            key: `preset-video-${p.id}`,
            /* Un épisode se nomme par SON titre, l'anime passe dessous :
               deux épisodes d'un même titre se lisaient pareil. */
            label: p.name || label || p.v.title || "YouTube",
            rename: presetEdit
              ? {
                  value: p.name ?? "",
                  placeholder: label || p.v.title || "YouTube",
                  onChange: (v) =>
                    savePresets((s) => ({
                      ...s,
                      video: s.video.map((x) => (x.id === p.id ? { ...x, name: v || null } : x)),
                    })),
                }
              : undefined,
            chip: p.v.episode
              ? { text: `EP${p.v.episode.n}`, op: false }
              : p.v.trailerId
                ? { text: "TRL", op: false, color: "#4ade80" }
                : th
                  ? { text: th.slug.toUpperCase(), op: th.kind === "op" }
                  : p.slug
                    ? { text: p.slug.toUpperCase(), op: /^OP/i.test(p.slug) }
                    : null,
            hint:
              /* L'anime dessous dès que le titre n'est pas déjà lui —
                 titre d'épisode, de morceau, ou nom donné au preset. */
              [(p.name || label) && p.name !== p.v.title ? p.v.title : null, span(p.v.videoFrom, p.v.videoTo)]
                .filter(Boolean)
                .join(" · ") || null,
            icon: FilmIcon,
            thumb: p.thumb,
            selected: activePreset.video === p.id,
            pink: true,
            run: presetEdit
              ? undefined
              : () => {
                  setActivePreset((a) => ({ ...a, video: p.id }));
                  patch({ ...p.v, color: null });
                },
            remove: presetEdit ? () => savePresets((s) => ({ ...s, video: s.video.filter((x) => x.id !== p.id) })) : undefined,
            removeLabel: t("profile.studioPresetRemove"),
          };
        });
      if (rows.length) out.push(...presetSection(rows));
    }

    /* « Mes vidéos » : les liens YouTube collés à la main, en tête de Vidéo et
       de Génériques — les deux menus où le bouton du lien les ajoute. */
    if ((scope === "video" || scope === "oped") && customVideos.length) {
      const rows = customVideos
        .filter((v) => match(v.title))
        .map(
          (v): Row => ({
            key: `custom-video-${v.id}`,
            label: v.title,
            chip: { text: "YT", op: false, color: "#f87171" },
            thumb: `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`,
            selected: draft.trailerId === v.id,
            run: () =>
              patch({
                kind: "video" as const,
                url: null,
                trailerId: v.id,
                episode: null,
                videoFrom: null,
                videoTo: null,
                color: null,
                source: null,
                animeId: null,
                title: v.title,
              }),
            remove: () => saveCustomVideos((l) => l.filter((x) => x.id !== v.id)),
          }),
        );
      if (rows.length) out.push({ title: t("profile.studioCustomVideos"), rows });
    }

    /* ── Le mur d'animés ───────────────────────────────────────────────────
       Un seul bloc de réglages : ce qu'on y met (listes, notes) et comment ça
       bouge. Chaque geste PORTE le mur — pas de bouton « valider » à trouver
       après avoir tout réglé, la page change sous la main. */
    if (scope === "wall") {
      const wall = draft.wall ?? defaultWall();
      return [
        {
          title: "",
          rows: [],
          /* Toute la hauteur de la colonne : la carte des animés prend ce que
             les réglages laissent. */
          grow: true,
          fill: true,
          node: (
            <WallPanel
              entries={entries}
              wall={wall}
              worn={draft.kind === "wall"}
              onChange={(next) =>
                patch({
                  kind: "wall",
                  wall: next,
                  url: null,
                  color: null,
                  pattern: null,
                  trailerId: null,
                  videoFrom: null,
                  videoTo: null,
                  source: null,
                  animeId: null,
                  title: null,
                })
              }
              t={t}
            />
          ),
        },
      ];
    }

    /* ── Les cadres d'avatar ──────────────────────────────────────────────
       Une section par collection de la boutique Discord, la plus récente en
       tête (ordre de la table). Les tuiles montrent le cadre SUR l'avatar du
       profil : un cadre seul, sur fond noir, ne dit pas comment il habille.
       La recherche passe par le nom du cadre ET de sa collection — « arcane »
       sort toute la collection. Retour anticipé : les sections d'animés qui
       suivent n'ont rien à faire dans cet onglet. */
    if (scope === "frame") {
      if (!frames)
        return [
          {
            title: "",
            rows: [],
            node: (
              <div role="status" className="flex flex-col items-center gap-3 py-10 font-karla text-[12px] font-bold text-white/45">
                <span className="h-6 w-6 animate-spin rounded-full border-2 border-white/20 border-t-action" />
                {t("profile.studioFrameLoading")}
              </div>
            ),
          },
        ];
      const tile = (asset: string | null, label: string) => {
        const on = (draft.frame ?? null) === asset;
        return (
          <button
            key={asset ?? "none"}
            type="button"
            title={label}
            aria-label={label}
            aria-pressed={on}
            onClick={() => patch({ frame: asset })}
            className={`relative grid aspect-square place-items-center rounded-xl transition-colors ${
              on ? "bg-action/20 ring-2 ring-action" : "bg-white/[0.04] ring-1 ring-white/10 hover:bg-white/[0.08]"
            }`}
          >
            <span className="relative h-[58%] w-[58%] overflow-hidden rounded-full as-clip-bg [--clip-bg:#0c0d10]">
              {/* Un <img> nu et non un <Image> Next : la même URL ×688, chargée
                  une fois par le navigateur, sans 688 composants à monter. */}
              {draft.avatar || identity.avatar ? (
                <MediaThumb src={draft.avatar || identity.avatar!} lazy className="absolute inset-0 h-full w-full object-cover" style={cropStyle(draft.avatarCrop)} />
              ) : null}
            </span>
            {/* La case « aucun cadre » n'a plus de croix : l'avatar nu dit déjà
                ce qu'elle fait, et la croix se lisait comme « supprimer ». */}
            {asset ? (
              /* Miniature fixe tout de suite, animée dès que la case est à
                 l'écran (cf. FrameTileImage). */
              <FrameTileImage
                asset={asset}
                /* 256 px quand les cases sont grandes (4 par ligne ou moins). */
                size={frameCols <= 4 ? 256 : 160}
                className="pointer-events-none absolute left-1/2 top-1/2 h-[70%] w-[70%] -translate-x-1/2 -translate-y-1/2"
              />
            ) : null}
          </button>
        );
      };
      /* Le nombre de colonnes est un réglage (boutons − / + de l'en-tête) : une
         classe Tailwind ne se calcule pas, d'où le style en ligne. */
      const grid = (children: ReactNode) => (
        <div
          className="grid gap-2"
          style={{ gridTemplateColumns: `repeat(${frameCols}, minmax(0, 1fr))` }}
        >
          {children}
        </div>
      );
      if (!q) out.push({ title: t("profile.studioFrameNone"), rows: [], node: grid(tile(null, t("profile.studioFrameNone"))) });
      /* Le lot monté jusqu'ici (cf. frameBudget) : les sections suivantes
         arrivent aux prochains temps morts. */
      let left = frameBudget;
      let more = false;
      const take = <T,>(list: T[]) => {
        const kept = list.slice(0, Math.max(0, left));
        left -= kept.length;
        if (kept.length < list.length) more = true;
        return kept;
      };
      const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
      if (frameSort === "name" || frameSort === "name_desc" || frameSort === "random") {
        /* À plat : on cherche un cadre précis sans savoir sa collection, ou on
           se laisse surprendre. */
        const all = frames.flatMap((c) => (match(c.name) ? c.frames : c.frames.filter((f) => match(f.name))));
        if (frameSort === "random") all.sort((a, b) => shuffleKey(a.asset, frameSeed) - shuffleKey(b.asset, frameSeed));
        else all.sort((a, b) => (frameSort === "name" ? byName(a, b) : byName(b, a)));
        if (all.length) out.push({ title: t("profile.studioFrameAll"), rows: [], node: grid(take(all).map((f) => tile(f.asset, f.name))) });
      } else {
        /* La table range les collections de la plus récente à la plus ancienne. */
        const cols =
          frameSort === "collection"
            ? [...frames].sort(byName)
            : frameSort === "oldest"
              ? [...frames].reverse()
              : frameSort === "biggest"
                ? [...frames].sort((a, b) => b.frames.length - a.frames.length)
                : frames;
        for (const c of cols) {
          const hit = match(c.name) ? c.frames : c.frames.filter((f) => match(f.name));
          if (!hit.length) continue;
          if (left <= 0) {
            more = true;
            break;
          }
          out.push({ title: c.name, rows: [], node: grid(take(hit).map((f) => tile(f.asset, f.name))) });
        }
      }
      // La clé change à chaque lot : la sentinelle repart, même restée à l'écran.
      if (more) out.push({ id: `frames-more-${frameBudget}`, title: "", rows: [], suite: moreFrames });
      if (!out.length) out.push({ title: t("profile.studioNoResult"), rows: [], node: <span /> });
      return out;
    }

    /* ── Les badges mis en avant ──────────────────────────────────────────
       Les badges OBTENUS, toujours les plus rares d'abord, filtrables par
       rareté (menu au-dessus de la grille), cherchables par leur nom, et posés au glisser-déposer sur trois
       places — l'ordre dans lequel ils s'alignent à côté du pseudo. Le clic
       reste un raccourci (cf. BadgePicker). */
    if (scope === "avatar") {
      /* Changer d'image remet le cadrage à zéro : celui d'un autre portrait
         ne vaudrait rien pour celui-ci. */
      /* Le nom suit l'image : la case Avatar du dock l'affiche. */
      const choose = (url: string | null, name: string | null) => {
        if ((draft.avatar ?? null) !== url) patch({ avatar: url, avatarCrop: null, avatarName: url ? name : null });
      };
      const tile = (url: string | null, label: string, key: string, remove?: () => void, thumb?: string) => {
        const on = (draft.avatar ?? null) === url;
        /* La vignette légère (100 px) tant que les cases sont petites ; la
           grande image à 3 cases ou moins par ligne, où elle se verrait floue. */
        const src = (thumb && avCols >= 4 ? thumb : url) ?? identity.avatar;
        return (
          /* `content-visibility` : One Piece, c'est 811 cases — le navigateur
             ne met en page et ne peint que celles qui sont à l'écran. */
          <div key={key} className="group/tile relative [contain-intrinsic-size:auto_120px] [content-visibility:auto]">
          <button
            type="button"
            title={label}
            aria-label={label}
            aria-pressed={on}
            onClick={() => choose(url, label)}
            /* Contours `ring-inset` : la case porte `content-visibility`, qui
               rogne ce qui dépasse — un anneau extérieur perdait ses coins. */
            className={`group/av relative flex w-full flex-col items-center gap-1.5 rounded-xl px-1 pb-2 pt-2.5 transition-colors ${
              on ? "bg-action/20 ring-2 ring-inset ring-action" : "bg-white/[0.04] ring-1 ring-inset ring-white/10 hover:bg-white/[0.08]"
            }`}
          >
            <span className="relative aspect-square w-[78%] overflow-hidden rounded-full bg-primary">
              {src ? (
                <MediaThumb
                  src={src}
                  lazy
                  className="absolute inset-0 h-full w-full object-cover object-[50%_20%] transition-transform duration-300 group-hover/av:scale-[1.06]"
                />
              ) : null}
            </span>
            {avCols <= 6 ? (
              <span className="w-full truncate px-0.5 text-center font-karla text-[11px] font-bold text-white/70">{label}</span>
            ) : null}
          </button>
          {remove ? (
            <button
              type="button"
              onClick={remove}
              title={t("profile.studioAvatarImportRemove")}
              aria-label={t("profile.studioAvatarImportRemove")}
              className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-black/70 text-white/80 opacity-0 ring-1 ring-white/15 transition-opacity hover:text-white focus-visible:opacity-100 group-hover/tile:opacity-100 [@media(hover:none)]:opacity-100"
            >
              <XMarkIcon className="h-3.5 w-3.5" />
            </button>
          ) : null}
          </div>
        );
      };
      const grid = (children: ReactNode) => (
        <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${avCols}, minmax(0, 1fr))` }}>
          {children}
        </div>
      );
      /* Par lots à l'approche du bas : One Piece, c'est 811 personnages. */
      const charTiles = (list: AvatarChar[]) => (
        <GrowTiles
          list={list}
          root={scrollerRef}
          render={(part) => grid(part.map((c) => tile(c.image, c.name, `av-${c.id}`, undefined, c.thumb)))}
        />
      );
      const wait = (title: string): Section => ({
        title,
        rows: [],
        node: grid(
          Array.from({ length: avCols }, (_, i) => (
            <div key={i} className="aspect-[4/5] animate-pulse rounded-xl bg-white/[0.05]" />
          )),
        ),
      });

      /* (L'éditeur de cadrage est hors de la liste, fixe au-dessus : cf. le
         rendu du menu, « L'ÉDITEUR RESTE EN PLACE ».) */

      /* Les personnages : trouvés par la recherche, sinon tes favoris. */
      if (q.length >= 2) {
        if (!avHits || avHits.q.toLowerCase() !== q) out.push(wait(t("profile.studioAvatarResults")));
        else if (avHits.chars.length)
          out.push({ title: t("profile.studioAvatarResults"), rows: [], node: charTiles(avHits.chars) });
      } else {
        /* L'avatar du compte, dans sa catégorie. */
        out.push({
          title: t("profile.studioAvatarDefault"),
          rows: [],
          /* Pas de compte : il n'y en a jamais qu'un (24/10/2026, Luc). */
          fold: { open: avDefOpen, toggle: () => setAvDefOpen((o) => !o) },
          node: avDefOpen ? grid(tile(null, t("profile.studioAvatarDefault"), "av-default")) : undefined,
        });
        /* Les imports : la première case importe, les suivantes se portent. */
        const avFull = avImports.length >= MAX_IMPORTS;
        /* En édition : un champ pour le nom, une croix pour supprimer. */
        const impEditTile = (im: AvatarImport) => (
          <div
            key={`imp-${im.id}`}
            className="relative flex flex-col items-center gap-1.5 rounded-xl bg-white/[0.04] px-1.5 pb-2 pt-2.5 ring-1 ring-white/10"
          >
            <span className="relative aspect-square w-[78%] overflow-hidden rounded-full bg-primary">
              <MediaThumb src={im.url} className="absolute inset-0 h-full w-full object-cover object-[50%_20%]" />
            </span>
            <input
              value={im.name ?? ""}
              placeholder={t("profile.studioAvatarImported")}
              maxLength={40}
              aria-label={t("profile.studioAvatarImportRename")}
              onChange={(e) => {
                const v = e.target.value;
                setAvImports((l) => writeImports(l.map((x) => (x.id === im.id ? { ...x, name: v || undefined } : x))));
                if (draft.avatar === im.url) patch({ avatarName: v.trim() || null });
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
                e.stopPropagation();
              }}
              className="w-full min-w-0 rounded-md border border-dashed border-white/25 bg-transparent px-1.5 py-0.5 text-center font-karla text-[11px] font-bold text-white outline-none transition-colors placeholder:text-white/40 hover:border-white/45 focus:border-action focus:bg-white/[0.06]"
            />
            <button
              type="button"
              onClick={() => {
                setAvImports((l) => writeImports(l.filter((x) => x.id !== im.id)));
                if (draft.avatar === im.url) patch({ avatar: null, avatarCrop: null, avatarName: null });
                /* Un GIF ou une vidéo : le fichier quitte aussi Cloudflare et
                   rend sa place dans les 30 Mo du compte. */
                void deleteUpload(im.url);
              }}
              title={t("profile.studioAvatarImportRemove")}
              aria-label={t("profile.studioAvatarImportRemove")}
              className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-red-500/90 text-white shadow ring-1 ring-black/30 transition-colors hover:bg-red-500"
            >
              <XMarkIcon className="h-3.5 w-3.5" strokeWidth={2.4} />
            </button>
          </div>
        );
        const importTile = (
          <div key="imp-new" className="flex flex-col">
            <button
              type="button"
              onClick={() => avFile.current?.click()}
              disabled={avImporting || avFull}
              title={avFull ? t("profile.studioAvatarImportFull", { max: MAX_IMPORTS }) : undefined}
              className="group/imp flex w-full flex-1 flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-white/20 px-1 pb-2 pt-2.5 text-white/55 transition-colors enabled:hover:border-action/70 enabled:hover:bg-action/[0.06] enabled:hover:text-white disabled:opacity-40"
            >
              <span className="grid aspect-square w-[78%] place-items-center rounded-full bg-white/[0.04] transition-colors group-hover/imp:bg-action/15">
                {avImporting ? (
                  <span className="h-6 w-6 animate-spin rounded-full border-2 border-white/25 border-t-action" />
                ) : (
                  <PlusIcon className="h-7 w-7" strokeWidth={1.6} />
                )}
              </span>
              {avCols <= 6 ? (
                <span className="w-full truncate px-0.5 text-center font-karla text-[11px] font-bold">
                  {avFull ? t("profile.studioAvatarImportFull", { max: MAX_IMPORTS }) : t("profile.studioAvatarImport")}
                </span>
              ) : null}
            </button>
          </div>
        );
        out.push({
          title: t("profile.studioAvatarImports"),
          rows: [],
          fold: {
            open: avImpOpen,
            toggle: () => {
              /* Replier referme aussi l'édition, comme Mes presets. */
              setAvImpEdit(false);
              setAvImpOpen((o) => !o);
            },
            count: `${avImports.length}/${MAX_IMPORTS}`,
            edit: avImports.length ? { on: avImpEdit, toggle: () => setAvImpEdit((e) => !e) } : undefined,
          },
          node: avImpOpen ? (
            <>
              {grid([
                importTile,
                ...avImports.map((im) =>
                  avImpEdit
                    ? impEditTile(im)
                    : tile(im.url, im.name || t("profile.studioAvatarImported"), `imp-${im.id}`),
                ),
              ])}
            </>
          ) : undefined,
        });
        if (avFav == null) out.push(wait(t("profile.studioAvatarFavourites")));
        else if (avFav.length)
          out.push({
            title: t("profile.studioAvatarFavourites"),
            rows: [],
            fold: { open: avFavOpen, toggle: () => setAvFavOpen((o) => !o), count: avFav.length },
            node: avFavOpen ? charTiles(avFav) : undefined,
          });
      }

      /* 3. Les animes, en accordéon : ta liste filtrée par la recherche, puis
         ceux qu'AniList trouve hors d'elle. L'anime ouvert reste, même quand
         la recherche ne le trouve plus. */
      const dansListe = new Set(animes.map((a) => a.mediaId));
      const liste = animes.filter((a) => titleMatch(a.title, q) || a.mediaId === avOpen);
      const ailleurs = found.filter((a) => !dansListe.has(a.mediaId));
      const ouvertAilleurs =
        avOpen != null && !dansListe.has(avOpen) && !ailleurs.some((a) => a.mediaId === avOpen)
          ? vus.current.get(avOpen)
          : undefined;
      liste.push(...(ouvertAilleurs ? [ouvertAilleurs] : []), ...ailleurs);
      const ligne = (a: StudioAnime): Row => {
        /* Le nombre : celui de notre copie, sinon celui qui monte à chaque lot
           arrivé d'AniList (survol ou ouverture). */
        const n = animeCharsDone(a.mediaId)
          ? animeCharsCached(a.mediaId)?.length
          : avCounts[a.mediaId] ?? animeCharsCached(a.mediaId)?.length;
        return {
          key: `anime-av-${a.mediaId}`,
          label: a.title,
          hint:
            /* Le nombre seul, qu'elle soit dans ta liste ou non (24/10/2026). */
            n != null ? t("profile.studioAvatarCount", { count: n }) : null,
          thumb: a.cover ?? null,
          cover: true,
          dim: n === 0,
          hover: (on) => avHover(on ? a.mediaId : null),
          expand: false,
          run: () => {
            holdAnchor(`anime-av-${a.mediaId}`);
            setAvOpen(a.mediaId);
            avChars(a.mediaId);
            setCursor(0);
          },
        };
      };
      const at = avOpen == null ? -1 : liste.findIndex((a) => a.mediaId === avOpen);
      const gal: Section[] = [];
      if (avOpen != null) {
        const list = animeCharsCached(avOpen);
        gal.push({
          title: "",
          rows: [],
          node: (
            <AnimeHead
              anime={liste[at] ?? vus.current.get(avOpen) ?? null}
              count={list?.length ?? 0}
              countKey="profile.studioAvatarCount"
              anchor={`anime-av-${avOpen}`}
              onClose={() => {
                holdAnchor(`anime-av-${avOpen}`);
                setAvOpen(null);
                setCursor(0);
              }}
              t={t}
            />
          ),
        });
        if (list == null) gal.push(wait(""));
        else if (list.length) gal.push({ title: "", rows: [], node: charTiles(list) });
        else
          gal.push({
            title: "",
            rows: [{ key: "no-char", label: t("profile.studioAvatarNoChars"), icon: UserCircleIcon, disabled: true }],
          });
        for (const g of gal) g.panel = true;
      }
      const titre = t("profile.studioAvatarFromAnimes");
      if (at < 0) out.push(...gal, { title: titre, rows: liste.map(ligne) });
      else
        out.push(
          { title: titre, rows: liste.slice(0, at).map(ligne), heading: true },
          ...gal,
          { title: "", rows: liste.slice(at + 1).map(ligne) },
        );
      return out;
    }

    if (scope === "badges") {
      const chosen = (draft.badges ?? []).filter((id) => BY_ID[id] && earned?.[id]);
      const nameOf = (id: string) => t(`badges.${id}.name`);
      const rank = (id: string) => RARITY_ORDER.indexOf(BY_ID[id].rarity);
      const all = Object.keys(earned ?? {}).filter((id) => BY_ID[id]);
      if (!all.length) {
        return [{ title: t("profile.studioBadgesNone"), rows: [], node: <span /> }];
      }
      const at = (id: string) => earned?.[id] ?? 0;
      const owned = all
        .filter((id) => match(nameOf(id)) && (badgeRarity === "all" || BY_ID[id].rarity === badgeRarity))
        .sort((a, b) => rank(b) - rank(a) || at(b) - at(a));
      return [
        {
          title: t("profile.studioBadgesSection"),
          rows: [],
          /* Toute la hauteur de la colonne, et c'est la GRILLE qui défile
             (cf. BadgePicker) : le titre, la consigne, les trois places et le
             menu de rareté restent en place pendant qu'on cherche un badge. */
          grow: true,
          fill: true,
          node: (
            <div className="flex min-h-0 flex-1 flex-col gap-3">
              <BadgePicker
                /* La taille des badges SUR LE PROFIL — même curseur que les
                   tailles d'avatar et de pseudo (`as-range`), double-clic = 100 %. */
                footer={
                  <div className="grid gap-1.5 pt-1">
                    <span className="flex items-center justify-between font-karla text-[11px] font-bold uppercase tracking-[.12em] text-white/45">
                      {t("profile.studioBadgeScale", "Taille sur le profil")}
                      <span className="whitespace-nowrap rounded-md bg-white/[0.07] px-1.5 py-0.5 normal-case tracking-normal text-white/80">
                        {draft.badgeScale ?? 100} %
                      </span>
                    </span>
                    <span className="as-range relative block h-4 w-full">
                      <span className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-white/[0.14]" />
                      <span
                        className="absolute left-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-action"
                        style={{
                          width: `${(((draft.badgeScale ?? 100) - SCALE_MIN) / (SCALE_MAX - SCALE_MIN)) * 100}%`,
                        }}
                      />
                      <input
                        type="range"
                        min={SCALE_MIN}
                        max={SCALE_MAX}
                        step={5}
                        value={draft.badgeScale ?? 100}
                        onChange={(e) => patch({ badgeScale: clampScale(e.target.value) })}
                        onDoubleClick={() => patch({ badgeScale: 100 })}
                        style={{ pointerEvents: "auto" }}
                        aria-label={t("profile.studioBadgeScale", "Taille sur le profil")}
                      />
                    </span>
                  </div>
                }
                hint={
                  <p className="text-xs leading-relaxed text-white/55">
                    {t(touch ? "profile.studioBadgesHintTouch" : "profile.studioBadgesHint", { max: FEATURED_MAX })}
                  </p>
                }
                owned={owned}
                chosen={chosen}
                cols={badgeCols}
                onChange={(next) => patch({ badges: next })}
                nameOf={nameOf}
                t={t}
                toolbar={
                  <>
                    {/* Le même menu de rareté que l'onglet Badges : pastilles
                        aux couleurs des anneaux, « Toutes » en roue. */}
                    <div className="relative z-20 flex items-center gap-2">
                      <Dropdown
                        className="as-dd-full w-[200px]"
                        label={t("badges.ui.rarityFilter.label")}
                        value={badgeRarity}
                        choices={[
                          {
                            value: "all",
                            label: t("badges.ui.rarityFilter.all"),
                            swatch: `conic-gradient(${RARITY_ORDER.map((r) => RING_HUE[r]).join(", ")}, ${RING_HUE.c})`,
                            /* La lueur de la roue, comme dans l'onglet Badges : une
                               ombre par rareté, décalée vers l'angle où la roue
                               porte sa couleur, à 22 % pour que leur somme vaille
                               la lueur d'une seule pastille (cf. ProfileBadges). */
                            glow: RARITY_ORDER.map((r, i) => {
                              const a = (i / RARITY_ORDER.length) * 2 * Math.PI;
                              return `${(Math.sin(a) * 1.5).toFixed(1)}px ${(-Math.cos(a) * 1.5).toFixed(1)}px 6px ${RING_HUE[r]}38`;
                            }).join(", "),
                          },
                          ...[...RARITY_ORDER].reverse().map((r) => ({
                            value: r,
                            label: t(`badges.ui.rarity.${r}`),
                            color: RING_HUE[r],
                            swatch: ringSwatch(r),
                          })),
                        ]}
                        onPick={(v) => setBadgeRarity(v as "all" | Rarity)}
                      />
                      {/* La disposition, tout à droite : le bouton de densité de
                          la galerie d'illustrations — un bouton, trois crans
                          (1, 3, 5 par ligne), la grille de l'icône dit le cran. */}
                      <button
                        type="button"
                        onClick={() => setBadgeDens((d) => ((d % 3) + 1) as Densite)}
                        title={t(`profile.studioDensite_${badgeDens}`)}
                        aria-label={t(`profile.studioDensite_${badgeDens}`)}
                        className="group ml-auto grid h-[2.35rem] w-[2.35rem] shrink-0 place-items-center rounded-xl bg-white/[0.04] text-white/60 ring-1 ring-white/[0.06] transition-colors hover:bg-white/[0.08] hover:text-white"
                      >
                        <span className="grid place-items-center transition-transform duration-150 group-active:scale-90">
                          <span
                            className="grid place-items-center transition-transform duration-300 ease-[cubic-bezier(.3,.7,.2,1)]"
                            style={{ transform: `rotate(${(badgeDens - 1) * 90}deg)` }}
                          >
                            <DensiteIcon d={badgeDens} className="h-4 w-4" />
                          </span>
                        </span>
                      </button>
                    </div>
                    {owned.length ? null : (
                      <p className="px-2 py-6 text-center font-karla text-sm text-white/45">
                        {t("profile.studioNoResult")}
                      </p>
                    )}
                  </>
                }
              />
            </div>
          ),
        },
      ];
    }

    /* ── Les agencements ──────────────────────────────────────────────────
       Cinq dispositions du même matériel, en vignettes : un plan de la page
       entière en squelette gris (LayoutThumb). Le plan dit où tombe chaque
       pièce ; la page, derrière, montre le résultat en direct. */
    if (scope === "layout") {
      const current = draft.layout ?? "band";
      /* Une ligne par agencement, les unes sous les autres : la vignette à
         gauche, son nom et sa phrase à droite. Dans la colonne de la scène les
         cinq lignes se partagent TOUTE la hauteur du menu (`grow`), et la
         vignette grandit avec sa ligne en gardant son format. Réduit, le studio
         n'a pas de hauteur à donner : les lignes prennent celle de leur
         vignette. */
      const tall = !mini;
      /* La taille de l'avatar et du pseudo : un facteur sur les tailles de
         l'agencement, le même curseur que le flou (`as-range`). */
      const scaleSlider = (key: "avatarScale" | "nameScale", label: string) => {
        const v = draft[key] ?? 100;
        return (
          <div key={key} className="grid gap-1.5">
            <span className="flex items-center justify-between font-karla text-[11px] font-bold uppercase tracking-[.12em] text-white/45">
              {label}
              <span className="whitespace-nowrap rounded-md bg-white/[0.07] px-1.5 py-0.5 normal-case tracking-normal text-white/80">
                {v} %
              </span>
            </span>
            <span className="as-range relative block h-4 w-full">
              <span className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-white/[0.14]" />
              <span
                className="absolute left-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-action"
                style={{ width: `${((v - SCALE_MIN) / (SCALE_MAX - SCALE_MIN)) * 100}%` }}
              />
              <input
                type="range"
                min={SCALE_MIN}
                max={SCALE_MAX}
                step={5}
                value={v}
                onChange={(e) => patch({ [key]: clampScale(e.target.value) })}
                onDoubleClick={() => patch({ [key]: 100 })}
                style={{ pointerEvents: "auto" }}
                aria-label={label}
              />
            </span>
          </div>
        );
      };
      out.push({
        /* Sans intitulé : le menu s'appelle déjà « Agencement » (16/10/2026). */
        title: "",
        rows: [],
        grow: true,
        fill: true,
        node: (
          <div className={`flex flex-col gap-4 ${tall ? "min-h-0 flex-1" : ""}`}>
          <div className="grid grid-cols-2 gap-4 px-1">
            {scaleSlider("avatarScale", t("profile.studioAvatarScale"))}
            {scaleSlider("nameScale", t("profile.studioNameScale"))}
          </div>
          <div
            className={`grid gap-2 ${tall ? "min-h-0 flex-1" : ""}`}
            style={tall ? { gridTemplateRows: `repeat(${HERO_LAYOUTS.length}, minmax(4.5rem, 1fr))` } : undefined}
          >
            {HERO_LAYOUTS.map((id) => {
              const on = current === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => patch({ layout: id })}
                  className={`group flex min-h-0 items-stretch gap-3 rounded-xl p-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 ${
                    on ? "bg-action/15 ring-2 ring-action" : "bg-white/[0.03] ring-1 ring-white/10 hover:bg-white/[0.07]"
                  }`}
                >
                  <span
                    className={`block shrink-0 transition-transform duration-200 group-hover:scale-[1.02] ${
                      tall ? "aspect-[16/10] h-full max-w-[55%]" : "w-36"
                    }`}
                  >
                    <LayoutThumb
                      layout={id}
                      avatar={identity.avatar}
                      name={identity.name}
                      stats={statsKey ? statsKey.split("\u0001") : undefined}
                      fill={tall}
                    />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col justify-center gap-1 py-1 pr-1">
                    <span
                      className={`flex items-center justify-between gap-2 font-karla text-[15px] font-bold ${
                        on ? "text-white" : "text-white/80"
                      }`}
                    >
                      {t(`profile.studioLayout_${id}`)}
                    </span>
                    <span className="as-layout-hint text-xs leading-snug text-white/50">
                      {t(`profile.studioLayoutHint_${id}`)}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          </div>
        ),
      });
    }

    /* ── Les widgets (07/11/2026, Luc) ─────────────────────────────────────
       La bibliothèque de blocs dans la colonne : une case 1×2 (une ligne de
       haut, deux de large) par widget, son aperçu et un « + » qui le pose —
       une coche s'il est déjà sur le profil (lib/profile/widgetBridge). */
    if (scope === "widgets") {
      const { posed, add } = widgets;
      out.push({
        title: "",
        rows: [],
        node: (
          <div className="flex flex-col gap-3 px-1">
            {/* L'APERÇU DE CHAQUE WIDGET (07/11/2026, Luc), un par rangée pour
                qu'il se lise ; un clic l'ajoute à la fin du profil et la vue
                descend jusqu'à lui — déjà posé, elle y descend seulement. */}
            <div className="relative">
              {/* HORS DE L'APERÇU (08/11/2026, Luc) : la liste garde son
                  visuel (tailles, liserés, barre de défilement) ; un voile
                  grisé et flouté la couvre, le message au milieu de la colonne
                  visible (collant). La molette et le doigt sont bloqués sur le
                  voile : la liste ne défile plus dessous. */}
              {veil === "off" ? null : (
                /* LE FLOU ET L'OMBRE SONT SÉPARÉS (08/11/2026, Luc, après
                   plusieurs essais) :
                   - le FLOU est ce voile commun (`backdrop-filter`), qui
                     déborde de 12 px et s'y estompe : il floute les liserés
                     roses jusqu'à leur bord sans arête, et un flou ne se voit
                     pas sur le fond uni de la colonne ;
                   - l'OMBRE est dans chaque case (WidgetMenuTile), à sa forme :
                     posée ici, elle débordait en noir sur la colonne.
                   Jamais de `filter` sur la liste : il éteint le fond dépoli
                   des cartes. Le voile porte aussi le message et bloque le
                   défilement. */
                <>
                <div
                  ref={veilFadeIn}
                  data-widgets-veil
                  /* Le FLOU, à z-20 et AVANT les cases : l'ombre des cases
                     (z-20, posée après) reste au-dessus de lui, nette à leur
                     forme. Passé au-dessus, il floutait leurs bords sombres en
                     halo autour des liserés (08/11/2026, Luc). */
                  className="pointer-events-none absolute -inset-3 z-20 backdrop-blur-[2.5px]"
                  style={{
                    maskImage:
                      "linear-gradient(to right, transparent, #000 12px, #000 calc(100% - 12px), transparent), linear-gradient(to bottom, transparent, #000 12px, #000 calc(100% - 12px), transparent)",
                    maskComposite: "intersect",
                    WebkitMaskImage:
                      "linear-gradient(to right, transparent, #000 12px, #000 calc(100% - 12px), transparent), linear-gradient(to bottom, transparent, #000 12px, #000 calc(100% - 12px), transparent)",
                    WebkitMaskComposite: "source-in",
                  }}
                />
                <div
                  ref={blockScroll}
                  data-widgets-veil
                  /* Le MESSAGE, sur sa propre couche au-dessus de tout (z-40) :
                     transparente, elle bloque aussi la molette et la barre de
                     défilement. En sortie, elle laisse déjà passer le pointeur. */
                  className={`absolute inset-0 z-40 ${veil === "out" ? "pointer-events-none" : ""}`}
                >
                  <div className="sticky top-[34%] flex justify-center px-3 py-6">
                  {/* Un `border` et pas un `ring` : le ring prenait ici une
                      teinte bleue (08/11/2026, Luc). */}
                  <div ref={lockMessageIn} className="max-w-[20rem] rounded-2xl border border-solid border-[rgba(255,255,255,0.15)] as-menu-bg px-6 py-5 text-center shadow-[0_16px_40px_rgba(0,0,0,0.6)] outline-none">
                      <WidgetAddIcon className="mx-auto mb-2.5 h-8 w-8 text-white/50" />
                      <p className="font-outfit text-lg font-bold leading-snug text-white">
                        {t("profile.studioWidgetsOffTabTitle")}
                      </p>
                      <p className="mt-1.5 font-karla text-[13px] leading-snug text-white/65">
                        {t("profile.studioWidgetsOffTab")}
                      </p>
                  </div>
                  </div>
                </div>
                </>
              )}
              <div className="as-widget-lib grid gap-2.5">
              {BLOCKS.map((b) => {
                const on = posed.has(b.id);
                return (
                  <WidgetMenuTile
                    key={b.id}
                    id={b.id}
                    label={t(`profile.blocks.${b.id}.title`)}
                    desc={t(`profile.blocks.${b.id}.desc`)}
                    on={on}
                    disabled={!add}
                    shaded={veil !== "off"}
                    preview={widgets.preview}
                    onAdd={() => add?.(b.id)}
                    badge={
                      <span
                        className={`grid h-7 w-7 place-items-center rounded-full shadow-[0_4px_12px_rgba(0,0,0,.45)] transition-colors ${
                          on ? "bg-action text-white" : "bg-black/60 text-white/80 group-hover/tile:bg-action group-hover/tile:text-white"
                        }`}
                        aria-hidden
                      >
                        {on ? <CheckIcon className="h-4 w-4" /> : <PlusIcon className="h-4 w-4" strokeWidth={2.4} />}
                      </span>
                    }
                  />
                );
              })}
              </div>
            </div>
          </div>
        ),
      });
      return out;
    }

    /* ── L'onglet Import : la première case importe, les suivantes se portent
       (même grille que les imports d'avatar, en 16/9 comme les fonds). */
    if (scope === "upload") {
      const full = bgImports.length >= MAX_IMPORTS;
      const tileCls = "relative aspect-video w-full overflow-hidden rounded-xl bg-primary";
      const importTile = (
        <div key="bg-new" className="flex flex-col gap-1.5">
          <input
            ref={bgFile}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif,image/avif,video/mp4,video/webm"
            className="hidden"
            onChange={(e) => void onBgFile(e.target.files?.[0])}
          />
          <button
            type="button"
            onClick={() => bgFile.current?.click()}
            disabled={bgImporting || full}
            title={full ? t("profile.studioAvatarImportFull", { max: MAX_IMPORTS }) : undefined}
            className="group/imp grid aspect-video w-full place-items-center rounded-xl border border-dashed border-white/20 text-white/55 transition-colors enabled:hover:border-action/70 enabled:hover:bg-action/[0.06] enabled:hover:text-white disabled:opacity-40"
          >
            {bgImporting ? (
              <span className="h-6 w-6 animate-spin rounded-full border-2 border-white/25 border-t-action" />
            ) : (
              <PlusIcon className="h-7 w-7" strokeWidth={1.6} />
            )}
          </button>
          <span className="truncate px-0.5 text-center font-karla text-[11px] font-bold text-white/55">
            {full ? t("profile.studioAvatarImportFull", { max: MAX_IMPORTS }) : t("profile.studioBgImport")}
          </span>
        </div>
      );
      const tile = (im: BgImport) => {
        const on = draft.url === im.url;
        const label = im.name || t("profile.studioBgImported");
        return bgImpEdit ? (
          <div key={`bg-${im.id}`} className="relative flex flex-col gap-1.5">
            <span className={tileCls}>
              <MediaThumb src={im.poster ?? im.url} lazy className="absolute inset-0 h-full w-full object-cover" />
            </span>
            <input
              value={im.name ?? ""}
              placeholder={t("profile.studioBgImported")}
              maxLength={40}
              aria-label={t("profile.studioBgImportRename")}
              onChange={(e) => {
                const v = e.target.value;
                setBgImports((l) => writeBgImports(l.map((x) => (x.id === im.id ? { ...x, name: v || undefined } : x))));
                if (on) patch({ title: v.trim() || null });
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
                e.stopPropagation();
              }}
              className="w-full min-w-0 rounded-md border border-dashed border-white/25 bg-transparent px-1.5 py-0.5 text-center font-karla text-[11px] font-bold text-white outline-none transition-colors placeholder:text-white/40 hover:border-white/45 focus:border-action focus:bg-white/[0.06]"
            />
            <button
              type="button"
              onClick={() => {
                setBgImports((l) => writeBgImports(l.filter((x) => x.id !== im.id)));
                /* Porté : le profil retombe sur son fond automatique, au lieu
                   de pointer un fichier qui n'existe plus. */
                if (on) patch({ kind: "banner", url: null, source: null, animeId: null, title: null });
                void deleteUpload(im.url);
                if (im.poster) void deleteUpload(im.poster);
              }}
              title={t("profile.studioAvatarImportRemove")}
              aria-label={t("profile.studioAvatarImportRemove")}
              className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-red-500/90 text-white shadow ring-1 ring-black/30 transition-colors hover:bg-red-500"
            >
              <XMarkIcon className="h-3.5 w-3.5" strokeWidth={2.4} />
            </button>
          </div>
        ) : (
          <button
            key={`bg-${im.id}`}
            type="button"
            title={label}
            aria-label={label}
            aria-pressed={on}
            onClick={() => wearBg(im)}
            className="group/bg flex flex-col gap-1.5 text-left"
          >
            <span className={`${tileCls} ${on ? "ring-2 ring-inset ring-action" : "ring-1 ring-inset ring-white/10"}`}>
              <MediaThumb
                src={im.poster ?? im.url}
                lazy
                className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover/bg:scale-[1.04]"
              />
              {isVideoUpload(im.url) ? (
                <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1 py-px font-karla text-[9px] font-bold uppercase tracking-wide text-white/85">
                  {t("profile.studioBgVideo")}
                </span>
              ) : null}
            </span>
            <span className={`truncate px-0.5 text-center font-karla text-[11px] font-bold ${on ? "text-white" : "text-white/70"}`}>
              {label}
            </span>
          </button>
        );
      };
      out.push({
        title: t("profile.studioAvatarImports"),
        rows: [],
        fold: {
          open: bgImpOpen,
          toggle: () => {
            setBgImpEdit(false);
            setBgImpOpen((o) => !o);
          },
          count: `${bgImports.length}/${MAX_IMPORTS}`,
          edit: bgImports.length ? { on: bgImpEdit, toggle: () => setBgImpEdit((e) => !e) } : undefined,
        },
        node: bgImpOpen ? (
          <>
            {/* La recherche filtre les imports par leur nom ; la case
                « Importer » reste toujours là. */}
            <div className="grid grid-cols-2 gap-2">
              {[importTile, ...bgImports.filter((im) => match(im.name || t("profile.studioBgImported"))).map(tile)]}
            </div>
            <p className="px-1 pt-2.5 font-karla text-[11px] leading-snug text-white/40">{t("profile.studioBgImportHint")}</p>
          </>
        ) : undefined,
      });
      return out;
    }

    if (scope !== "music" && scope !== "layout" && !ready) {
      out.push({
        title: t(`profile.studioKind_${scope}`),
        rows: [
          {
            key: "soon",
            label: t(`profile.studioSoon_${scope}`),
            hint: t("profile.studioSoonHint"),
            icon: KIND_ICON[scope as DressingKind],
            disabled: true,
          },
        ],
      });
    }

    if (scope === "color") {
      /* En pastilles à la suite, comme le choix du thème dans les réglages :
         huit couleurs empilées en huit lignes, c'était huit fois « Couleur du
         site » à lire pour choisir ce qui se voit d'un coup d'œil. Même taille,
         même anneau blanc sur la couleur retenue qu'aux réglages. */
      const swatches = [accent, ...ACCENT_PRESETS.filter((c) => c !== accent)].filter((c) =>
        match(c),
      );
      /* Un seul bloc pour tout l'onglet : le carré à gauche, et à sa droite les
         couleurs de base, le mur de nuances et la valeur. Le sélecteur en
         pleine largeur faisait 700 px de haut dans un panneau qui en offre 390
         — ici l'ensemble tient sous 250. */
      const baseSwatches = swatches.length ? (
        <div>
          <p className="pb-2 font-karla text-[11px] font-bold uppercase tracking-[.12em] text-white/35">
            {t("profile.studioColorSection")}
          </p>
          {/* Une seule rangée de colonnes égales : en `flex-wrap`, la dernière
              pastille tombait seule sur une seconde ligne dès que la colonne
              rétrécissait. */}
          <div
            className="grid items-center gap-2"
            style={{ gridTemplateColumns: `repeat(${swatches.length}, minmax(0, 1fr))` }}
          >
            {swatches.map((c) => {
              const on = draft.kind === "color" && draft.color?.toLowerCase() === c.toLowerCase();
              return (
                <button
                  key={c}
                  type="button"
                  title={c === accent ? `${t("profile.studioColorTheme")} · ${c}` : c}
                  aria-label={c}
                  onClick={() =>
                    patch({ kind: "color", color: c, url: null, source: null, animeId: null, title: null })
                  }
                  className={`aspect-square w-full max-w-9 justify-self-center rounded-full transition-transform hover:scale-110 ${
                    on ? "ring-2 ring-white ring-offset-2 ring-offset-[#14161c]" : ""
                  }`}
                  style={{ background: c }}
                />
              );
            })}
          </div>
        </div>
      ) : null;
      out.push({
        title: "",
        rows: [],
        node: (
          <ColorPicker
            wide
            header={baseSwatches}
            value={isHexColor(draft.color) ? draft.color! : accent}
            onChange={(hex) =>
              patch({ kind: "color", color: hex, url: null, source: null, animeId: null, title: null })
            }
          />
        ),
      });
      /* Les motifs, dessinés dans la couleur courante : on choisit sur le rendu
         réel, pas sur une vignette générique. « Aucun » rend l'aplat. */
      const tint = isHexColor(draft.color) ? draft.color! : accent;
      const current = draft.kind === "color" ? draft.pattern ?? null : null;
      const zoom = clampPatternZoom(draft.patternZoom);
      const speed = clampPatternSpeed(draft.patternSpeed);
      const withPattern: Partial<Dressing> = current
        ? {}
        : { kind: "color", color: tint, pattern: PATTERN_IDS[0], url: null, source: null, animeId: null, title: null };
      out.push({
        title: t("profile.studioPatternSection"),
        rows: [],
        grow: true,
        node: (
          <div className={`grid gap-2.5 ${!mini && scope ? "min-h-0 flex-1 grid-rows-[minmax(0,1fr)_auto]" : ""}`}>
          {/* Les vignettes prennent la place que le sélecteur de couleur laisse
              dans la colonne (PatternGrid) : rien à faire défiler. */}
          <PatternGrid count={PATTERN_IDS.length + 1} fill={!mini && !!scope}>
            {[null, ...PATTERN_IDS].map((id) => {
              const name = id ? t(`profile.studioPatterns.${id}`) : t("profile.studioPatternNone");
              return (
                <button
                  key={id ?? "none"}
                  type="button"
                  title={name}
                  aria-label={name}
                  aria-pressed={current === id}
                  onClick={() =>
                    patch({ kind: "color", color: tint, pattern: id, url: null, source: null, animeId: null, title: null })
                  }
                  /* La vignette choisie : une bordure `action` de 2 px, À
                     L'INTÉRIEUR (`ring-inset`). L'anneau blanc fin d'avant se
                     perdait dans les motifs ; un anneau extérieur décalé, lui,
                     débordait sur les voisines (l'écart n'est que de 6 px). */
                  className={`aspect-[3/2] rounded-md transition-transform hover:scale-[1.04] ${
                    current === id
                      ? /* « Aucun motif » est un aplat de la couleur : une
                           bordure `action` s'y fondrait, elle y est blanche. */
                        `ring-2 ring-inset ${id ? "ring-action" : "ring-white"}`
                      : "ring-1 ring-white/10"
                  }`}
                  style={{ background: id ? patternBackground(id, tint, 1.5) : tint }}
                />
              );
            })}
          </PatternGrid>
          {/* Toujours affichés ET actifs. Grisés sur l'aplat, ils passaient pour
              cassés (13/10/2026) : sur l'aplat, toucher un réglage pose donc le
              premier motif, pour que le geste ait un effet visible. */}
          {(
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5 px-1">
              {/* Les deux réglages CÔTE À CÔTE, chacun sa moitié : sur deux
                  lignes, l'œil faisait l'aller-retour d'un bout à l'autre de la
                  colonne. Ils passent l'un sous l'autre si la place manque. */}
              <div className="flex min-w-[12rem] flex-1 items-center gap-2.5">
                {/* Zoom au dixième : un pas de ×0,5 sautait trop d'un coup. */}
                <span className="font-karla text-[11px] font-bold uppercase tracking-[.12em] text-white/35">
                  {t("profile.studioPatternZoom")}
                </span>
                <StudioRange
                  value={zoom}
                  min={PATTERN_ZOOM_MIN}
                  max={PATTERN_ZOOM_MAX}
                  step={PATTERN_ZOOM_STEP}
                  onChange={(v) => patch({ ...withPattern, patternZoom: clampPatternZoom(v) })}
                  label={t("profile.studioPatternZoom")}
                />
                <span className="w-14 shrink-0 rounded-md bg-white/[0.07] py-0.5 text-center font-karla text-[11px] font-bold tabular-nums text-white/80">
                  ×{zoom.toFixed(1)}
                </span>
              </div>
              <div className="flex min-w-[15rem] flex-1 items-center gap-2.5">
                {/* L'intitulé, PUIS l'interrupteur : on lit ce qu'on bascule. */}
                <span className="font-karla text-[11px] font-bold uppercase tracking-[.12em] text-white/35">
                  {t("profile.studioPatternAnim")}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={!!draft.patternAnim}
                  aria-label={t("profile.studioPatternAnim")}
                  title={t("profile.studioPatternAnim")}
                  onClick={() => patch({ ...withPattern, patternAnim: !draft.patternAnim })}
                  className={`relative h-[18px] w-8 shrink-0 rounded-full transition-colors ${
                    draft.patternAnim ? "bg-action" : "bg-white/[0.16]"
                  }`}
                >
                  <span
                    className={`absolute left-0.5 top-0.5 h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                      draft.patternAnim ? "translate-x-[14px]" : ""
                    }`}
                  />
                </button>
                {/* La vitesse ne sert qu'animé : grisée sinon, mais à sa place,
                    pour que la ligne ne saute pas quand on bascule. */}
                <div
                  className={`flex min-w-0 flex-1 items-center gap-2.5 ${
                    draft.patternAnim ? "" : "pointer-events-none opacity-35"
                  }`}
                >
                  <StudioRange
                    value={speed}
                    min={PATTERN_SPEED_MIN}
                    max={PATTERN_SPEED_MAX}
                    step={1}
                    onChange={(v) => patch({ patternSpeed: clampPatternSpeed(v) })}
                    label={t("profile.studioPatternSpeed")}
                  />
                  <span className="w-14 shrink-0 rounded-md bg-white/[0.07] py-0.5 text-center font-karla text-[11px] font-bold tabular-nums text-white/80">
                    {speed} px/s
                  </span>
                </div>
              </div>
            </div>
          )}
          </div>
        ),
      });
    }

    /* ── Les illustrations ────────────────────────────────────────────────
       Bannière et Image marchent comme l'onglet Vidéo : la liste des animés,
       puis les illustrations de celui qu'on ouvre. Elles montraient jusqu'ici
       les seules illustrations de l'anime du PROFIL, sans aucun moyen d'en
       atteindre un autre — la recherche filtrait des images, qui n'ont pas de
       nom, donc elle ne rendait jamais rien.

       Et elles sont RANGÉES PAR NATURE, sous les noms que la fiche anime leur
       donne déjà (`anime.artType.*`) : un visuel clé, une miniature et une
       miniature de saison n'ont ni le même cadrage ni le même usage, et une
       grille indistincte obligeait à les reconnaître à l'œil. */
    if (scope === "banner" || scope === "image") {
      /* CHAQUE ONGLET NE MONTRE QUE CE QU'IL SAIT PORTER, et `familles` fait
         les deux choses à la fois : elle dit ce qui entre et dans quel ordre.
         Les deux onglets ont d'abord tout montré, au motif qu'« il en manque »
         — mais tout montrer a son propre défaut : une bande de profil fait
         1900 px de large pour 300 de haut, et une affiche 2:3 ou un disque
         rond n'y entrent que rognés au point de ne plus rien représenter.

         Bannière : les seuls formats en bande. Image : la pleine page, d'où
         sortent les formats qui n'y tiennent pas, pour DEUX raisons distinctes.

         Le cadrage : une affiche 2:3, un disque rond, une bande de 1000×185
         n'entrent dans une pleine page que rognés au point de ne plus rien
         représenter. Le fond transparent : clear art, logo et art de personnage
         sont des calques faits pour être POSÉS sur une image, pas pour en être
         une — ils donnaient une plaque vide avec un titre ou un personnage qui
         flotte au milieu.

         Et la résolution, traitée juste en dessous. */
      const LARGE: string[] = ["banner", "seasonbanner", "anilist"];
      /* LA PLEINE PAGE NE DESCEND PAS SOUS LE FULL HD, et c'est un critere de
         qualite a part entiere : une plaque de profil fait ~1900 px de large,
         donc une image plus etroite y est AGRANDIE, et un agrandissement ne
         s'ameliore jamais. La miniature et la miniature de saison font
         1000x562 par specification fanart.tv — 1,9x d'etirement. Elles
         sortent.
         Restent les deux formats qui tiennent : `background` (1920x1080 pile,
         impose par fanart.tv) et `wallpaper`, en tete parce que c'est le seul
         a monter AU-DESSUS — jusqu'a 7680x4320.
         L'onglet Illustrations de la fiche, lui, garde tout : on y parcourt
         des illustrations, on n'y choisit pas un fond. Une miniature de
         1000x562 y est parfaitement legitime a sa taille. */
      const PLEIN: string[] = ["wallpaper", "background"];
      const familles = scope === "banner" ? LARGE : PLEIN;

      /* EN ACCORDÉON (13/10/2026) : la liste des animés reste à l'écran, et
         celui qu'on ouvre déplie sa galerie SOUS SA LIGNE. Plus d'aller-retour
         entre deux écrans pour comparer deux titres. Un seul ouvert à la fois :
         la galerie tient sur les sources d'UN anime (`pick`). `artRoot` garde la
         ligne ouverte quand le sélecteur de saison fait changer `pick` vers une
         saison absente de la liste. */
      const ouvert = pick == null ? null : artRoot ?? pick;
      /* Ta liste d'abord, puis ce qu'AniList trouve en plus ; et la ligne
         ouverte reste, même quand la recherche ne la trouve plus. */
      const dansListe = new Set(animes.map((a) => a.mediaId));
      const liste = animes.filter((a) => titleMatch(a.title, q) || a.mediaId === ouvert);
      const ailleurs = found.filter((a) => !dansListe.has(a.mediaId));
      const ouvertAilleurs =
        ouvert != null && !dansListe.has(ouvert) && !ailleurs.some((a) => a.mediaId === ouvert)
          ? vus.current.get(ouvert)
          : undefined;
      liste.push(...(ouvertAilleurs ? [ouvertAilleurs] : []), ...ailleurs);
      const ligne = (a: StudioAnime): Row => {
        /* Le compte exact une fois l'animé ouvert, sinon celui de la route
           groupée, réduit aux types que l'onglet garde. */
        const types = artTypes[a.mediaId];
        const n =
          artCompte.current.get(`${scope}:${a.mediaId}`) ??
          (types ? familles.reduce((s, f) => s + (types[f] || 0), 0) : undefined);
        const vide = n === 0;
        return {
        key: `anime-art-${a.mediaId}`,
        label: a.title,
        hint: vide
          ? t("profile.studioNoArt")
          : n != null
            ? t("profile.studioArtCount", { count: n })
            : null,
        thumb: a.cover ?? null,
        cover: true,
        dim: vide,
        hover: (on) => prefetchArt(on ? a.mediaId : null),
        selected: draft.animeId === a.mediaId && !!draft.url,
        expand: false,
        run: () => {
          holdAnchor(`anime-art-${a.mediaId}`);
          setPick(a.mediaId);
          setArtRoot(a.mediaId);
          setArtAll(false);
          setCursor(0);
        },
        };
      };
      const at = ouvert == null ? -1 : liste.findIndex((a) => a.mediaId === ouvert);
      const gal: Section[] = [];
      if (pick != null) {
        const cible = listedAnime;
        /* Trois provenances pour une seule galerie : fanart.tv (tous ses
           types), TMDB (fonds, affiches, logos — il couvre les titres que
           fanart.tv ignore), et ce que le profil connaît déjà de cet anime (la
           bannière AniList et son affiche). Dédoublonnage par URL : les trois
           se recoupent, et fanart.tv passe en premier parce que ses lignes sont
           classées par votes. */
        const vues = new Set<string>();
        /* DEUX URL PAR IMAGE, et c'est tout l'objet de `plein`. TMDB sert ses
           galeries en `w780` — une vignette — et l'image entiere sous
           `original`. Poser la vignette en fond de profil, c'est etirer 780 px
           sur 1900 : mesure du 08/09/2026, w780 = 780x439 pour 81 Ko quand
           l'original fait 1920x1080 pour 165 Ko. La tuile garde la vignette (on
           en affiche des centaines), le fond prend l'image.
           fanart.tv n'a pas ce probleme : son proxy sert deja le 1920x1080,
           simplement transcode en WebP. */
        /* `width`/`height` ne sont renseignes que par Wallhaven, seule source a
           les declarer. Ailleurs ils restent absents et `artPixels` deduit la
           resolution du type, ce que la specification de fanart.tv rend exact
           (cf. lib/images/artQuality.ts). */
        const galerie: Array<{
          url: string;
          plein: string;
          type: string;
          likes: number;
          width?: number;
          height?: number;
          /** La provenance, qui ordonne la planche : 0 fanart.tv, 1 TMDB,
              2 Wallhaven, 3 la galerie du profil. */
          src: number;
        }> = [];
        let src = 0;
        const ajouter = (
          url: string | null | undefined,
          type: string,
          likes = 0,
          plein?: string | null,
          width?: number,
          height?: number,
        ) => {
          if (!url || vues.has(url)) return;
          vues.add(url);
          galerie.push({ url, plein: plein || url, type, likes, width, height, src });
        };
        for (const a of collectArtworks(fanarts)) ajouter(a.url, a.type, a.likes || 0);
        src = 1;
        for (const a of tmdbArts) ajouter(a.url, a.type, a.likes || 0, a.fullUrl);
        /* Wallhaven en dernier : ses images sont trouvees par recherche texte
           et non par identifiant, donc ce sont les seules des trois qui
           puissent appartenir a un autre anime. La vignette pour la tuile, le
           fichier entier pour le fond — jusqu'a 7680x4320, ce qu'aucune des
           deux autres sources ne propose. */
        src = 2;
        for (const w of wallpapers)
          ajouter(w.url, w.type, w.likes || 0, w.fullUrl, w.width, w.height);
        /* Lu dans le cache, par l'id ouvert, et non dans `art` : ce dernier
           garde la réponse de l'anime PRÉCÉDENT jusqu'à l'arrivée de la
           nouvelle, et ses images s'affichaient sous le nouveau titre. `art`
           reste en dépendance : c'est lui qui annonce l'arrivée. */
        src = 3;
        for (const o of artCache.current.get(pick) ?? []) {
          ajouter(o.url, o.source === "cover" ? "poster" : o.source, o.likes || 0);
        }
        /* L'affiche de la liste arrive en `medium` — 230 px de large. La
           galerie la montre telle quelle (c'est une tuile) mais ce qui part en
           fond passe par la meme regle que partout ailleurs. */
        ajouter(cible?.cover, "poster", 0, pleineTaille(cible?.cover ?? null));

        /* Où se pose une image qu'on choisit : en bande ou en pleine page. La
           réponse tient dans `source`, que le profil relit ensuite (plateMode)
           — les formats que le stockage ne connaît pas se rangent donc sous le
           plus proche qu'il connaisse. */
        const rangement: Record<string, BannerOption["source"]> = {
          background: "background",
          thumb: "thumb",
          seasonthumb: "seasonthumb",
          banner: "banner",
          seasonbanner: "seasonbanner",
          anilist: "anilist",
          poster: "cover",
          seasonposter: "cover",
        };

        /* UNE SEULE GRILLE, sans intitulés. Le classement par nature reste,
           mais il ne se lit plus : il ne sert qu'à décider ce qui vient en
           premier — les formats de l'onglet, puis tout le reste. Des en-têtes
           tous les quatre images hachaient la planche en tranches, et on ne
           choisit pas une image à sa dénomination : on la reconnaît. */
        const rang = new Map(familles.map((f, i) => [f, i]));
        const rows = galerie
          /* Le filtre est ici, et pas au moment de collecter : les trois
             provenances se dédoublonnent par URL, et une même image peut
             arriver sous deux noms de type selon la source. On collecte tout,
             on ne montre que ce que l'onglet porte. */
          .filter((o) => rang.has(o.type))
          .sort(
            /* LE FORMAT D'ABORD, LA QUALITE ENSUITE — et non l'inverse. Ici,
               contrairement a l'onglet Illustrations de la fiche, le
               regroupement par nature est ce qui rend la planche lisible : on
               choisit un fond de profil dans une famille, pas dans un
               classement. `byQuality` departage a l'interieur d'une famille, ou
               il se reduit exactement aux votes tant que les dimensions sont
               fixes (fanart.tv) et classe les fonds d'ecran Wallhaven par
               resolution reelle entre eux. */
            /* FANART.TV EN TÊTE (14/10/2026, demande de Luc) : ses fonds
               sont faits pour un titre précis et classés par votes, là où
               Wallhaven est trouvé par recherche texte. Le format ordonnait
               seul, et `wallpaper` venant avant `background`, Wallhaven
               passait devant toute la galerie fanart.tv. La provenance
               d'abord, puis le format, puis la qualité. */
            (a, b) => a.src - b.src || rang.get(a.type)! - rang.get(b.type)! || byQuality(a, b),
          )
          .map((o) => ({
            key: o.url,
            label: cible?.title || "",
            /* Pas de compte de votes sur la tuile : il ne sert qu'au tri. */
            hint: null,
            thumb: o.url,
            selected: draft.url === o.url,
            run: () =>
              patch({
                kind: scope as "banner" | "image",
                url: o.plein,
                color: null,
                /* Où se pose l'image — bandeau ou pleine page — reste décidé
                   par sa nature, même si elle ne s'affiche plus. */
                source: rangement[o.type] ?? "background",
                animeId: cible?.mediaId ?? null,
                title: cible?.title ?? null,
              }),
          }));
        /* LE COMPTE DU TITRE, pas de ce qui est chargé : Wallhaven arrive par
           pages de 24, et compter les lignes reçues donnait « 29 » dans
           l'en-tête quand la liste, elle, annonçait « 140 » (15/10/2026). Le
           même calcul sert à l'en-tête, au fondu et au sous-titre de la ligne. */
        const total =
          scope === "image"
            ? galerie.filter((o) => rang.has(o.type) && o.type !== "wallpaper").length +
              Math.max(facettes.tout, wallpapers.length)
            : rows.length;

        /* L'en-tête de l'animé ouvert EST sa ligne de l'accordéon : un clic
           dessus le replie. */
        gal.push({
          title: "",
          node: (
            <AnimeHead
              anime={cible}
              count={total}
              countKey="profile.studioArtCount"
              anchor={`anime-art-${ouvert}`}
              onClose={() => {
                holdAnchor(`anime-art-${ouvert}`);
                setPick(null);
                setCursor(0);
              }}
              t={t}
            />
          ),
          rows: [],
        });
        /* La planche apparaît dès que fanart.tv est là, sans attendre la
           galerie du profil (/api/v2/profile-banner, la plus lente : elle passe
           par AniList). Celle-ci n'apporte que la bannière AniList et l'affiche,
           rangées en DERNIER par `rang`, ou des doublons de fanart.tv écartés
           par URL : leur arrivée allonge la planche sans la réordonner.
           fanart.tv en échec (`null` sans requête en vol) : on attend alors la
           galerie du profil avant de conclure qu'il n'y a rien. */
        const enRoute = fanartsLoading || (fanarts == null && !artCache.current.has(pick));
        const complet = !enRoute && !loading && artCache.current.has(pick) && !wallLoading;
        /* Wallhaven se déroule par pages de 24 : compté à son total (`tout`),
           comme le fait la route groupée, et non à ce qui est déjà chargé. */
        if (complet)
          artCompte.current.set(`${scope}:${pick}`, total);
        if (rows.length && !enRoute) {
          /* TRIER LES FONDS D'ÉCRAN PAR NATURE, avant la grille.

             Ce sont les seules images de la planche qui portent des facettes :
             elles viennent des tags Wallhaven, et ni fanart.tv ni TMDB n'ont de
             vocabulaire. C'est ici qu'elles servent le plus — on ouvre le studio
             pour choisir UNE image, et pouvoir dire « des illustrations, pas des
             captures » ou « avec le personnage » est exactement la question
             qu'on se pose à ce moment-là.

             Une rangée de puces, pas cinq lignes : dans l'accordéon, chaque
             ligne de plus repousse les animés suivants hors de vue. Seulement
             celles qui mènent quelque part — une facette vide ne ferait rien. */
          if (scope === "image" && facettes.tout > 0) {
            const proposables = (
              ["tout", "illustration", "capture", "personnage", "paysage"] as const
            ).filter((f) => f === "tout" || facettes[f] > 0);
            if (proposables.length > 1) {
              gal.push({
                title: "",
                rows: [],
                node: (
                  <div className="flex flex-wrap gap-1.5 px-1 pt-1">
                    {proposables.map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setFacette(f)}
                        aria-pressed={facette === f}
                        className={`rounded-full px-2.5 py-1 font-karla text-[12px] font-bold transition-colors ${
                          facette === f
                            ? "bg-action text-white"
                            : "bg-white/[0.06] text-white/65 hover:text-white"
                        }`}
                      >
                        {t(`anime.artFacet.${f}`)}
                        <span className="ml-1 opacity-60">{facettes[f]}</span>
                      </button>
                    ))}
                  </div>
                ),
              });
            }
          }
          /* Six images d'abord : l'animé ouvert ne doit pas chasser les
             suivants de la colonne. Le reste se déroule sur demande. */
          /* Trois rangées, quelle que soit la densité. */
          const APERCU = mini ? 6 : densite * 3;
          const court = !artAll && rows.length > APERCU;
          /* PAS DE TROU EN BAS DE LA GRILLE. Tant qu'il reste des images à
             charger, on n'en montre qu'un multiple du nombre de colonnes : la
             dernière rangée est pleine, et l'image en trop arrive avec la page
             suivante. Dans la colonne, 2 tuiles par rangée (1 en bande) ; en
             pleine largeur la grille passe de 2 à 4 colonnes, d'où 12, qui
             tombe juste dans les trois cas. */
          const cols = mini ? 12 : densite;
          const encore = !court && wallHasMore;
          const montre = court
            ? rows.slice(0, APERCU)
            : encore
              ? rows.slice(0, Math.max(cols, rows.length - (rows.length % cols)))
              : rows;
          aPrecharger.current = {
            id: pick,
            urls: rows.slice(montre.length).flatMap((r) => (r.thumb ? [r.thumb] : [])),
          };
          gal.push({
            title: "",
            rows: montre,
            grid: true,
            bande: scope === "banner",
            /* La suite se devine sous un fondu posé sur la dernière rangée
               (choix n° 01 de l'artefact « Bouton Montrer plus », 14/10) : une
               pilule sous la grille se lisait comme un élément de plus. Le
               même fondu déroule ensuite Wallhaven, page par page (onglet
               Image seulement : c'est le seul qui l'interroge). */
            fondu: court
              ? {
                  label: t("profile.studioArtSeeAll", { count: total - APERCU }),
                  run: () => setArtAll(true),
                }
              : undefined,
            /* UN SEUL CLIC (15/10/2026). Une fois déroulée, la grille ne
               redemande plus rien : Wallhaven continue au défilement, page
               après page. La page suivante est déjà préchargée (cf. la file
               de préchargement), elle arrive donc sans attente. */
            suite: encore
              ? () => {
                  if (!wallLoading) loadMoreWall();
                }
              : undefined,
          });
        } else if (!complet)
          /* Les sources sont encore en route : des cases qui attendent, au
             format de l'onglet, plutôt qu'un « aucune illustration » qui
             mentirait pendant une seconde. */
          gal.push({
            title: "",
            rows: [],
            node: (
              <div className={`grid gap-2 px-0 pb-2 ${scope === "banner" ? "grid-cols-1" : "grid-cols-2"}`}>
                {Array.from({ length: scope === "banner" ? 3 : 6 }, (_, i) => (
                  <div
                    key={i}
                    className={`animate-pulse rounded-xl bg-white/[0.05] ${
                      scope === "banner" ? "aspect-[1000/185]" : "aspect-video"
                    }`}
                  />
                ))}
              </div>
            ),
          });
        else
          gal.push({
            title: "",
            rows: [
              {
                key: "no-art",
                label: t("profile.studioNoArtHere"),
                hint: t("profile.studioNoArtHereHint"),
                icon: PhotoIcon,
                disabled: true,
              },
            ],
          });
      }
      for (const s of gal) s.panel = true;
      const titre = t(`profile.studioKind_${scope}`);
      /* Un `id` et non le titre comme clé (21/11/2026) : le titre change entre
         Image et Bannière, et les ~700 lignes étaient jetées puis recréées à
         chaque changement d'onglet. */
      if (at < 0) out.push(...gal, { id: "alist", title: titre, rows: liste.map(ligne) });
      else
        out.push(
          { id: "alist", title: titre, rows: liste.slice(0, at).map(ligne), heading: true },
          ...gal,
          { id: "alist-suite", title: "", rows: liste.slice(at + 1).map(ligne) },
        );
    }

    if (scope === "video") {
      /* EN ACCORDÉON, COMME IMAGE (20/10/2026, demande de Luc) : la liste des
         animés reste à l'écran, celui qu'on ouvre déplie sous sa ligne sa
         bande-annonce puis TOUS ses épisodes. Choisir un épisode le pose en
         fond ; ses bornes se règlent ensuite au rail de la barre, et son
         lecteur au menu qui l'accompagne. Il n'y avait avant que la
         bande-annonce, sur deux écrans. */
      const ouvert = pick == null ? null : artRoot ?? pick;
      const dansListe = new Set(animes.map((a) => a.mediaId));
      const tous = animes.filter((a) => titleMatch(a.title, q) || a.mediaId === ouvert);
      const ailleurs = found.filter((a) => !dansListe.has(a.mediaId));
      const ouvertAilleurs =
        ouvert != null && !dansListe.has(ouvert) && !ailleurs.some((a) => a.mediaId === ouvert)
          ? vus.current.get(ouvert)
          : undefined;
      tous.push(...(ouvertAilleurs ? [ouvertAilleurs] : []), ...ailleurs);
      const ligne = (a: StudioAnime): Row => {
        /* La liste réelle une fois ouverte ; avant, les épisodes PARUS selon
           AniList (`AIRED`) — le compte est donc là sans rien ouvrir. */
        const eps = epCache.current.get(a.mediaId);
        const aired = AIRED.get(a.mediaId)?.aired ?? a.aired ?? null;
        const n = eps ? eps.length : aired;
        return {
          key: `anime-vlist-${a.mediaId}`,
          label: a.title,
          hint:
            n != null ? t("profile.studioVideoCount", { count: n }) : t("profile.studioSeeVideos"),
          thumb: a.cover ?? null,
          cover: true,
          selected: draft.kind === "video" && draft.animeId === a.mediaId && !!draft.episode,
          hover: (on) => hoverEpisodes(on ? a.mediaId : null),
          expand: false,
          run: () => {
            holdAnchor(`anime-vlist-${a.mediaId}`);
            setPick(a.mediaId);
            setArtRoot(a.mediaId);
            setCursor(0);
          },
        };
      };
      const at = ouvert == null ? -1 : tous.findIndex((a) => a.mediaId === ouvert);
      const gal: Section[] = [];
      if (pick != null) {
        const picked = listedAnime;
        const eps = epCache.current.get(pick);
        gal.push({
          title: "",
          rows: [],
          node: (
            <AnimeHead
              anime={picked}
              count={eps?.length ?? 0}
              countKey="profile.studioVideoCount"
              anchor={`anime-vlist-${ouvert}`}
              onClose={() => {
                holdAnchor(`anime-vlist-${ouvert}`);
                setPick(null);
                setCursor(0);
              }}
              t={t}
            />
          ),
        });
        const rows: Row[] = [];
        for (const e of eps ?? [])
          rows.push({
            key: `episode-${pick}-${e.n}`,
            label: e.title || t("profile.studioEpisodeN", { n: e.n }),
            chip: { text: `EP${e.n}`, op: false },
            hint: e.title ? t("profile.studioEpisodeN", { n: e.n }) : null,
            thumb: e.img ?? picked?.cover ?? null,
            square: false,
            selected: draft.animeId === pick && draft.episode?.n === e.n,
            run: () =>
              patch({
                kind: "video" as const,
                url: null,
                trailerId: null,
                /* Le dernier lecteur choisi, en supposition : l'effet des
                   lecteurs le corrige s'il n'a pas cet épisode. */
                episode: { n: e.n, server: lastServer.current },
                videoFrom: null,
                videoTo: null,
                color: null,
                source: null,
                animeId: picked?.mediaId ?? pick,
                title: picked?.title ?? null,
              }),
          });
        if (rows.length) gal.push({ title: "", rows });
        if (eps === undefined)
          /* Les épisodes sont en route : des lignes qui attendent. */
          gal.push({
            title: "",
            rows: [],
            node: (
              <div aria-hidden>
                {Array.from({ length: 6 }, (_, i) => (
                  <div key={i} className="flex items-center gap-3 px-3 py-2.5">
                    <div className="h-10 w-16 shrink-0 animate-pulse rounded-md bg-white/[0.06]" />
                    <div className="flex-1 space-y-1.5">
                      <div className="h-3 w-2/5 animate-pulse rounded bg-white/[0.06]" />
                      <div className="h-2.5 w-1/4 animate-pulse rounded bg-white/[0.04]" />
                    </div>
                  </div>
                ))}
              </div>
            ),
          });
        else if (!rows.length)
          gal.push({
            title: "",
            rows: [
              {
                key: "no-video",
                label: t("profile.studioNoVideoHere"),
                hint: t("profile.studioNoVideoHereHint"),
                icon: FilmIcon,
                disabled: true,
              },
            ],
          });
      }
      for (const s of gal) s.panel = true;
      const titre = t("profile.studioTrailers");
      if (at < 0) out.push(...gal, { id: "vlist", title: titre, rows: tous.map(ligne) });
      else
        out.push(
          { id: "vlist", title: titre, rows: tous.slice(0, at).map(ligne), heading: true },
          ...gal,
          { id: "vlist-suite", title: "", rows: tous.slice(at + 1).map(ligne) },
        );
    }

    /* ── LES FONDS ANIMÉS, SON ONGLET (23/10/2026, Luc) ─────────────────────
       Des boucles prêtes à porter, une grille de tuiles 16/9 par anime (la
       même que les illustrations : elles se choisissent à l'œil). La recherche
       passe par l'anime ET le titre. Fichiers sur notre bucket R2
       (lib/profile/fonds.ts). Ce qu'on choisit est une vidéo comme une autre
       (`kind: "video"`) : bornes, fondu et volume se règlent au pied. */
    if (scope === "fonds") {
      const groupes = fondsParAnime()
        .map((g) => ({ ...g, fonds: g.fonds.filter((f) => match(`${f.anime} ${f.title}`)) }))
        .filter((g) => g.fonds.length);
      for (const g of groupes)
        out.push({
          id: `fonds-${g.anime}`,
          title: g.anime,
          grid: true,
          rows: g.fonds.map(
            (f): Row => ({
              key: `fond-${f.id}`,
              /* Pas de `hint` : il s'inscrivait SUR la vignette (24/10/2026,
                 Luc). Le titre reste en infobulle (`label`) et dans la recherche. */
              label: f.title,
              thumb: f.thumb,
              placeholder: f.lqip,
              selected: draft.kind === "video" && draft.url === f.url,
              run: () =>
                patch({
                  kind: "video" as const,
                  url: f.url,
                  trailerId: null,
                  episode: null,
                  videoFrom: null,
                  videoTo: null,
                  color: null,
                  source: null,
                  animeId: f.anilistId,
                  title: `${f.anime} — ${f.title}`,
                }),
            }),
          ),
        });
      return out;
    }

    if (scope === "oped" || scope === "music") {
      /* Musique : les génériques de l'anime OUVERT, lus dans le cache par son
         id — `themes` garde ceux du précédent jusqu'à l'arrivée des nouveaux,
         et ils s'afficheraient sous le mauvais titre (même piège que `art`). */
      const fini = pick != null ? themeCache.current.get(pick) : undefined;
      const liste = pick != null ? (fini ?? themeBase.current.get(pick) ?? null) : null;
      /* GÉNÉRIQUES = DES VIDÉOS (21/10/2026, Luc) : seules les pistes qui ont
         une vidéo y figurent. Les musiques d'AnisongDB (SONG, et les OP/ED
         qu'AnimeThemes n'a pas) ne portent qu'un mp3 : en fond, un écran noir. */
      const vid = scope === "oped";
      const montrable = vid ? (liste ?? []).filter(hasVideo) : (liste ?? []);
      /* Les OP/ED sont là, les autres musiques en route (themeBase). Les
         vidéos, elles, viennent toutes d'AnimeThemes : rien d'autre à attendre. */
      const enRoute = !vid && fini == null && liste != null;
      /* Le nombre attendu : celui de la ligne d'anime, tant que la liste n'est
         pas complète — il ne bouge pas pendant le chargement. */
      const attendu =
        pick == null
          ? 0
          : vid
            ? montrable.length
            : (fini?.length ?? musicCounts[pick] ?? liste?.length ?? 0);
      /* Les pochettes de CET anime seulement : l'état garde celles du
         précédent le temps d'une requête, et « OP1 » est un slug commun. */
      const themeCovers = coverState.id === listedAnimeId ? coverState.covers : {};
      /* La frappe cherche un ANIME : elle ne filtre pas les pistes de celui
         qu'on ouvre — « chainsawman » ne figure dans aucun titre de chanson,
         et la liste se viderait. */
      /* Le morceau porté est-il cette ligne ? Une BGM se reconnaît à sa vidéo
         (son `url` est vide), le reste à son fichier. */
      const isMine = (th: ThemeRow, url: string | null) =>
        th.kind === "bgm"
          ? !draft.music?.url && !!th.youtubeId && draft.music?.videoId === th.youtubeId
          : !!draft.music?.url && [url, th.videoNc?.audio, th.video?.audio].includes(draft.music.url);
      const rows: Row[] = montrable
        .map((th) => {
          const url = th.videoNc?.url || th.video?.url || null;
          const label = th.song || th.slug;
          const artist = th.artists[0] || null;
          /* AnimeThemes donne les épisodes en texte libre ("1-13", "2, 5"),
             c'est l'info qui situe un ED parmi douze. */
          const episodes = th.videoNc?.episodes || th.video?.episodes || null;
          return {
            key: `${th.slug}-${url || "none"}`,
            label,
            /* Le slug quitte la ligne de détail pour devenir une pastille de
               couleur — c'est ainsi que la fiche anime distingue un opening
               d'un ending, et le studio n'a aucune raison de le dire autrement. */
            /* SONG en violet : ni opening (accent), ni ending (bleu), ni TRL
               (vert). « INS » (insert) ne parlait à personne (18/10/2026). */
            /* BGM en turquoise (26/11/2026) : la bande originale. */
            chip:
              th.kind === "ins"
                ? { text: "SONG", op: false, color: "#c084fc" }
                : th.kind === "bgm"
                  ? { text: "BGM", op: false, color: BGM_COLOR }
                  : { text: th.slug.toUpperCase(), op: th.kind === "op" },
            hint: [artist, episodes ? t("profile.studioMusicEpisodes", { episodes }) : null]
              .filter(Boolean)
              .join(" · "),
            icon: MusicalNoteIcon,
            /* Rien trouvé nulle part (la route a répondu `null`) : l'affiche
               de l'anime, pour qu'aucune ligne ne reste sans image. Pas avant
               la réponse — l'affiche clignoterait avant la vraie pochette. */
            thumb:
              th.cover ??
              (th.slug in themeCovers
                ? (themeCovers[th.slug] ?? (meta?.mediaId === listedAnimeId ? meta : listedAnime)?.cover ?? null)
                : th.kind === "ins" || th.kind === "bgm"
                  ? ((meta?.mediaId === listedAnimeId ? meta : listedAnime)?.cover ?? null)
                  : null),
            /* Génériques en rectangle, comme les épisodes de Vidéo
               (21/10/2026) ; Musique garde ses pochettes carrées. */
            square: scope === "music",
            disabled: !url,
            selected: scope === "music" ? isMine(th, url) : draft.url === url,
            run: url
              ? () =>
                  /* Un preset porté garde la coche : la ligne du morceau,
                     décochée, se reprend au clic au lieu de le retirer. */
                  !musicPresetOn && scope === "music" && isMine(th, url)
                    ? /* Recliquer le morceau coché le retire. */
                      patch({ music: null })
                    : scope === "music"
                    ? (patch({
                        music: {
                          /* L'OGG d'AnimeThemes, pas la vidéo : 2 Mo au lieu
                             de 47 pour le même son (Cyberpunk OP1). Une BGM
                             n'a que YouTube : `url` vide, comme un lien collé
                             (pas de bascule TV / complète). */
                          url: th.kind === "bgm" ? "" : th.videoNc?.audio || th.video?.audio || url,
                          title: label,
                          artist,
                          slug: th.kind === "ins" ? "SONG" : th.kind === "bgm" ? "BGM" : th.slug.toUpperCase(),
                          /* La pochette du morceau quand Deezer l'a, sinon
                             l'affiche de l'anime. */
                          cover: th.cover ?? themeCovers[th.slug] ?? (meta?.mediaId === listedAnimeId ? meta : listedAnime)?.cover ?? null,
                          /* Un morceau qu'on vient de choisir est entier : le
                             découpage se fait ensuite, aux poignées. */
                          from: null,
                          to: null,
                          /* Le fondu SURVIT au changement de morceau : c'est un
                             goût d'écoute, pas une propriété de la piste. */
                          fade: fadeSec,
                          /* La version complète quand elle a été résolue, sinon
                             null : le profil retombe sur les 90 s d'AnimeThemes
                             plutôt que de ne rien jouer. */
                          videoId: th.youtubeId ?? null,
                        },
                      }),
                      /* Choisir une piste, c'est l'écouter : sans cela il
                         fallait appliquer pour savoir ce qu'on avait pris. */
                      setWantPlay(true))
                    : patch({
                        kind: "oped" as const,
                        url,
                        /* La bande-annonce ou l'épisode d'avant cèdent la
                           place : sans cela le trailer restait joué, et deux
                           lignes étaient cochées. */
                        trailerId: null,
                        episode: null,
                        /* Entier, comme une bande-annonce qu'on vient de
                           choisir : les bornes du générique précédent n'ont
                           aucun sens sur celui-ci. */
                        videoFrom: null,
                        videoTo: null,
                        color: null,
                        source: null,
                        animeId: listedAnime?.mediaId ?? pick,
                        title: listedAnime?.title ?? null,
                      })
              : undefined,
          };
        });
      {
        /* Génériques suit le même accordéon depuis le 21/10/2026. */
        /* EN ACCORDÉON, COMME IMAGE (16/10/2026) : ta liste, puis ce
           qu'AniList trouve en plus dès trois lettres ; l'anime ouvert déplie
           ses génériques sous sa ligne, avec leurs pochettes. Il n'y avait
           avant qu'UN anime à la fois, et l'atteindre demandait de taper son
           nom exact. */
        /* Plus de ligne « Couper la musique » en tête (retirée le
           16/10/2026) : on retire un morceau en recliquant sa ligne cochée. */
        const ouvert = pick == null ? null : artRoot ?? pick;
        const dansListe = new Set(animes.map((a) => a.mediaId));
        const tous = animes.filter((a) => titleMatch(a.title, q) || a.mediaId === ouvert);
        const ailleurs = found.filter((a) => !dansListe.has(a.mediaId));
        const ouvertAilleurs =
          ouvert != null && !dansListe.has(ouvert) && !ailleurs.some((a) => a.mediaId === ouvert)
            ? vus.current.get(ouvert)
            : undefined;
        tous.push(...(ouvertAilleurs ? [ouvertAilleurs] : []), ...ailleurs);
        const ligne = (a: StudioAnime): Row => {
          /* Le compte exact une fois les génériques ouverts, sinon celui de
             la requête groupée. */
          /* En Génériques, les seules vidéos — inconnues tant que l'anime
             n'a pas été chargé (le compte groupé mêle les mp3). */
          const g = vid
            ? (themeCache.current.get(a.mediaId) ?? themeBase.current.get(a.mediaId))?.filter(hasVideo).length
            : (themeCache.current.get(a.mediaId)?.length ?? musicCounts[a.mediaId]);
          /* Des « songs » et non des génériques (16/10/2026) : la
             bande-annonce compte, puisqu'elle se prend comme les autres. */
          const n = g == null ? g : g + (a.trailer ? 1 : 0);
          return {
            key: `anime-${vid ? "vlist" : scope}-${a.mediaId}`,
            label: a.title,
            selected: scope === "oped" && draft.animeId === a.mediaId && (draft.kind === "oped" || !!draft.trailerId),
            hint:
              n === 0
                ? t("profile.studioMusicNoneHere")
                : n != null
                  ? t(vid ? "profile.studioVideoCount" : "profile.studioMusicCount", { count: n })
                  : /* Pas « hors de ta liste » : seulement ce qu'elle a (24/10/2026, Luc). */
                    null,
            thumb: a.cover ?? null,
            cover: true,
            dim: n === 0,
            hover: (on) => prefetchMusic(on ? a.mediaId : null),
            expand: false,
            run: () => {
              holdAnchor(`anime-${vid ? "vlist" : scope}-${a.mediaId}`);
              setPick(a.mediaId);
              setArtRoot(a.mediaId);
              setCursor(0);
            },
          };
        };
        const at = ouvert == null ? -1 : tous.findIndex((a) => a.mediaId === ouvert);
        const gal: Section[] = [];
        if (pick != null) {
          gal.push({
            title: "",
            rows: [],
            node: (
              <AnimeHead
                anime={meta?.mediaId === pick ? meta : listedAnime}
                count={attendu + ((meta?.mediaId === pick ? meta : listedAnime)?.trailer ? 1 : 0)}
                countKey={vid ? "profile.studioVideoCount" : undefined}
                anchor={`anime-${vid ? "vlist" : scope}-${ouvert}`}
                onClose={() => {
                  holdAnchor(`anime-${vid ? "vlist" : scope}-${ouvert}`);
                  setPick(null);
                  setCursor(0);
                }}
                t={t}
              />
            ),
          });
          /* La bande-annonce se prend aussi comme musique (16/10/2026) : en
             tête, avant les génériques, et même quand l'anime n'en a aucun —
             c'est souvent le seul son d'un titre pas encore diffusé. */
          const vu = meta?.mediaId === pick ? meta : listedAnime;
          const pv = vu?.trailer ?? null;
          /* LA BANDE-ANNONCE EST AUSSI EN TÊTE DES GÉNÉRIQUES (21/10/2026, Luc) :
             c'est une vidéo de l'anime au même titre qu'un opening. Le menu
             Vidéo ne garde que les épisodes. */
          if (pv && scope === "oped")
            gal.push({
              title: "",
              rows: [
                {
                  key: `oped-trailer-${pv}`,
                  label: t("profile.artTrailer"),
                  chip: { text: "TRL", op: false, color: "#4ade80" },
                  hint: vu?.title ?? null,
                  thumb: `https://i.ytimg.com/vi/${pv}/mqdefault.jpg`,
                  selected: draft.trailerId === pv,
                  run: () =>
                    patch({
                      kind: "video" as const,
                      /* Pas d'`url` : une bande-annonce se joue par son lecteur
                         YouTube, jamais comme un fichier (cf. `trailerId`). */
                      url: null,
                      trailerId: pv,
                      episode: null,
                      videoFrom: null,
                      videoTo: null,
                      color: null,
                      source: null,
                      animeId: vu?.mediaId ?? null,
                      title: vu?.title ?? null,
                    }),
                },
              ],
            });
          else if (pv)
            gal.push({
              title: "",
              rows: [
                {
                  key: `music-trailer-${pv}`,
                  label: "Trailer",
                  /* TRL, en vert : ni opening (accent) ni ending (bleu). */
                  chip: { text: "TRL", op: false, color: "#4ade80" },
                  hint: vu?.title ?? null,
                  icon: FilmIcon,
                  thumb: `https://i.ytimg.com/vi/${pv}/mqdefault.jpg`,
                  square: true,
                  selected: !draft.music?.url && draft.music?.videoId === pv,
                  run: () => {
                    if (!musicPresetOn && !draft.music?.url && draft.music?.videoId === pv) {
                      patch({ music: null });
                      return;
                    }
                    patch({
                      music: {
                        url: "",
                        title: "Trailer",
                        artist: vu?.title ?? null,
                        slug: "TRL",
                        /* La vignette du trailer, la même que sa ligne : l'affiche
                           de `vu` pouvait être celle d'un autre anime (16/10/2026). */
                        cover: `https://i.ytimg.com/vi/${pv}/mqdefault.jpg`,
                        from: null,
                        to: null,
                        fade: fadeSec,
                        videoId: pv,
                      },
                    });
                    setWantPlay(true);
                  },
                },
              ],
            });
          /* Des lignes qui attendent, à la hauteur des vraies : plutôt qu'un
             « aucun générique » qui mentirait une seconde, et pour que la liste
             ne grandisse pas sous la main quand les musiques arrivent. */
          const fantomes = (n: number) => ({
            title: "",
            rows: [] as Row[],
            node: (
              <div aria-hidden>
                {Array.from({ length: n }, (_, i) => (
                  <div key={i} className="flex items-center gap-3 px-3 py-2.5">
                    <div className="h-10 w-10 shrink-0 animate-pulse rounded-md bg-white/[0.06]" />
                    <div className="flex-1 space-y-1.5">
                      <div className="h-3 w-2/5 animate-pulse rounded bg-white/[0.06]" />
                      <div className="h-2.5 w-1/4 animate-pulse rounded bg-white/[0.04]" />
                    </div>
                  </div>
                ))}
              </div>
            ),
          });
          if (liste == null) gal.push(fantomes(Math.min(12, attendu || 4)));
          else if (enRoute) {
            if (rows.length) gal.push({ title: "", rows });
            /* Le compte groupé inconnu : trois, à défaut de mieux. */
            const reste = pick != null && musicCounts[pick] != null ? attendu - rows.length : 3;
            if (reste > 0) gal.push(fantomes(Math.min(12, reste)));
          } else
            gal.push({
              title: "",
              rows: rows.length
                ? rows
                : [
                    {
                      key: "no-theme",
                      label: t(notAired[pick] ? "profile.studioMusicNotAired" : "profile.studioMusicNoneHere"),
                      icon: MusicalNoteIcon,
                      disabled: true,
                    },
                  ],
            });
        }
        for (const s of gal) s.panel = true;
        const titre = t(`profile.studioKind_${scope}`);
        /* Génériques reprend la liste de Vidéo (mêmes `id`, mêmes clés de
           ligne) : React met à jour les ~700 lignes au lieu de les détruire et
           de les recréer à chaque changement d'onglet (mesuré, 22/10/2026). */
        const lid = vid ? "vlist" : undefined;
        if (at < 0) out.push(...gal, { id: lid, title: titre, rows: tous.map(ligne) });
        else
          out.push(
            { id: lid, title: titre, rows: tous.slice(0, at).map(ligne), heading: true },
            ...gal,
            { id: lid && `${lid}-suite`, title: "", rows: tous.slice(at + 1).map(ligne) },
          );
        return presetFirst(out.filter((s) => s.rows.length > 0 || s.node || s.fold || s.heading), forgetPreset);
      }
    }

    /* La recherche traverse les types : c'est ce que la palette apporte de plus
       qu'un panneau, et le seul endroit où l'on passe d'un anime à l'autre.
       Mais elle ne se montre plus QU'À LA RECHERCHE : un onglet qui s'ouvre ne
       doit contenir que ce qu'il annonce — une liste d'animés sous les couleurs
       n'appartenait pas à l'onglet « Couleur ». Elle reste donc là où elle sert,
       sous une frappe, et jamais dans un onglet qui ne cherche pas d'anime. */
    /* Pas dans Image ni Bannière : leur accordéon liste déjà les animés
       trouvés, cette section les y montrait une seconde fois. */
    /* Ni dans Avatar, Vidéo, Génériques ni Musique (24/10/2026, Luc) : leur
       accordéon liste déjà les animés trouvés, ta liste ET hors liste. */
    const accordeon = ["color", "image", "banner", "avatar", "video", "oped", "music"];
    const others = (!q || accordeon.includes(scope) ? [] : animes)
      .filter((a) => a.mediaId !== listedAnimeId && titleMatch(a.title, q))
      .slice(0, 8)
      .map((a) => ({
        key: `anime-${a.mediaId}`,
        label: a.title,
        hint: t("profile.studioSwitchAnime"),
        thumb: a.cover ?? null,
        /* Choisir un anime EFFACE la recherche. La frappe qui a servi à le
           trouver n'a aucune raison de filtrer ensuite ses génériques : on
           tapait « one », on tombait sur One-Punch Man, et le panneau ne
           montrait que les thèmes dont le titre contient « one » — c'est-à-dire
           presque rien. La liste s'ouvre donc entière. */
        run: () => {
          setAnimeId(a.mediaId);
          setQuery("");
          setCursor(0);
          if (!isTouchUI()) search.current?.focus();
        },
      }));
    if (others.length) out.push({ title: t("profile.studioOtherAnime"), rows: others });

    return presetFirst(out.filter((s) => s.rows.length > 0 || s.node || s.fold || s.heading), forgetPreset);
  }, [scope, listQuery, art, fanarts, tmdbArts, wallpapers, wallHasMore, wallLoading,
    loadMoreWall, facettes, facette, setFacette, themes, animes, animeId, currentAnime,
      listedAnime, listedAnimeId, meta, pick, fadeSec, draft,
      accent, patch, t, frames, frameBudget, coverState, prefetchMusic, notAired, identity.avatar, identity.name, statsKey, earned, badgeRarity, badgeCols, frameSort, frameSeed, frameCols, mini,
      artRoot, artAll, loading, fanartsLoading, holdAnchor, found, artTypes, musicCounts, prefetchArt, densite,
      avFav, avHits, avOpen, avTick, avCounts, avCols, avChars, avHover, avFavOpen, avImpOpen, avDefOpen, avImpEdit, avImports, avImporting, onAvFile,
      bgImports, bgImporting, bgImpOpen, bgImpEdit, onBgFile, wearBg,
      entries, baseTick, epTick, hoverEpisodes, customVideos, saveCustomVideos, presets, savePresets, presetsOpen, togglePresets, activePreset, themeOf, presetEdit, widgets, veil]);

  /* « VOIR LES N AUTRES » INSTANTANÉ. Au clic, la liste est déjà là ; ce qui
     manquait, ce sont les images — le navigateur ne les demandait qu'à
     l'affichage. Elles partent donc d'avance, une fois les tuiles visibles
     servies (au repos du navigateur) : d'abord les vignettes `/preview/` de
     fanart.tv (~5 Ko), pour que la grille soit pleine même sur un clic
     rapide, puis les images entières. Quatre à la fois au plus. Puis, onglet
     Image, la page Wallhaven suivante et ses vignettes : son MEMO est celui
     que relit `loadMore`, le clic suivant n'attend plus le réseau.
     Rien côté Vercel pour les images (fanart-proxy, TMDB, Wallhaven) ; la
     page Wallhaven est en cache d'edge. Seulement pour l'animé OUVERT : la
     file s'arrête dès qu'il change. */
  useEffect(() => {
    const cible = aPrecharger.current;
    if (pick == null || cible.id !== pick) return;
    const file = [
      ...cible.urls.flatMap((u) => {
        const a = apercuDe(u);
        return a ? [a] : [];
      }),
      ...cible.urls,
    ].filter((u) => !PRECHARGEES.has(u));
    let alive = true;
    let wallDemandee = false;
    const suivant = () => {
      if (!alive) return;
      const u = file.shift();
      if (u) {
        PRECHARGEES.add(u);
        const img = new window.Image();
        img.decoding = "async";
        img.onload = img.onerror = suivant;
        img.src = u;
        return;
      }
      /* La file est vide : une page Wallhaven d'avance, une seule. */
      if (wallDemandee || scope !== "image" || !wallHasMore || wallLoading) return;
      wallDemandee = true;
      const page = Math.ceil(wallpapers.length / WALL_PAR_PAGE) + 1;
      fetchPage(pick, facette, page).then((p) => {
        if (!alive) return;
        file.push(...p.arts.map((a) => a.url).filter((x) => !PRECHARGEES.has(x)));
        for (let k = 0; k < PRECHARGE_PARALLELE; k++) suivant();
      });
    };
    const lancer = () => {
      for (let k = 0; k < PRECHARGE_PARALLELE; k++) suivant();
    };
    const ric = typeof window.requestIdleCallback === "function";
    const h = ric ? window.requestIdleCallback(lancer, { timeout: 1500 }) : window.setTimeout(lancer, 400);
    return () => {
      alive = false;
      if (ric) window.cancelIdleCallback(h);
      else window.clearTimeout(h);
    };
  }, [sections, pick, scope, wallHasMore, wallLoading, wallpapers.length, facette]);

  const flat = useMemo(() => sections.flatMap((s) => s.rows), [sections]);
  useEffect(() => setCursor(0), [scope, query, animeId]);
  // Le nouveau menu est rendu : les rails peuvent de nouveau s'écrire.
  useEffect(() => {
    menuPendingRef.current = false;
  }, [scope]);
  useEffect(() => {
    if (barVise && barVise === scope) setBarVise(null);
  }, [barVise, scope]);
  const barScope = barVise ?? scope;

  /* ── Clavier ─────────────────────────────────────────────────────────── */
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        /* Échap ne ferme RIEN : le menu de gauche est toujours ouvert (il n'y a
           pas d'état « sans menu » dans la scène), et Échap sert aussi aux
           champs des widgets (renommage). Coûter tout le brouillon sur une
           touche est exclu. */
        return;
      }
      if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        openScope(scope ?? "banner");
        return;
      }
      if (!scope) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") setClavier(true);
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setCursor((c) => Math.min(flat.length - 1, c + 1));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setCursor((c) => Math.max(0, c - 1));
      } else if (e.key === "Enter") {
        const row = flat[cursor];
        if (row && !row.disabled && row.run) {
          e.preventDefault();
          row.run();
        }
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, scope, flat, cursor, onClose, openScope]);
  /* Le bouton « ajouter un widget » sous la grille ouvre ce menu-ci. */
  useEffect(() => {
    if (!open) return;
    const go = () => openScope("widgets");
    window.addEventListener(WIDGETS_MENU_EVENT, go);
    return () => window.removeEventListener(WIDGETS_MENU_EVENT, go);
  }, [open, openScope]);
  /* …et s'efface tant que ce menu est ouvert (lib/profile/widgetBridge). */
  useEffect(() => {
    setWidgetsMenuOpen(open && scope === "widgets");
  }, [open, scope]);
  useEffect(() => () => setWidgetsMenuOpen(false), []);

  /* Changer de FAMILLE de menu ramène les menus sur la barre : le lecteur
     posé dessus (musique, ou vidéo depuis le 21/10/2026) appartient à son
     menu. Vidéo et Génériques sont une seule famille, ils partagent la
     carte. */
  const footGroup =
    scope === "music" ? "music" : scope === "video" || scope === "oped" || scope === "fonds" ? "video" : null;
  /** Le bouton de taille de grille s'affiche sur les onglets qui ont une grille. */
  const densiteVisible = ["image", "banner", "fonds"].includes(scope ?? "");
  /* Stable : <ScopeTabs> est mémoïsé, une nouvelle fonction à chaque rendu le
     redessinerait pour rien. */
  /* Fermer le menu (voile, croix) : pas pendant une étape du tour qui le
     présente (14/11, Luc). */
  const closeMenu = () => {
    if (tourLock.current?.length) return;
    setScope(null);
  };
  const pickTab = useCallback(
    (k: PaletteScope) => {
      if (tourLock.current && !tourLock.current.includes(k)) return;
      writeLastScope(k);
      startMenu(() => {
        setScope(k);
        setCursor(0);
      });
    },
    [startMenu],
  );
  useEffect(() => {
    setBarMusic(false);
  }, [footGroup]);

  if (!open) return null;

  /* Ce que l'aperçu montre : le brouillon dès qu'il a quelque chose, sinon la
     plaque automatique — pour que l'écran ne s'ouvre jamais sur du vide. */
  /* Une bande-annonce est un fond à part entière, sans `url` ni couleur : sans
     elle dans ce test, l'aperçu retombait sur la bannière automatique et le
     studio montrait autre chose que ce qu'on venait de choisir. */
  const shown: Dressing =
    hasOwnPlate(draft)
      ? draft
      : { ...draft, kind: "banner", url: auto.url, source: auto.source };

  /* « Enregistrer » ferme l'édition dans tous les cas. Rien n'a changé : rien à
     écrire. Un brouillon sans fond à lui (on n'a touché qu'au cadre, au flou ou
     à l'agencement) épingle la plaque automatique avec ces réglages — c'est ce
     que la page montrait, et l'ancien bouton grisé perdait ces réglages-là en
     silence maintenant qu'on les règle directement sur le profil. */
  const changed = JSON.stringify(draft) !== JSON.stringify(value ?? emptyDressing());
  const finish = () => {
    /* Seul ce bouton écrit les widgets ; Annuler les ramène à l'état d'avant. */
    window.dispatchEvent(new Event(WIDGETS_SAVE_EVENT));
    /* UNE NOUVELLE MUSIQUE ENREGISTRÉE REPART (22/10/2026, Luc) ; la même
       garde l'état où on l'a laissée (voir `exitPlay`). Un nouveau fond
       repart aussi, avec son son (`resumeVideo`) ; le même reste comme il
       est. */
    {
      const b = value ?? emptyDressing();
      if (draft.music && `${b.music?.url}|${b.music?.videoId}` !== `${draft.music.url}|${draft.music.videoId}`)
        exitPlay.current = true;
    }
    /* L'image de la case vidéo du profil, figée ici : c'est le studio qui
       connaît la vignette de l'épisode (cf. `videoCover`). */
    if (changed && hasOwnPlate(shown)) {
      const before = value ?? emptyDressing();
      const fond = (d: Dressing) =>
        `${d.kind}|${d.url}|${d.trailerId}|${d.animeId}|${d.episode?.n}|${d.episode?.server}`;
      if (fond(before) !== fond(shown)) resumeVideo();
      onApply(videoDraft ? { ...shown, videoCover: videoThumb } : { ...shown, videoCover: null });
    } else onClose();
  };

  let index = -1;
  /* Le rang d'une ligne dans le cadre de l'animé ouvert, toutes sections
     confondues : la cascade de leur entrée. */
  let rang = -1;

  /* ── L'extrait ──────────────────────────────────────────────────────
     Sans découpe, l'extrait vaut tout le fichier : les bornes ne sont écrites
     dans le brouillon qu'à partir du moment où on y a touché. */
  const from = draft.music?.from ?? 0;
  const to = draft.music?.to ?? len;

  /* ── La source : version TV ou version complète ─────────────────────
     Un générique a deux sources possibles : le rip d'AnimeThemes (90 s, la
     version télé) et la version COMPLÈTE sur YouTube, quand le résolveur l'a
     trouvée — ou quand on colle soi-même le lien. Le choix se fait au pied du
     menu ; changer de source remet les bornes à zéro, les deux durées n'ayant
     rien de commun. */
  const tvUrl = draft.music?.url || "";
  let knownFull: string | null = null;
  if (tvUrl)
    for (const list of themeCache.current.values())
      for (const th of list)
        if (!knownFull && [th.videoNc?.audio, th.video?.audio, th.videoNc?.url, th.video?.url].includes(tvUrl))
          knownFull = th.youtubeId ?? null;
  const fullId = (tvUrl && draft.music?.videoId) || fullFor[tvUrl] || knownFull;
  const setSource = (full: boolean) => {
    if (!draft.music) return;
    const cur = draft.music.videoId;
    if (!full && cur && tvUrl) setFullFor((m) => ({ ...m, [tvUrl]: cur }));
    patch({ music: { ...draft.music, videoId: full ? fullId || null : null, from: null, to: null } });
    setAt(0);
    setLen(0);
    setWantPlay(true);
  };
  /** UNE MUSIQUE PAR LIEN YOUTUBE (18/10/2026, choix de Luc) : le bouton du
      haut du menu Musique, et non plus un champ dans le pied du lecteur. Un
      lien collé (watch, youtu.be, shorts, embed) ou l'identifiant nu devient
      un morceau à part entière, comme la bande-annonce ; son titre et sa
      chaîne arrivent ensuite par l'oEmbed de YouTube (CORS ouvert). */
  const applyLink = () => {
    const raw = (ytLink ?? "").trim();
    const m =
      /(?:[?&]v=|youtu\.be\/|\/embed\/|\/shorts\/|\/live\/)([A-Za-z0-9_-]{11})/.exec(raw) ??
      /^([A-Za-z0-9_-]{11})$/.exec(raw);
    if (!m) {
      setYtBad(true);
      return;
    }
    const id = m[1];
    const oembed = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`;
    /* UNE VIDÉO DE FOND PAR LIEN (21/10/2026) : dans Vidéo et Génériques,
       le lien devient le fond, joué comme une bande-annonce (même lecteur
       YouTube, mêmes bornes). Son titre arrive par l'oEmbed. */
    if (scope !== "music") {
      patch({
        kind: "video" as const,
        url: null,
        trailerId: id,
        episode: null,
        videoFrom: null,
        videoTo: null,
        color: null,
        source: null,
        animeId: null,
        title: customVideos.find((v) => v.id === id)?.title ?? "YouTube",
      });
      saveCustomVideos((l) => [l.find((v) => v.id === id) ?? { id, title: "YouTube" }, ...l.filter((v) => v.id !== id)]);
      void fetch(oembed)
        .then((r) => (r.ok ? r.json() : null))
        .then((o: { title?: string } | null) => {
          if (!o?.title) return;
          setDraft((d) => (d.trailerId === id ? { ...d, title: o.title! } : d));
          saveCustomVideos((l) => l.map((v) => (v.id === id ? { ...v, title: o.title! } : v)));
        })
        .catch(() => {});
      setYtLink(null);
      setYtBad(false);
      return;
    }
    patch({
      music: {
        url: "",
        title: "YouTube",
        artist: null,
        slug: "SONG",
        cover: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
        from: null,
        to: null,
        fade: fadeSec,
        videoId: id,
      },
    });
    void fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((o: { title?: string; author_name?: string } | null) => {
        if (!o?.title) return;
        setDraft((d) =>
          d.music && !d.music.url && d.music.videoId === id
            ? { ...d, music: { ...d.music, title: o.title!, artist: o.author_name ?? null } }
            : d,
        );
      })
      .catch(() => {});
    setYtLink(null);
    setYtBad(false);
    setAt(0);
    setLen(0);
    setWantPlay(true);
  };

  /** Poser l'écoute à une fraction du rail, en la gardant DANS l'extrait : le
      son entendu doit être celui qui sera joué sur le profil. */
  const seek = (ratio: number) => {
    const el = preview.current;
    if (!el || !len) return;
    const p = Math.min(to, Math.max(from, ratio * len));
    el.currentTime = p;
    setAt(p);
  };

  /** Déplacer une borne. La seconde borne ne bouge pas, mais elle repousse la
      première : un extrait plus court que trois secondes ne s'entend pas. */
  const setTrim = (edge: "from" | "to", raw: number) => {
    if (!draft.music || !len) return;
    const MIN = 3;
    const s = Math.min(len, Math.max(0, raw));
    const next =
      edge === "from"
        ? { from: Math.max(0, Math.min(s, to - MIN)), to }
        : { from, to: Math.min(len, Math.max(s, from + MIN)) };
    patch({ music: { ...draft.music, ...next } });
    /* L'écoute suit la borne qu'on tire, comme pour la vidéo : on entend
       l'endroit exact où l'extrait commence ou s'arrête. */
    const el = preview.current;
    if (el) {
      const p = edge === "from" ? next.from : Math.max(next.from, next.to - 0.1);
      el.currentTime = p;
      setAt(p);
    }
  };

  /* ── L'extrait du fond vidéo ─────────────────────────────────────────────
     Les mêmes bornes que la musique, pour LES DEUX sortes de vidéo : la
     bande-annonce YouTube et le générique d'AnimeThemes. La durée ne vient pas
     de nous mais du lecteur — tant qu'il n'a rien dit, le rail n'a pas
     d'échelle et ne se dessine pas. */
  const videoDraft =
    !!draft.trailerId || (isVideoKind(draft.kind) && !!draft.url) || (draft.kind === "video" && !!draft.episode);
  const vFrom = draft.videoFrom ?? 0;
  const vTo = draft.videoTo ?? vLen;

  /* L'anime de la vidéo EN COURS, qui n'est pas forcément celui que la liste
     montre : on peut revenir à « tous les animés » sans rien changer au
     brouillon, et le pied doit continuer de dire de quoi il parle. */
  const trailerAnime =
    animes.find((a) => a.mediaId === draft.animeId) ?? listedAnime ?? null;

  /** Poser la lecture de la vidéo, en la gardant DANS l'extrait. */
  const vSeek = (ratio: number) => {
    if (!vLen) return;
    const p = Math.min(vTo, Math.max(vFrom, ratio * vLen));
    remote.current?.seek(p);
    setVAt(p);
  };

  /** Déplacer une borne de la vidéo. Trois secondes au minimum, comme
      pour la musique : plus court, le fond n'est plus qu'un battement. */
  const setVTrim = (edge: "from" | "to", raw: number) => {
    if (!videoDraft || !vLen) return;
    const MIN = 3;
    const s = Math.min(vLen, Math.max(0, raw));
    const next =
      edge === "from"
        ? { videoFrom: Math.max(0, Math.min(s, vTo - MIN)), videoTo: vTo }
        : { videoFrom: vFrom, videoTo: Math.min(vLen, Math.max(s, vFrom + MIN)) };
    patch(next);
    /* La vidéo suit la borne qu'on tire : on voit le plan exact où l'extrait
       commence ou s'arrête. Pour la fin, un dixième avant — posée PILE sur la
       borne, la boucle du fond la renverrait aussitôt au début. */
    const p =
      edge === "from"
        ? next.videoFrom
        : Math.max(next.videoFrom, next.videoTo - 0.1);
    remote.current?.seek(p);
    setVAt(p);
  };

  /* Pendant qu'on tire une borne, la lecture se fige sur le plan de la borne ;
     au lâcher, elle repart. Après la borne de fin, on reprend trois secondes
     avant : on voit la fin de l'extrait PUIS la reprise de la boucle. */
  const grabVTrim = (edge: "from" | "to", held: boolean) => {
    if (held) {
      remote.current?.pause();
      return;
    }
    if (edge === "to") {
      const p = Math.max(vFrom, vTo - 3);
      remote.current?.seek(p);
      setVAt(p);
    }
    /* Un fond en pause reste en pause : on a réglé une borne, pas relancé. */
    if (!bgPaused) remote.current?.play();
  };
  const grabTrim = (edge: "from" | "to", held: boolean) => {
    const el = preview.current;
    if (!el) return;
    if (held) {
      el.pause();
      return;
    }
    if (edge === "to") {
      const p = Math.max(from, to - 3);
      el.currentTime = p;
      setAt(p);
    }
    playSafe(el);
  };

  /* L'onglet Couleur ne cherche rien : ses couleurs sont toutes à l'écran. Les
     agencements non plus — ils sont cinq, en vignettes, et un champ de recherche
     au-dessus de cinq vignettes est un aveu de liste trop longue. */
  const searchable = scope !== "color" && scope !== "layout" && scope !== "widgets" && scope !== "wall";
  /** Tous les menus s'ouvrent dans la colonne de gauche de la scène — et il y
      en a toujours un d'ouvert, sauf quand le studio est réduit. */
  const inColumn = !mini && !!scope;
  /** On regarde des illustrations : le panneau prend toute la place qu'il peut. */
  const galerieOuverte = (scope === "banner" || scope === "image") && pick != null;
  const ScopeIcon =
    !scope || scope === "music"
      ? SpeakerWaveIcon
      : scope === "layout"
        ? LayoutIcon
        : scope === "widgets"
          ? WidgetAddIcon
        : scope === "frame"
          ? FrameIcon
          : scope === "avatar"
            ? UserCircleIcon
          : scope === "badges"
            ? TrophyIcon
            : KIND_ICON[scope];

  /* Les pièces que la scène et la pilule réduite partagent. */
  const cancelButton = (
    <button
      type="button"
      onClick={onClose}
      /* Un gris neutre, sans liseré (25/10/2026, Luc : le contour virait au
         bleu sur la scène). Le rose reste à Enregistrer, seule action forte. */
      className="shrink-0 rounded-full bg-white/[0.08] px-4 py-1.5 text-[11px] font-bold text-white/85 transition-colors hover:bg-white/[0.16] hover:text-white"
    >
      {t("common.cancel", { defaultValue: "Annuler" })}
    </button>
  );
  const saveButton = (
    <button
      type="button"
      data-tour="save"
      onClick={finish}
      className="shrink-0 rounded-full bg-action px-4 py-1.5 text-[11px] font-bold text-white transition-transform hover:scale-105"
    >
      {t("profile.studioSave")}
    </button>
  );
  const sizeToggle = (
    <button
      type="button"
      onClick={() => {
        /* Réduire referme tout ; revenir en scène rouvre le menu des fonds. */
        setScope(mini ? readLastScope() : null);
        setMini(!mini);
      }}
      title={t(mini ? "profile.studioExpand" : "profile.studioCollapse")}
      aria-label={t(mini ? "profile.studioExpand" : "profile.studioCollapse")}
      aria-expanded={!mini}
      className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-white/60 transition-colors hover:bg-white/10 hover:text-white"
    >
      <ChevronDownIcon
        className={`h-4 w-4 transition-transform ${mini ? "rotate-180" : ""}`}
        strokeWidth={2.2}
      />
    </button>
  );

  /* ── L'extrait du fond vidéo ──────────────────────────────
      Le même pied, le même rail et le même geste que la musique —
      c'est le même besoin : une bande-annonce commence par un logo
      de studio, un opening par un carton de titre, et ce n'est pas
      ce qu'on veut voir tourner en fond de profil.

      Il sert les DEUX onglets vidéo, et c'est voulu : « Vidéo » et
      « Intro / Outro » ne diffèrent que par la provenance du plan
      (un lecteur YouTube d'un côté, un fichier d'AnimeThemes de
      l'autre) ; le geste de découpe, lui, est le même, et le
      plateau les pilote déjà tous les deux par la même
      télécommande.

      Pas de volume ici : le fond de profil est muet par principe —
      c'est la musique qui a le droit de faire du bruit.

      Il vit dans la BARRE DU BAS, sous le cadre où la vidéo tourne :
      choisir une vidéo y pousse les menus hors du bandeau (10/10). */
  /* LA CARTE DE LA VIDÉO, SUR LE MODÈLE DE CELLE DE LA MUSIQUE (21/10/2026,
     demande de Luc) : au pied du menu par défaut, posée sur la barre du bas à
     la demande — même mécanique (`barMusic`), même dessin (`as-mf`) :
     pochette-bouton, titre et rail à gauche, un filet, les réglages en
     colonne à droite (Fondu, puis le lecteur d'un épisode). */
  /* La vignette de l'ÉPISODE dans le carré (21/10/2026), celle de sa ligne
     dans la liste ; la miniature YouTube pour une bande-annonce ; l'affiche
     de l'anime sinon. */
  const opedCover = () => {
    if (draft.episode || draft.trailerId) return null;
    const th = themeOf(draft.url);
    if (!th) return null;
    const covers =
      (draft.animeId != null ? coverCache.current.get(draft.animeId) : undefined) ??
      (coverState.id === draft.animeId ? coverState.covers : undefined);
    return th.cover ?? covers?.[th.slug] ?? null;
  };
  /* Une vidéo IMPORTÉE n'a que son affiche (25/10/2026) : la suite de la
     chaîne (preset actif, affiche d'anime) appartient à d'autres fonds, et la
     case du profil montrait l'un d'eux. */
  const uploadThumb = isVideoUpload(draft.url)
    ? (bgImports.find((x) => x.url === draft.url)?.poster ?? draft.videoCover ?? null)
    : undefined;
  const videoThumb =
    uploadThumb !== undefined
      ? uploadThumb
      : (draft.episode && draft.animeId != null
      ? epCache.current.get(draft.animeId)?.find((e) => e.n === draft.episode?.n)?.img
      : null) ??
    (draft.trailerId ? `https://i.ytimg.com/vi/${draft.trailerId}/mqdefault.jpg` : null) ??
    /* Un générique : SA pochette, celle de sa ligne dans la liste. */
    opedCover() ??
    /* Un fond animé : son image d'aperçu, rangée à côté de la vidéo. */
    fondOf(draft.url)?.poster ??
    /* La vignette gardée par un preset de la même vidéo : un preset porté
       sans que l'anime ait été ouvert n'a pas ses épisodes en mémoire, et la
       carte montrait l'affiche (21/10/2026). */
    (presets.video.find((p) => p.id === activePreset.video)?.thumb ??
      presets.video.find(
        (p) =>
          p.v.animeId === draft.animeId &&
          (draft.episode
            ? p.v.episode?.n === draft.episode.n
            : p.v.url === draft.url && p.v.trailerId === draft.trailerId),
      )?.thumb) ??
    trailerAnime?.cover ??
    null;
  /* Le verso de la case musique : le fond vidéo, quand il y en a un sous la
     musique (24/11/2026, Luc ; même chose sur le profil). */
  const musicBack = videoDraft ? { art: videoThumb ?? "", playing: vPlaying, onToggle: toggleVideo } : null;
  /* Le bouton « garder en preset » des deux cartes : un clic garde le choix
     tel qu'il est (bornes, fondu), un second le retire. */
  const curVideo = videoSnap(draft);
  const videoTab = scope === "oped" ? "oped" : "video";
  const videoSaved = presets.video.find(
    (p) => p.id === activePreset.video && presetTab(p) === videoTab,
  );
  const musicSaved = draft.music
    ? presets.music.find((p) => p.id === activePreset.music)
    : undefined;
  const toggleVideoPreset = () => {
    const id = `${Date.now()}`;
    setActivePreset((a) => ({ ...a, video: videoSaved ? null : id }));
    savePresets((s) =>
      videoSaved
        ? { ...s, video: s.video.filter((x) => x.id !== videoSaved.id) }
        : {
            ...s,
            video: [
              {
                id,
                thumb: videoThumb,
                tab: videoTab,
                slug: draft.episode || draft.trailerId ? null : (themeOf(draft.url)?.slug ?? null),
                label: draft.episode
                  ? (draft.animeId != null
                      ? epCache.current.get(draft.animeId)?.find((e) => e.n === draft.episode?.n)?.title
                      : null) || t("profile.studioEpisodeN", { n: draft.episode.n })
                  : !draft.trailerId
                    ? (themeOf(draft.url)?.song ?? null)
                    : null,
                v: curVideo,
              },
              ...s.video,
            ],
          },
    );
  };
  const toggleMusicPreset = () => {
    if (!draft.music) return;
    const id = `${Date.now()}`;
    setActivePreset((a) => ({ ...a, music: musicSaved ? null : id }));
    savePresets((s) =>
      musicSaved
        ? { ...s, music: s.music.filter((x) => x.id !== musicSaved.id) }
        : { ...s, music: [{ id, music: { ...draft.music! } }, ...s.music] },
    );
  };
  const presetButton = (saved: boolean, onClick: () => void) => (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={saved}
      aria-label={t(saved ? "profile.studioPresetRemove" : "profile.studioPresetSave")}
      title={t(saved ? "profile.studioPresetRemove" : "profile.studioPresetSave")}
      className={`grid h-6 w-6 shrink-0 place-items-center rounded-full transition-colors hover:bg-white/10 ${
        saved ? "text-action" : "text-white/45 hover:text-white"
      }`}
    >
      {saved ? <BookmarkSolidIcon className="h-4 w-4" /> : <BookmarkIcon className="h-4 w-4" strokeWidth={2} />}
    </button>
  );
  const videoBar =
    (scope === "video" || scope === "oped" || scope === "fonds") && videoDraft ? (
    <div ref={mfSize} className="as-mf flex min-w-0 flex-1 items-center gap-3">
      <button
        type="button"
        onClick={toggleVideo}
        aria-label={t(vPlaying ? "profile.studioVideoPause" : "profile.studioVideoPlay")}
        className="as-mf-cover group relative h-11 w-11 shrink-0 overflow-hidden rounded-lg as-clip-bg [--clip-bg:rgba(0,0,0,0.5)] ring-1 ring-white/10"
      >
        {videoThumb ? (
          /* Un <img> : les vignettes d'épisode viennent de domaines (TMDB,
             Crunchyroll, ani.zip) que next/image ne connaît pas tous. */
          // eslint-disable-next-line @next/next/no-img-element
          <img src={videoThumb} alt="" className="absolute inset-0 h-full w-full object-cover" />
        ) : null}
        <span className="absolute inset-0 grid place-items-center bg-black/45 text-white transition-colors group-hover:bg-black/60">
          {vPlaying ? (
            <PauseIcon className="h-5 w-5 drop-shadow" />
          ) : (
            <PlayIcon className="ml-0.5 h-5 w-5 drop-shadow" />
          )}
        </span>
      </button>
      <div className="min-w-0 flex-1">
        {/* La puce HORS du titre tronqué : dedans, elle partait avec lui. */}
        <div className="flex min-w-0 items-center gap-2">
          <p className="min-w-0 truncate font-outfit text-[13px] font-bold text-white">
            {(!draft.episode && !draft.trailerId ? themeOf(draft.url)?.song : null) ||
              draft.title ||
              t("profile.artTrailer")}
          </p>
          {(() => {
            /* Jamais « OP / ED » : le slug du générique, ou rien tant qu'il
               n'est pas connu (23/10/2026, Luc). */
            const chip = draft.episode
              ? `EP${draft.episode.n}`
              : draft.trailerId
                ? "TRL"
                : (themeOf(draft.url)?.slug ?? videoSaved?.slug ?? null)?.toUpperCase();
            return chip ? (
              <span className="as-mf-chip shrink-0 rounded bg-white/[0.08] px-1.5 py-0.5 font-karla text-[10px] font-bold uppercase tracking-[.08em] text-white/45">
                {chip}
              </span>
            ) : null;
          })()}
          <span className="flex-1" />
          {presetButton(!!videoSaved, toggleVideoPreset)}
        </div>
        <div className="mt-2 flex items-center gap-1.5">
          <span className="as-mf-time w-9 shrink-0 font-mono text-[10px] text-white/40">
            {clock(vAt)}
          </span>
          <TrimRail
            len={vLen}
            from={vFrom}
            to={vTo}
            at={vAt}
            onSeek={vSeek}
            onTrim={setVTrim}
            onGrab={grabVTrim}
            t={t}
          />
          <span className="as-mf-time shrink-0 font-mono text-[10px] text-white/40">
            {clock(vLen)}
          </span>
        </div>
      </div>
      <span aria-hidden className="as-mf-sep w-px shrink-0 self-stretch bg-white/[0.08]" />
      <div className="as-mf-set flex shrink-0 flex-col items-stretch justify-center gap-1.5">
        <div className="flex items-center justify-between gap-2">
        {/* Le fondu AU NOIR, à la reprise de la boucle : la même bascule que
            celle de la musique, sauf qu'ici elle naît allumée — un fond qui
            reboucle sous les yeux de qui lit la page saute à chaque tour. */}
        <button
          type="button"
          onClick={() =>
            patch({
              videoFade: clampFade((draft.videoFade ?? 0) > 0 ? 0 : DEFAULT_VIDEO_FADE),
            })
          }
          role="switch"
          aria-checked={(draft.videoFade ?? 0) > 0}
          title={t("profile.studioVideoFadeHint")}
          className={`flex h-6 shrink-0 items-center gap-1.5 font-karla text-[11px] font-bold transition-colors ${
            (draft.videoFade ?? 0) > 0 ? "text-white" : "text-white/45 hover:text-white"
          }`}
        >
          <span
            className={`relative h-[15px] w-[26px] shrink-0 rounded-full transition-colors ${
              (draft.videoFade ?? 0) > 0 ? "bg-action" : "bg-white/[0.16]"
            }`}
          >
            <span
              className={`absolute left-[2px] top-[2px] h-[11px] w-[11px] rounded-full bg-white transition-transform ${
                (draft.videoFade ?? 0) > 0 ? "translate-x-[11px]" : ""
              }`}
            />
          </span>
          {t("profile.studioMusicFade")}
        </button>
        {/* LE SON DE LA VIDÉO (21/10/2026, Luc), enregistré avec le profil :
            muet par défaut. Une musique choisie le fait taire — le titre le
            dit au survol, et la bulle SoundTip se pose au-dessus. */}
        <span data-sound-tip className="-mr-1 inline-flex">
        <HoverVolume
          muted={(draft.videoVolume ?? 0) === 0 || bgMuted}
          volume={(draft.videoVolume ?? 0) > 0 ? draft.videoVolume : lastVideoVol.current}
          onMuted={(m) => {
            /* Coupé sur le profil : rétablir le son ne fait que lever ce muet. */ if (!m && bgMuted) { setBgMuted(false); if (draft.videoVolume > 0) return; } if (m && draft.videoVolume > 0) lastVideoVol.current = draft.videoVolume;
            patch({ videoVolume: m ? 0 : lastVideoVol.current || DEFAULT_VIDEO_VOLUME });
          }}
          onVolume={(v) => {
            if (v > 0) lastVideoVol.current = v;
            if (v > 0 && bgMuted) setBgMuted(false); patch({ videoVolume: clampVolume(v) });
          }}
          placement="up"
          fallback={DEFAULT_VIDEO_VOLUME}
          label={t(draft.music ? "profile.studioVideoVolumeMusic" : "profile.studioVideoVolume", {
            defaultValue: draft.music
              ? "Son de la vidéo — coupé tant qu'une musique est choisie"
              : "Son de la vidéo",
          })}
          className={draft.music ? "opacity-50" : ""}
        />
        </span>
        </div>
        {/* Le lecteur de l'épisode (20/10/2026) : seulement ceux qui ont CET
            épisode, avec leur langue entre crochets. */}
        {draft.episode ? (
          <ServerMenu
            value={draft.episode.server}
            ids={epServers?.key === `${draft.animeId}:${draft.episode.n}` ? epServers.ids : []}
            done={epServers?.key === `${draft.animeId}:${draft.episode.n}` && epServers.done}
            onPick={(server) => {
              lastServer.current = server;
              if (draft.episode) patch({ episode: { ...draft.episode, server } });
            }}
            t={t}
          />
        ) : null}
      </div>
    </div>
    ) : null;

  /* Le lecteur de musique — pochette, titre, version, rail des bornes, fondu,
     volume. Le même au pied du menu Musique et posé sur la barre du bas. */
  const musicPlayer = draft.music ? (
    /* `as-mf` : la carte suit SA largeur (globals.css, requêtes de conteneur) —
       le menu se règle jusqu'à 280 px, où la colonne des réglages écrasait le
       titre et la barre (18/10/2026). */
    <div ref={mfSize} className="as-mf flex min-w-0 flex-1 items-center gap-3">
                  {/* La pochette EST le bouton, comme dans un lecteur de
                      musique : l'image porte le triangle, au lieu d'une pastille
                      rose posée à côté qui doublait la mise. */}
                  <button
                    type="button"
                    onClick={() => {
                      const el = preview.current;
                      if (!el) return;
                      if (el.paused) {
                        if (el.currentTime < from || el.currentTime > to) el.currentTime = from;
                        playSafe(el);
                      } else el.pause();
                    }}
                    aria-label={t(playing ? "profile.studioMusicPause" : "profile.studioMusicPlay")}
                    className="as-mf-cover group relative h-11 w-11 shrink-0 overflow-hidden rounded-lg as-clip-bg [--clip-bg:rgba(0,0,0,0.5)] ring-1 ring-white/10"
                  >
                    {draft.music.cover ? (
                      <Image src={draft.music.cover} alt="" fill sizes="44px" className="object-cover" />
                    ) : null}
                    <span className="absolute inset-0 grid place-items-center bg-black/45 text-white transition-colors group-hover:bg-black/60">
                      {buffering ? (
                        <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                      ) : playing ? (
                        <PauseIcon className="h-5 w-5 drop-shadow" />
                      ) : (
                        <PlayIcon className="ml-0.5 h-5 w-5 drop-shadow" />
                      )}
                    </span>
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center gap-2">
                      <p className="min-w-0 flex-1 truncate font-outfit text-[13px] font-bold text-white">
                        {draft.music.title}
                      </p>
                      {presetButton(!!musicSaved, toggleMusicPreset)}
                    </div>
                    {/* Le rail découpe l'extrait AUTANT qu'il montre la lecture.
                        Les deux poignées jaunes bornent ce qui sera joué sur le
                        profil ; entre elles, le rose dit où en est l'écoute.
                        Cliquer dans le rail déplace la lecture, saisir une
                        poignée déplace la borne — d'où le `data-grab` : sans
                        lui, attraper une poignée aurait aussi fait sauter le
                        son à cet endroit. */}
                    <div className="mt-2 flex items-center gap-1.5">
                      <span className="as-mf-time w-7 shrink-0 font-mono text-[10px] text-white/40">
                        {clock(at)}
                      </span>
                      <TrimRail
                        len={len}
                        from={from}
                        to={to}
                        at={at}
                        onSeek={seek}
                        onTrim={setTrim}
                        onGrab={grabTrim}
                        t={t}
                      />
                      <span className="as-mf-time shrink-0 font-mono text-[10px] text-white/40">
                        {clock(len)}
                      </span>
                    </div>
                  </div>
                  {/* LES RÉGLAGES À PART (18/10/2026, choix de Luc sur planche) :
                      un filet sépare la lecture (pochette, titre, rail) des
                      réglages, rangés en colonne — Fondu et volume en haut,
                      TV / Complète dessous, un peu plus grand. */}
                  <span aria-hidden className="as-mf-sep w-px shrink-0 self-stretch bg-white/[0.08]" />
                  <div className="as-mf-set flex shrink-0 flex-col items-stretch gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      {/* Le fondu, en une seule bascule et non deux : « entrée »
                          et « sortie » séparés, c'est deux réglages pour un seul
                          geste — on veut que la boucle ne claque pas, pas régler
                          chaque bout. Un défaut d'1,5 s, assez pour effacer le
                          raccord sans manger le refrain. */}
                      <button
                        type="button"
                        onClick={() =>
                          draft.music &&
                          patch({
                            music: {
                              ...draft.music,
                              fade: clampFade(fadeSec > 0 ? 0 : DEFAULT_FADE),
                            },
                          })
                        }
                        role="switch"
                        aria-checked={fadeSec > 0}
                        title={t("profile.studioMusicFadeHint")}
                        /* Un interrupteur avec son texte, plus un bouton qui
                           ressemblait à TV / Complète (18/10/2026). */
                        className={`flex h-6 shrink-0 items-center gap-1.5 font-karla text-[11px] font-bold transition-colors ${
                          fadeSec > 0 ? "text-white" : "text-white/45 hover:text-white"
                        }`}
                      >
                        <span
                          className={`relative h-[15px] w-[26px] shrink-0 rounded-full transition-colors ${
                            fadeSec > 0 ? "bg-action" : "bg-white/[0.16]"
                          }`}
                        >
                          <span
                            className={`absolute left-[2px] top-[2px] h-[11px] w-[11px] rounded-full bg-white transition-transform ${
                              fadeSec > 0 ? "translate-x-[11px]" : ""
                            }`}
                          />
                        </span>
                        {t("profile.studioMusicFade")}
                      </button>

                      {/* Le volume des aperçus au survol, à l'identique : une
                          icône qui coupe et rétablit, un rail vertical au
                          survol (16/10/2026). Couper garde le niveau d'avant
                          (`lastVol`), comme le haut-parleur qu'il remplace. */}
                      <HoverVolume
                        muted={vol === 0}
                        volume={vol > 0 ? vol : lastVol.current}
                        onMuted={(m) =>
                          setVol((v) => {
                            if (m) {
                              if (v > 0) lastVol.current = v;
                              return 0;
                            }
                            return lastVol.current || PREVIEW_DEFAULT_VOLUME;
                          })
                        }
                        onVolume={(v) => {
                          if (v > 0) lastVol.current = v;
                          setVol(v);
                        }}
                        placement="up"
                        fallback={PREVIEW_DEFAULT_VOLUME}
                        label={t("profile.studioMusicVolume")}
                        /* Le dessin du haut-parleur au bord de la colonne, pas
                           le bouton rond qui le porte. */
                        className="-mr-1"
                      />
                    </div>
                    {/* Version TV / complète : seulement pour un générique
                        dont la version complète est CONNUE (18/10/2026) ;
                        sinon Fondu et volume restent seuls, centrés sur la
                        hauteur de la carte. */}
                    {tvUrl && fullId ? (
                      /* Même largeur que la ligne Fondu + volume : la colonne
                         étire les deux (`items-stretch`), le volume part au bord. */
                      <div className="flex h-7 shrink-0 items-center rounded-full bg-white/[0.07] p-0.5 ring-1 ring-white/[0.06]">
                        {([false, true] as const).map((full) => {
                          const on = full === !!draft.music?.videoId;
                          return (
                            <button
                              key={String(full)}
                              type="button"
                              onClick={() => {
                                if (!on) setSource(full);
                              }}
                              aria-pressed={on}
                              title={full ? t("profile.studioMusicFull") : undefined}
                              className={`h-6 flex-auto rounded-full px-1.5 font-karla text-[10.5px] font-bold uppercase tracking-[.05em] transition-colors ${
                                on ? "bg-action text-white" : "text-white/45 hover:text-white"
                              }`}
                            >
                              {t(full ? "profile.studioMusicSrcFull" : "profile.studioMusicSrcTv")}
                            </button>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
    </div>
  ) : null;
  /* La carte du menu ouvert, au pied de la colonne ou sur la barre. La
     vidéo n'envahit plus la barre d'office (21/10/2026, Luc) : comme la
     musique, elle vit au pied du menu et se pose sur la barre à la demande. */
  const footPlayer = scope === "music" ? musicPlayer : videoBar;
  const showMusic = barMusic && !!footPlayer;

  return (
    <>
    {/* Réduite, la pilule flotte sur le profil rendu à sa taille : cette cale
        lui garde sa place sous le pied de page. En scène, le profil défile
        dans son cadre et n'en a pas besoin. */}
    {mini ? <div aria-hidden className="h-20" /> : null}
    {/* Au-dessus de la scène (ProfileStage, z-[10002]) et de la barre de
        navigation. Le conteneur couvre la fenêtre mais ne capte RIEN : le
        profil reste cliquable, ses widgets déplaçables. */}
    <div className="pointer-events-none fixed inset-0 z-[10003] overflow-hidden text-white">
      {/* Le tour des menus, une fois par navigateur (09/11/2026, Luc). */}
      <StudioTour active={!mini} openScope={openScope} currentScope={readScope} lockTo={lockTour} />
      <SoundTip show={soundTip && !mini} onClose={closeSoundTip} />
      {/* ── La palette, ancrée sur le bouton cliqué ───────────────────── */}
      {scope ? (
        <>
          {/* Le menu des fonds vit dans sa colonne, à côté du profil : pas de
              voile, on regarde le résultat en choisissant. Les autres menus
              (musique, agencement, cadre) restent des fenêtres posées sur le
              cadre, et se ferment d'un clic à côté. */}
          {inColumn ? null : (
          <button
            type="button"
            aria-label={t("common.close", { defaultValue: "Close" })}
            onClick={closeMenu}
            className="pointer-events-auto absolute inset-0 z-20 cursor-default bg-gradient-to-t from-black/80 via-black/40 to-transparent"
          />
          )}
          {/* Plus AUCUNE ancre en pointe sous le panneau : la flèche visait un
              bouton qui bouge d'un onglet à l'autre, donc elle en désignait un
              autre une fois sur deux. Le panneau se tient à distance du dock et
              se laisse lire seul. */}
          {/* `pointer-events-none` sur la bande, `auto` sur le panneau : sans
              cela, cliquer À CÔTÉ du panneau — la bande le traverse d'un bord à
              l'autre de l'écran — tombait sur ce conteneur et non sur le voile
              en dessous, et le menu ne se fermait pas. */}
          {/* LE PANNEAU S'ELARGIT POUR LES IMAGES. Trois colonnes de vignettes
              dans 768 px, ce sont des timbres-poste ; le reste des onglets, lui,
              est fait de lignes de texte et n'a rien a gagner a s'etaler. */}
          <div
            ref={menuBox}
            data-tall={menuTall ? "" : undefined}
            className={
              inColumn
                ? `pointer-events-none absolute bottom-[22px] left-[var(--as-scene-menu-left)] top-[var(--as-scene-top)] z-30 flex w-[var(--as-scene-menu-w)] ${
                    "as-scene-ui-left"
                  }`
                : "pointer-events-none absolute bottom-[calc(100%_-_var(--as-scene-frame-bottom)_+_0.75rem)] left-[var(--as-scene-frame-left)] right-[var(--as-scene-frame-right)] z-30 flex justify-center"
            }
          >
            <div
              className={`pointer-events-auto relative w-full overflow-hidden rounded-2xl as-menu-bg shadow-[0_18px_44px_rgba(0,0,0,0.5)] ring-1 ring-white/10 ${
                inColumn
                  ? "flex flex-col"
                  : galerieOuverte
                    ? "max-w-6xl"
                    : scope === "frame" || scope === "avatar"
                      ? "max-w-5xl"
                      : "max-w-3xl"
              }`}
            >
              {inColumn && touch ? (
                <button
                  type="button"
                  className="as-studio-grip"
                  aria-expanded={menuTall}
                  aria-label={t(menuTall ? "profile.studioMenuSmaller" : "profile.studioMenuBigger")}
                  onClick={(e) => {
                    /* Le clic qui suit un glisser basculerait une seconde fois. */
                    if (e.timeStamp - gripDrag.current > 350) setMenuTall((o) => !o);
                  }}
                  onPointerDown={(e) => {
                    gripFrom.current = e.clientY;
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }}
                  onPointerUp={(e) => {
                    const dy = gripFrom.current == null ? 0 : e.clientY - gripFrom.current;
                    gripFrom.current = null;
                    if (Math.abs(dy) < 14) return;
                    gripDrag.current = e.timeStamp;
                    setMenuTall(dy < 0);
                  }}
                />
              ) : null}
              <div className="as-studio-head relative z-10 flex items-center gap-3 border-b border-white/[0.07] px-4 py-3.5">
                {/* L'onglet Couleur n'a rien à chercher : ses couleurs tiennent
                    toutes à l'écran. Il porte donc son titre, pas un champ qui
                    ne filtrerait rien. */}
                {(scope === "music" || scope === "video" || scope === "oped") && ytLink !== null ? (
                  /* Le lien YouTube prend la place de la recherche, le temps
                     de le coller (18/10/2026). */
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      applyLink();
                    }}
                    className="flex min-w-0 flex-1 flex-col gap-2"
                  >
                    {/* Un titre qui dit ce qu'on est en train de faire, un champ
                        qui ressemble à un champ, et une ligne d'aide qui devient
                        l'erreur (18/10/2026 : « plus clair »). */}
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setYtLink(null);
                          setYtBad(false);
                        }}
                        aria-label={t("profile.studioMusicLinkCancel")}
                        className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-white/55 transition-colors hover:bg-white/10 hover:text-white"
                      >
                        <ChevronLeftIcon className="h-4 w-4" strokeWidth={2.2} />
                      </button>
                      <h2 className="min-w-0 flex-1 truncate font-outfit text-[15px] font-bold text-white">
                        {t(scope === "music" ? "profile.studioMusicLinkTitle" : "profile.studioVideoLinkTitle")}
                      </h2>
                    </div>
                    <div
                      className={`flex items-center gap-2 rounded-xl bg-white/[0.06] py-1.5 pl-3 pr-1.5 ring-1 transition-colors ${
                        ytBad ? "ring-red-400/70" : "ring-white/10 focus-within:ring-action/60"
                      }`}
                    >
                      <LinkIcon className={`h-4 w-4 shrink-0 ${ytBad ? "text-red-300" : "text-white/45"}`} />
                      <input
                        autoFocus
                        value={ytLink}
                        onChange={(e) => {
                          setYtLink(e.target.value);
                          setYtBad(false);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") {
                            e.stopPropagation();
                            setYtLink(null);
                            setYtBad(false);
                          }
                        }}
                        placeholder="https://www.youtube.com/watch?v=…"
                        aria-label={t("profile.studioMusicLinkPh")}
                        aria-invalid={ytBad}
                        className="min-w-0 flex-1 bg-transparent font-karla text-[14px] text-white outline-none placeholder:text-white/25"
                      />
                      <button
                        type="submit"
                        disabled={!ytLink.trim()}
                        className="h-7 shrink-0 rounded-lg bg-action px-3 font-karla text-[11px] font-bold text-white transition-opacity disabled:opacity-40"
                      >
                        {t("profile.studioMusicLinkOk")}
                      </button>
                    </div>
                    <p className={`px-1 font-karla text-[11.5px] ${ytBad ? "text-red-300" : "text-white/40"}`}>
                      {t(ytBad ? "profile.studioMusicLinkBad" : scope === "music" ? "profile.studioMusicLinkHint" : "profile.studioVideoLinkHint")}
                    </p>
                  </form>
                ) : searchable ? (
                  <>
                    <MagnifyingGlassIcon className="h-5 w-5 shrink-0 text-white/45" />
                    {/* Plus de pastille du menu (rose) avant le champ : la
                        barre du bas dit déjà quel menu est ouvert (16/10/2026). */}
                    <input
                      ref={search}
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder={t(
                        scope === "frame"
                          ? "profile.studioFrameSearch"
                          : scope === "avatar"
                            ? "profile.studioAvatarSearch"
                          : scope === "badges"
                            ? "profile.studioBadgesSearch"
                          : scope === "upload"
                            ? "profile.studioBgImportSearch"
                            : "profile.studioSearch",
                      )}
                      className="min-w-0 flex-1 bg-transparent font-karla text-[15px] text-white outline-none placeholder:text-white/35"
                    />
                    {/* Effacer la recherche d'un clic (24/11/2026, Luc), dans
                        tous les menus ; le curseur reste dans le champ. */}
                    {query ? (
                      <button
                        type="button"
                        onClick={() => {
                          setQuery("");
                          search.current?.focus();
                        }}
                        aria-label={t("profile.studioSearchClear", { defaultValue: "Effacer la recherche" })}
                        title={t("profile.studioSearchClear", { defaultValue: "Effacer la recherche" })}
                        className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-white/45 transition-colors hover:bg-white/10 hover:text-white"
                      >
                        <XMarkIcon className="h-4 w-4" strokeWidth={2} />
                      </button>
                    ) : null}
                    {scope === "music" || scope === "video" || scope === "oped" ? (
                      <button
                        type="button"
                        onClick={() => setYtLink("")}
                        title={t("profile.studioMusicLink")}
                        className="flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-white/[0.06] pl-2.5 pr-3 font-karla text-[11px] font-bold text-white/80 ring-1 ring-white/10 transition-colors hover:text-white"
                      >
                        <LinkIcon className="h-3.5 w-3.5" />
                        {t("profile.studioMusicLinkBtn")}
                      </button>
                    ) : null}
                    {/* Les réglages de la grille des cadres : le tri, et la
                        taille des cases (− = plus de cases par ligne, donc plus
                        petites ; + = moins de cases, plus grandes). */}
                    {scope === "frame" ? (
                      <div className="flex shrink-0 items-center gap-1.5">
                        {/* Un menu plutôt qu'une rangée de boutons : sept tris
                            ne tiennent pas à côté de la recherche. */}
                        <div ref={frameSortRef} className="relative">
                          <button
                            type="button"
                            aria-haspopup="listbox"
                            aria-expanded={frameSortOpen}
                            title={t("profile.studioFrameSortLabel")}
                            onClick={() => setFrameSortOpen((o) => !o)}
                            className="flex h-7 items-center gap-1.5 rounded-full bg-white/[0.06] pl-2.5 pr-2 font-karla text-[11px] font-bold text-white/80 ring-1 ring-white/10 transition-colors hover:text-white"
                          >
                            <ArrowsUpDownIcon className="h-3.5 w-3.5" />
                            {t(`profile.studioFrameSort_${frameSort}`)}
                            <ChevronDownIcon className={`h-3.5 w-3.5 transition-transform ${frameSortOpen ? "rotate-180" : ""}`} />
                          </button>
                          {touch ? (
                            <Sheet
                              open={frameSortOpen}
                              onClose={() => setFrameSortOpen(false)}
                              title={t("profile.studioFrameSortLabel")}
                              contentClassName="as-touch-list px-3 pb-4"
                            >
                              {FRAME_SORTS.map((s) => (
                                <button
                                  key={s}
                                  type="button"
                                  role="option"
                                  aria-selected={frameSort === s}
                                  className="as-list-opt"
                                  onClick={() => {
                                    if (s === "random") setFrameSeed((n) => n + 1);
                                    setFrameSort(s);
                                    setFrameSortOpen(false);
                                  }}
                                >
                                  <span className="min-w-0 flex-1 text-left">{t(`profile.studioFrameSort_${s}`)}</span>
                                  {frameSort === s ? <CheckIcon className="h-5 w-5 text-action" /> : null}
                                </button>
                              ))}
                            </Sheet>
                          ) : frameSortOpen ? (
                            <ul
                              role="listbox"
                              aria-label={t("profile.studioFrameSortLabel")}
                              className="absolute right-0 top-full z-30 mt-1.5 min-w-[11rem] rounded-xl as-menu-bg p-1 shadow-xl ring-1 ring-white/10"
                            >
                              {FRAME_SORTS.map((s) => (
                                <li key={s}>
                                  <button
                                    type="button"
                                    role="option"
                                    aria-selected={frameSort === s}
                                    onClick={() => {
                                      if (s === "random") setFrameSeed((n) => n + 1);
                                      setFrameSort(s);
                                      setFrameSortOpen(false);
                                    }}
                                    className={`flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-left font-karla text-[12px] font-bold transition-colors ${
                                      frameSort === s ? "bg-action/20 text-white" : "text-white/65 hover:bg-white/[0.06] hover:text-white"
                                    }`}
                                  >
                                    {t(`profile.studioFrameSort_${s}`)}
                                    {frameSort === s ? <CheckIcon className="h-3.5 w-3.5 text-action" /> : null}
                                  </button>
                                </li>
                              ))}
                            </ul>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          title={t("profile.studioFrameSmaller")}
                          aria-label={t("profile.studioFrameSmaller")}
                          disabled={frameCols >= FRAME_COLS_MAX}
                          onClick={() => setFrameCols((c) => Math.min(FRAME_COLS_MAX, c + 1))}
                          className="grid h-7 w-7 place-items-center rounded-full bg-white/[0.06] text-white/70 ring-1 ring-white/10 transition-colors hover:text-white disabled:opacity-30"
                        >
                          <MinusIcon className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          title={t("profile.studioFrameBigger")}
                          aria-label={t("profile.studioFrameBigger")}
                          disabled={frameCols <= FRAME_COLS_MIN}
                          onClick={() => setFrameCols((c) => Math.max(FRAME_COLS_MIN, c - 1))}
                          className="grid h-7 w-7 place-items-center rounded-full bg-white/[0.06] text-white/70 ring-1 ring-white/10 transition-colors hover:text-white disabled:opacity-30"
                        >
                          <PlusIcon className="h-4 w-4" />
                        </button>
                      </div>
                    ) : null}
                    {/* La taille des cases de personnages, comme les cadres :
                        − = plus de cases par ligne, + = plus grandes. */}
                    {scope === "avatar" ? (
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          title={t("profile.studioFrameSmaller")}
                          aria-label={t("profile.studioFrameSmaller")}
                          disabled={avCols >= 8}
                          onClick={() => setAvCols((c) => Math.min(8, c + 1))}
                          className="grid h-7 w-7 place-items-center rounded-full bg-white/[0.06] text-white/70 ring-1 ring-white/10 transition-colors hover:text-white disabled:opacity-30"
                        >
                          <MinusIcon className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          title={t("profile.studioFrameBigger")}
                          aria-label={t("profile.studioFrameBigger")}
                          disabled={avCols <= 1}
                          onClick={() => setAvCols((c) => Math.max(1, c - 1))}
                          className="grid h-7 w-7 place-items-center rounded-full bg-white/[0.06] text-white/70 ring-1 ring-white/10 transition-colors hover:text-white disabled:opacity-30"
                        >
                          <PlusIcon className="h-4 w-4" />
                        </button>
                      </div>
                    ) : null}
                  </>
                ) : (
                  <>
                    <ScopeIcon className="h-5 w-5 shrink-0 text-white/45" />
                    <h2 className="flex min-w-0 flex-1 items-center gap-2 font-outfit text-[15px] font-bold text-white">
                      {t(`profile.studioKind_${scope}`)}
                      {/* Le nombre de widgets posés, à droite du titre
                          (08/11/2026, Luc), à la place de la ligne « N blocs
                          sur ton profil » sous lui. */}
                      {scope === "widgets" ? (
                        <span className="rounded-full bg-white/10 px-2 py-0.5 font-karla text-xs font-bold tabular-nums text-white/70">
                          {widgets.count}
                        </span>
                      ) : null}
                    </h2>
                  </>
                )}
                {/* Pas de croix dans la colonne : on y change de menu, on ne
                    la vide pas. */}
                <button
                  type="button"
                  onClick={closeMenu}
                  className={`shrink-0 rounded-lg p-1.5 text-white/50 transition-colors hover:bg-white/10 hover:text-white ${
                    inColumn ? "hidden" : ""
                  }`}
                  aria-label={t("common.close", { defaultValue: "Close" })}
                >
                  <XMarkIcon className="h-[1.15rem] w-[1.15rem]" />
                </button>
              </div>

              {/* Les onglets d'un groupe du dock (Image / Bannière…), en
                  sélecteur pleine largeur. Changer d'onglet garde la recherche
                  et l'animé choisi : ses images et ses bannières sont la même
                  galerie. */}
              {(tabGroupOf(scope)?.length ?? 0) > 1 ? (
                /* `pb-2.5` : un espace fixe entre les onglets et la grille, qui
                   ne part pas au défilement (le padding du défileur, lui, s'en
                   va avec la première rangée). */
                <div className="flex items-center gap-2 px-2.5 pb-2.5 pt-2.5">
                  <ScopeTabs
                    group={tabGroupOf(scope)!}
                    scope={scope as PaletteScope}
                    onPick={pickTab}
                    labels={tabGroupOf(scope)!.map((k) =>
                      k === "avatar"
                        ? t("profile.studioAvatarSection")
                        : k === "frame"
                          ? t("profile.studioFrameTab")
                          : t(`profile.studioKind_${k}`),
                    )}
                  />
                  {groupOf(scope)?.includes("image") || groupOf(scope)?.includes("fonds") ? (
                    /* Trois états en un bouton : 1 → 2 → 3 → 1. L'icône montre
                       la grille affichée MAINTENANT, et tourne en changeant.
                       Il reste MONTÉ dans tout le groupe et se replie sur les
                       onglets sans grille (Mur d'animés ; Vidéo et Génériques
                       dans le groupe Vidéo, où seul Custom en a une — 23/10/2026)
                       : il glisse et s'efface au lieu de disparaître d'un coup
                       (la largeur et la marge rattrapent l'écart du `gap-2`). */
                    <span
                      aria-hidden={!densiteVisible}
                      /* Plus de transition sur `width` / `margin` (21/11/2026) :
                         elles redimensionnaient les onglets image par image,
                         pendant le glissement de leur pastille. */
                      className={`grid shrink-0 place-items-center overflow-hidden transition-[opacity,transform] duration-300 ease-[cubic-bezier(.3,.7,.2,1)] ${
                        densiteVisible
                          ? "ml-0 w-[2.35rem] scale-100 opacity-100"
                          : "pointer-events-none -ml-2 w-0 scale-75 opacity-0"
                      }`}
                    >
                    <button
                      tabIndex={densiteVisible ? 0 : -1}
                      type="button"
                      onClick={() => {
                        const d = (densite === 3 ? 1 : densite + 1) as Densite;
                        /* LE REGARD RESTE SUR LA MÊME IMAGE (15/10/2026). La
                           grille se réorganise, et la galerie déroulée se
                           repliait : on perdait l'image qu'on regardait. On
                           garde le dépliage, et on ancre la première tuile
                           visible — après le rendu, le défilement est recalé
                           pour qu'elle reste à la même hauteur à l'écran
                           (`holdAnchor`, le mécanisme de l'accordéon). */
                        const box = scrollerRef.current;
                        if (box) {
                          const haut = box.getBoundingClientRect().top;
                          const tuile = [...box.querySelectorAll<HTMLElement>('[data-anchor^="tuile:"]')].find(
                            (el) => el.getBoundingClientRect().bottom > haut + 8,
                          );
                          if (tuile) holdAnchor(tuile.dataset.anchor!);
                        }
                        setDensite(d);
                        writeDensite(d);
                      }}
                      title={t(`profile.studioDensite_${densite}`)}
                      aria-label={t(`profile.studioDensite_${densite}`)}
                      className="grid h-[2.35rem] w-[2.35rem] shrink-0 place-items-center rounded-xl bg-white/[0.04] text-white/60 ring-1 ring-white/[0.06] transition-colors hover:bg-white/[0.08] hover:text-white group"
                    >
                      {/* Ce qui bouge au clic est DEDANS : un bouton qui rétrécit
                          sous le pointeur perd le clic relâché sur son bord. */}
                      <span className="grid place-items-center transition-transform duration-150 group-active:scale-90">
                        <span
                          className="grid place-items-center transition-transform duration-300 ease-[cubic-bezier(.3,.7,.2,1)]"
                          style={{ transform: `rotate(${(densite - 1) * 90}deg)` }}
                        >
                          <DensiteIcon d={densite} className="h-4 w-4" />
                        </span>
                      </span>
                    </button>
                    </span>
                  ) : null}
                </div>
              ) : null}

              {/* L'ÉDITEUR RESTE EN PLACE (24/10/2026, Luc) : le cadrage de
                  l'avatar au-dessus de la liste, qui défile seule dessous —
                  on cadre en parcourant les personnages. */}
              {scope === "avatar" ? (
                <div className="shrink-0 px-2.5 pb-2.5">
                  <AvatarCropper
                    src={draft.avatar || identity.avatar}
                    name={identity.name}
                    crop={draft.avatarCrop ?? null}
                    onCrop={(c) => patch({ avatarCrop: c })}
                    t={t}
                  />
                  <input
                    ref={avFile}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif,image/avif,video/mp4,video/webm"
                    className="hidden"
                    onChange={(e) => void onAvFile(e.target.files?.[0])}
                  />
                </div>
              ) : null}

              {/* La barre de défilement partagée du site (`as-scroller`) : sur
                  une liste de cadres aussi longue, il faut voir où l'on en est. */}
              <div
                ref={scrollerRef}
                onPointerMove={clavier ? () => setClavier(false) : undefined}
                className={`as-scroller as-menu-body overflow-y-auto p-2.5 ${
                  inColumn ? "flex min-h-0 flex-1 flex-col" : "max-h-[52vh]"
                }`}
                /* La place du lecteur de musique posé par-dessus le bas. */
                style={footPlayer && footSpace && !barMusic ? { marginBottom: footH } : undefined}
              >
                {barVise != null && barVise !== scope ? (
                  /* LE SQUELETTE DU MENU QUI ARRIVE (10/11/2026, Luc : « tous les
                     menus chargent sans lag »). Le menu suivant se prépare en
                     transition ; jusque-là on gardait l'ancien à l'écran, figé.
                     Le squelette prend sa place dès le clic, rendu urgent et
                     léger (l'ancienne liste se démonte au lieu de se redessiner),
                     à la forme du menu attendu. */
                  <MenuSkeleton grid={SKELETON_GRID.has(barVise)} />
                ) : (loading && flat.length === 0) || !settled ? (
                  <MenuSkeleton grid={SKELETON_GRID.has(scope)} />
                ) : sections.length === 0 ? (
                  <p className="px-3 py-10 text-center font-karla text-[15px] text-white/45">
                    {t("profile.studioNoResult")}
                  </p>
                ) : (
                  sections.map((s, i) => (
                    <div
                      /* Les sections de l'animé ouvert changent de clé avec
                         lui : elles se remontent, et rejouent leur entrée. */
                      key={s.panel ? `ouvert-${s.calm ? "presets" : pick}-${i}` : s.id || s.title || `sec-${i}`}
                      /* Pas de `min-h-0` : le sélecteur ne doit jamais être
                         comprimé sous sa hauteur utile — s'il manque de la
                         place, la colonne défile au lieu de tout tasser. */
                      className={
                        s.panel
                          ? "as-acc-in " + /* Un seul cadre pour les sections consécutives de
                               l'animé ouvert : bords hauts sur la première,
                               bas sur la dernière. */
                            `border-x px-1 ${
                              sections[i - 1]?.panel ? "" : "mt-1 rounded-t-2xl border-t pt-1"
                            } ${sections[i + 1]?.panel ? "" : "mb-2 rounded-b-2xl border-b pb-1"}`
                          : s.grow && inColumn
                            ? `flex flex-1 flex-col ${s.fill ? "min-h-0" : ""}`
                            : undefined
                      }
                      style={
                        s.panel
                          ? /* Un preset porté a le rose : le cadre de l'animé
                               ouvert passe au gris, un seul rose à l'écran. */
                            s.muted
                            ? { borderColor: "rgba(255,255,255,.08)", background: "rgba(255,255,255,.02)" }
                            : {
                                borderColor: `color-mix(in srgb, ${accent} 40%, transparent)`,
                                background: `color-mix(in srgb, ${accent} 7%, transparent)`,
                              }
                          : undefined
                      }
                    >
                      {/* Un bloc peut porter son propre intitulé (le sélecteur de
                          couleur nomme lui-même ses deux moitiés) : on ne lui en
                          impose pas un second. */}
                      {s.fold ? (
                        <div className="flex items-center gap-1 pr-2">
                        <button
                          type="button"
                          onClick={s.fold.toggle}
                          aria-expanded={s.fold.open}
                          className="flex min-w-0 flex-1 items-center gap-1.5 px-3 pb-1.5 pt-3 text-left font-karla text-[11px] font-bold uppercase tracking-[.12em] text-white/35 transition-colors hover:text-white/70"
                        >
                          {s.title}
                          {s.fold.count != null ? <span className="font-mono tracking-normal text-white/25">{s.fold.count}</span> : null}
                        </button>
                        {/* Le crayon AVANT le chevron (24/10/2026, Luc) : le
                            chevron reste au bout, à la même place partout. */}
                        {s.fold.edit && s.fold.open ? (
                          <button
                            type="button"
                            onClick={s.fold.edit.toggle}
                            aria-pressed={s.fold.edit.on}
                            title={t(s.fold.edit.on ? "profile.studioPresetEditDone" : "profile.studioPresetEdit")}
                            className={`mt-1.5 grid h-7 shrink-0 place-items-center rounded-full transition-colors ${
                              s.fold.edit.on
                                ? "bg-action px-3 font-karla text-[11px] font-bold text-white hover:bg-action/85"
                                : "w-7 text-white/50 hover:bg-white/10 hover:text-white"
                            }`}
                          >
                            {s.fold.edit.on ? (
                              t("profile.studioPresetEditDone")
                            ) : (
                              /* Le crayon de Mes presets (Material Symbols). */
                              <svg viewBox="0 -960 960 960" className="h-4 w-4" fill="currentColor" aria-hidden>
                                <path d="M200-200h57l391-391-57-57-391 391v57Zm-40 80q-17 0-28.5-11.5T120-160v-97q0-16 6-30.5t17-25.5l505-504q12-11 26.5-17t30.5-6q16 0 31 6t26 18l55 56q12 11 17.5 26t5.5 30q0 16-5.5 30.5T817-647L313-143q-11 11-25.5 17t-30.5 6h-97Zm600-584-56-56 56 56Zm-141 85-28-29 57 57-29-28Z" />
                              </svg>
                            )}
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={s.fold.toggle}
                          aria-expanded={s.fold.open}
                          aria-label={s.title}
                          className="mt-1.5 grid h-7 w-7 shrink-0 place-items-center rounded-full text-white/35 transition-colors hover:text-white/70"
                        >
                          <ChevronDownIcon
                            className={`h-3.5 w-3.5 transition-transform duration-200 ${s.fold.open ? "" : "-rotate-90"}`}
                            strokeWidth={2.4}
                          />
                        </button>
                        </div>
                      ) : s.title ? (
                        <p className="px-3 pb-1.5 pt-3 font-karla text-[11px] font-bold uppercase tracking-[.12em] text-white/35">
                          {s.title}
                        </p>
                      ) : null}
                      {s.node ? (
                        /* Cadres : hors écran, une collection n'est ni mise en page
                           ni peinte (`content-visibility`), elle ne coûte qu'à
                           l'approche. Pas ailleurs : le confinement rogne ce qui
                           déborde (glisser-déposer des badges). `pt-[3px]` garde
                           l'anneau de la case choisie hors de la rognure. */
                        <div
                          className={`px-1 pb-1 ${
                            s.grow && inColumn
                              ? `flex flex-1 flex-col ${s.fill ? "min-h-0" : ""}`
                              : scope === "frame" || scope === "avatar"
                                ? "pt-[3px] [contain-intrinsic-size:auto_240px] [content-visibility:auto]"
                                : ""
                          }`}
                        >
                          {s.node}
                        </div>
                      ) : null}
                      {s.suite && !s.grid ? <Suite onVisible={s.suite} root={scrollerRef} /> : null}
                      {s.grid ? (
                        /* LA GRILLE D'ILLUSTRATIONS. Les mêmes `rows`, donc le
                           même curseur clavier et la même coche que partout
                           ailleurs — seule la mise en page change. `contain` et
                           non `cover` : une affiche est en portrait, un visuel
                           clé en 16/9, et recadrer pour aligner les tuiles
                           montrerait de chaque image ce qu'on n'a pas choisi. */
                        <div className="relative">
                        {/* PAS de clé par densité : elle remontait toutes
                            les tuiles à chaque changement — les images
                            clignotaient, rejouaient leur entrée, et l'image
                            regardée se perdait (15/10/2026). */}
                        <div
                          className={`grid gap-2 px-1 pb-2 ${
                            inColumn
                              ? densite === 1
                                ? "grid-cols-1"
                                : densite === 2
                                  ? "grid-cols-2"
                                  : "grid-cols-3"
                              : s.bande
                                ? "grid-cols-1 lg:grid-cols-2"
                                : densite === 1
                                  ? "grid-cols-1 sm:grid-cols-2"
                                  : densite === 2
                                    ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4"
                                    : "grid-cols-3 sm:grid-cols-4 lg:grid-cols-6"
                          }`}
                        >
                          {s.rows.map((row, j) => {
                            index += 1;
                            const active = clavier && index === cursor;
                            /* LA VIGNETTE D'ABORD. Une tuile fanart.tv charge
                               l'image entière (1920×1080, ~115 Ko, 0,86 s
                               mesuré) ; le même proxy sert sous `/preview/`
                               une réduction de 200×112 (4,7 Ko, 0,45 s). Trop
                               petite pour la tuile, elle tient lieu de fond
                               flou le temps que l'image arrive par-dessus. */
                            const apercu = apercuDe(row.thumb);
                            return (
                              <button
                                key={row.key}
                                data-anchor={`tuile:${row.key}`}
                                type="button"
                                onClick={() => row.run?.()}
                                title={row.hint || row.label}
                                style={{
                                  /* Une cascade courte : chaque tuile 30 ms
                                     après la précédente, plafonnée pour qu'une
                                     page de 24 ne traîne pas. */
                                  ["--i" as string]: Math.min(j % 24, 8),
                                  ...(apercu
                                    ? { backgroundImage: `url("${apercu}")`, backgroundSize: "contain", backgroundPosition: "center", backgroundRepeat: "no-repeat" }
                                    : row.placeholder
                                      ? { backgroundImage: `url("${row.placeholder}")`, backgroundSize: "cover", backgroundPosition: "center" }
                                      : {}),
                                }}
                                /* La tuile prend le FORMAT de ce qu'elle
                                   montre : 1000×185 pour une bande — la mesure
                                   de fanart.tv, et le plus étroit des deux, de
                                   sorte qu'une bannière AniList (1900×400) y
                                   entre entière avec un filet de noir plutôt
                                   que l'inverse. */
                                className={`as-tile-in group relative overflow-hidden rounded-xl bg-black/40 ring-1 transition-colors ${
                                  /* 16/9 : le format de presque toute la pleine page (fonds
                                     fanart.tv en 1920×1080, Wallhaven, TMDB) —
                                     plus de bandes noires autour. */
                                  s.bande ? "aspect-[1000/185]" : "aspect-video"
                                } ${
                                  row.selected
                                    ? "ring-2 ring-action"
                                    : active
                                      ? "ring-white/35"
                                      : "ring-white/10"
                                }`}
                              >
                                {row.thumb ? (
                                  <Image
                                    src={row.thumb}
                                    alt=""
                                    fill
                                    sizes={
                                      s.bande
                                        ? "(min-width: 1024px) 45vw, 90vw"
                                        : "(min-width: 1024px) 20vw, 40vw"
                                    }
                                    /* Les six premières sont celles qu'on voit
                                       en ouvrant : pas de chargement paresseux,
                                       et la priorité réseau. */
                                    loading={j < 6 ? "eager" : "lazy"}
                                    fetchPriority={j < 6 ? "high" : "auto"}
                                    onLoad={(e) => e.currentTarget.setAttribute("data-loaded", "")}
                                    className="as-tile-img object-contain transition-transform duration-300 group-hover:scale-[1.03]"
                                  />
                                ) : null}
                                {row.selected ? (
                                  <span className="absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full bg-action text-white">
                                    <CheckIcon className="h-4 w-4" />
                                  </span>
                                ) : null}
                                {row.hint ? (
                                  <span className="absolute bottom-1.5 left-1.5 rounded bg-black/65 px-1.5 py-0.5 font-karla text-[10px] font-bold text-white/80">
                                    {row.hint}
                                  </span>
                                ) : null}
                              </button>
                            );
                          })}
                        </div>
                        {s.suite ? <Suite onVisible={s.suite} root={scrollerRef} /> : null}
                        {s.fondu ? (
                          /* Le fondu finit sur le fond du cadre de l'animé
                             ouvert (l'accent à 7 % sur la colonne), pour que
                             la dernière rangée s'y efface sans liseré. */
                          <div
                            /* Hauteur FIXE, à peu près une rangée de tuiles :
                               en pourcentage de la grille, le fondu grandissait
                               avec elle et, une fois dépliée, noyait plusieurs
                               rangées dont la dernière entièrement — un grand
                               vide au-dessus du libellé. */
                            className={`pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-center ${
                              s.bande ? "h-14" : densite === 1 ? "h-40" : densite === 2 ? "h-28" : "h-20"
                            }`}
                            style={{
                              background: `linear-gradient(to bottom, transparent, color-mix(in srgb, ${accent} 7%, #14161c) 92%)`,
                            }}
                          >
                            <button
                              type="button"
                              onClick={s.fondu.run}
                              key={s.fondu.label}
                              className="as-fondu-cta group pointer-events-auto rounded-full px-3 pb-0.5 pt-1.5 font-outfit text-[13.5px] font-bold text-white/90 transition-colors duration-200 hover:text-white"
                            >
                              <span className="flex items-center gap-1.5 transition-transform duration-200 group-hover:translate-y-0.5 group-active:scale-95">
                                {s.fondu.label}
                                <span className="as-nudge inline-grid">
                                  <ChevronRightIcon className="h-3.5 w-3.5 rotate-90" strokeWidth={2.4} />
                                </span>
                              </span>
                            </button>
                          </div>
                        ) : null}
                        </div>
                      ) : null}
                      {s.grid ? null : (() => {
                        /* L'index clavier de chaque ligne ne dépend plus de
                           celles réellement montées (liste fenêtrée). */
                        const base = index;
                        index += s.rows.length;
                        const ligne = (row: Row, j: number) => {
                        if (s.panel) rang += 1;
                        const active = clavier && base + j + 1 === cursor;
                        const Icon = row.icon;
                        /* En édition, la ligne porte un champ : un <div>, on
                           n'écrit pas dans un bouton. */
                        const Line = (row.rename ? "div" : "button") as "button";
                        return (
                          <Line
                            key={row.key}
                            data-anchor={row.key}
                            type="button"
                            disabled={row.disabled}
                            onPointerEnter={row.hover ? () => row.hover!(true) : undefined}
                            onPointerLeave={row.hover ? () => row.hover!(false) : undefined}
                            onClick={() => row.run?.()}
                            /* TOUTE LA LISTE EST LÀ, mais le navigateur ne
                               peint que les lignes à l'écran : `content-
                               visibility` saute les autres et leur réserve
                               leur hauteur, donc la barre de défilement est
                               juste dès le départ. (Des tranches chargées au
                               défilement la faisaient remonter à chaque
                               arrivée, 15/10/2026.) Les affiches hors écran,
                               elles, ne sont pas demandées (next/image paresseux). */
                            style={{
                              contentVisibility: "auto",
                              /* La hauteur du CONTENU, sans le rembourrage
                                 (`py-2`, ajouté par-dessus) : 72 px réservés
                                 en faisaient 88, et la liste raccourcissait
                                 en défilant. */
                              containIntrinsicSize: row.cover ? "auto 56px" : "auto 40px",
                              /* Les lignes de l'animé ouvert entrent l'une
                                 après l'autre (21/10/2026) ; plafonné à 12
                                 pour qu'une longue liste ne traîne pas. */
                              ...(s.panel ? { ["--i" as string]: Math.min(rang, 12) } : {}),
                              /* Un preset porté se teinte de rose, comme le
                                 cadre de l'animé ouvert. */
                              ...(row.pink && row.selected
                                ? {
                                    background: `color-mix(in srgb, ${accent} 12%, transparent)`,
                                    boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${accent} 45%, transparent)`,
                                  }
                                : {}),
                            }}
                            className={`${s.panel ? "as-row-in " : ""}group flex w-full items-center gap-3 rounded-xl px-3 text-left transition-colors ${
                              row.cover ? "py-2" : "py-2.5"
                            } ${row.dim ? "opacity-40 grayscale" : ""} ${
                              row.disabled
                                ? "cursor-not-allowed opacity-45"
                                : active
                                  ? /* Le survol (et la navigation au clavier,
                                       qui partagent ce curseur) pose une BOÎTE
                                       GRISE, pas un cadre rose : le rose disait
                                       « choisi » alors que la coche, elle, le
                                       dit déjà — deux marques pour deux états
                                       différents rendaient la ligne survolée
                                       indiscernable de la ligne active. Le survol est en CSS :
                                       il écrivait le curseur à chaque ligne traversée. */
                                    "bg-white/[0.09]"
                                  : "hover:bg-white/[0.09]"
                            }`}
                          >
                            {row.thumb ? (
                              <span
                                className={`relative shrink-0 overflow-hidden rounded-md as-clip-bg [--clip-bg:rgba(0,0,0,0.5)] ${
                                  row.square ? "h-10 w-10" : row.cover ? "h-14 w-10" : "h-9 w-16"
                                }`}
                              >
                                <Image src={row.thumb} alt="" fill sizes="64px" className="object-cover" />
                              </span>
                            ) : row.color ? (
                              <span
                                className="h-8 w-8 shrink-0 rounded-full ring-1 ring-white/20"
                                style={{ background: row.color }}
                              />
                            ) : Icon ? (
                              <Icon className="h-5 w-5 shrink-0 text-white/55" />
                            ) : null}
                            <span className="min-w-0 flex-1">
                              <span className="flex min-w-0 items-center gap-2">
                                {/* La pastille EST le repère : on cherche « le
                                    deuxième ending », pas un titre de chanson.
                                    Mêmes couleurs que la fiche anime — l'accent
                                    du site pour un opening, son bleu pour un
                                    ending. Les valeurs sont écrites ici et non
                                    prises à `--accent-soft` : cette variable
                                    appartient au module CSS de la fiche anime et
                                    ne vaut rien hors de lui. */}
                                {row.chip ? (
                                  <span
                                    className="shrink-0 rounded font-karla text-[10px] font-bold leading-none tracking-[.03em]"
                                    style={{
                                      padding: "3px 5px",
                                      background: row.chip.color
                                        ? `color-mix(in srgb, ${row.chip.color} 16%, transparent)`
                                        : row.chip.op
                                          ? `color-mix(in srgb, ${accent} 16%, transparent)`
                                          : "rgba(120,140,255,0.14)",
                                      color: row.chip.color ?? (row.chip.op ? accent : "#8a9bff"),
                                    }}
                                  >
                                    {row.chip.text}
                                  </span>
                                ) : null}
                                {row.rename ? (
                                  /* Le cadre en pointillés du nom d'un widget
                                     (WidgetGrid) : vidé, le titre d'origine
                                     revient. */
                                  <input
                                    value={row.rename.value}
                                    onChange={(e) => row.rename!.onChange(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
                                      e.stopPropagation();
                                    }}
                                    placeholder={row.rename.placeholder}
                                    maxLength={60}
                                    aria-label={t("profile.studioPresetRename", { defaultValue: "Renommer le preset" })}
                                    size={Math.max(6, (row.rename.value || row.rename.placeholder).length)}
                                    className="[field-sizing:content] w-auto min-w-0 max-w-full rounded-md border border-dashed border-white/25 bg-transparent px-2 py-0.5 font-outfit text-[14px] font-bold text-white outline-none transition-colors placeholder:text-white/45 hover:border-white/45 focus:border-action focus:bg-white/[0.06]"
                                  />
                                ) : (
                                  <span className="truncate font-outfit text-[14px] font-bold text-white/90">
                                    {row.label}
                                  </span>
                                )}
                              </span>
                              {row.hint ? (
                                <span className="block truncate font-karla text-[12px] text-white/40">
                                  {row.hint}
                                </span>
                              ) : null}
                            </span>
                            {row.remove ? (
                              /* Un <span> et non un <button> : la ligne en est
                                 déjà un, et on n'imbrique pas deux boutons. */
                              <span
                                role="button"
                                aria-label={row.removeLabel ?? t("profile.studioCustomRemove")}
                                title={row.removeLabel ?? t("profile.studioCustomRemove")}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  row.remove!();
                                }}
                                className={`grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-full transition hover:bg-white/10 hover:text-white ${
                                  /* En édition, la croix est là sans survol. */
                                  /* Au doigt, sans survol : toujours visible. */
                                  row.rename ? "text-white/60" : "text-white/40 opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                                }`}
                              >
                                <XMarkIcon className="h-4 w-4" />
                              </span>
                            ) : null}
                            {row.selected ? (
                              <CheckIcon className="h-[1.15rem] w-[1.15rem] shrink-0 text-action" />
                            ) : null}
                            {row.expand === false ? (
                              <ChevronRightIcon className="h-4 w-4 shrink-0 text-white/35 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-white/60" strokeWidth={2.2} />
                            ) : null}
                          </Line>
                        );
                        };
                        return !s.panel && s.rows.length > WINDOW_FROM && s.rows.every((r) => r.cover) ? (
                          <WindowedRows rows={s.rows} rowH={WINDOW_ROW} keyOf={(r) => r.key} root={scrollerRef} pinKey={anchor.current?.key} render={ligne} />
                        ) : (
                          s.rows.map(ligne)
                        );
                      })()}
                    </div>
                  ))
                )}
              </div>

              {/* ── L'écoute ──────────────────────────────────────────────
                  `select-none` sur tout le pied : un glissé qui commence sur le
                  rail et finit sur le titre surlignait le texte au passage, et
                  le curseur d'interdiction du glisser-déposer apparaissait
                  par-dessus. */}
              {/* Posé sur la barre, le lecteur PART PAR LA DROITE (et en revient).
                 Il est posé PAR-DESSUS le bas de la liste, qui ne bouge jamais :
                 en glissant, il la découvre au fur et à mesure — pas de fondu,
                 pas de hauteur qui se referme (demande de Luc, 16/10/2026).
                 Fond opaque, sinon la liste se lirait à travers. La marge du
                 bas de la liste (`footH`) n'existe que tant qu'il est là. */}
              {footPlayer ? (
                <div
                  aria-hidden={barMusic}
                  ref={(el) => {
                    footEl.current = el;
                    if (el && el.offsetHeight && el.offsetHeight !== footH) setFootH(el.offsetHeight);
                  }}
                  /* Pas de transition CSS : le glissement est calculé avec
                     celui de la barre (voir `barMusic`). */
                  /* La teinte des cartes du Mur d'animés (`card`, blanc à 3 %),
                     rendue OPAQUE (#1c1d24 sur le fond du panneau) puisque la
                     liste passe dessous (16/10/2026). */
                  /* La hauteur EXACTE de la barre du bas : le passage de l'une
                     à l'autre est une animation, une carte plus haute la cassait
                     (18/10/2026). Étroite, la carte se resserre (`as-mf`). */
                  style={barH ? { height: barH } : undefined}
                  className={`absolute inset-x-0 bottom-0 z-20 flex select-none items-center gap-3 border-t border-white/[0.07] bg-[#1c1d24] px-4 ${barH ? "" : "py-3"} ${
                    barMusic ? "pointer-events-none translate-x-[110%]" : "translate-x-0"
                  }`}
                >
                  {footPlayer}
                  {/* La flèche de droite pose ce lecteur SUR la barre du bas,
                      à la place des menus (comme le rail de la vidéo) : on
                      écoute et on règle les bornes en regardant le profil. */}
                  <button
                    type="button"
                    /* Le menu RESTE ouvert dans sa colonne : le fermer vidait
                       la colonne et perdait l'anime ouvert (16/10/2026). */
                    onClick={() => setBarMusic(true)}
                    aria-label={t("profile.studioMusicToBar")}
                    title={t("profile.studioMusicToBar")}
                    /* Le pendant exact du bouton « revenir » de la barre : une
                       bande pleine hauteur à droite, filet à gauche. */
                    className="-mr-4 grid w-12 shrink-0 place-items-center self-stretch border-l border-white/[0.08] text-white/55 transition-colors hover:bg-white/[0.06] hover:text-white"
                  >
                    <ChevronRightIcon className="h-5 w-5" strokeWidth={2} />
                  </button>
                </div>
              ) : null}

            </div>
          </div>
        </>
      ) : null}

      {/* ── Le lecteur ────────────────────────────────────────────────────
          Il vit ICI, à la racine de l'écran, et non dans le menu Musique.
          Deux raisons, et la seconde est la plus visible :

          1. Un élément démonté puis remonté RECHARGE sa source. Tant que le
             lecteur appartenait au menu, refermer et rouvrir celui-ci jetait la
             lecture en cours et redemandait le fichier. Ici il traverse
             l'ouverture et la fermeture sans rien perdre.
          2. Le dock affiche la progression, donc il lui faut un lecteur qui
             tourne encore quand le menu est fermé.

          `preload="auto"` et pas `metadata` : en « metadata » le navigateur n'a
          que l'en-tête, et chaque saut dans le morceau redemandait sa plage au
          serveur avant de reprendre. Un générique pèse ~2 Mo — chargé une fois,
          il ne fait plus jamais attendre. */}
      {draft.music?.videoId ? (
        /* La vidéo YouTube (version complète, lien collé, bande-annonce),
           dans la petite case habillée comme l'aperçu au survol : lumière
           d'ambiance, lecture au centre, volume en haut à droite (17/10/2026,
           la bande-annonce y revient aussi). Visible dès qu'elle a joué une
           fois ; avant, effacée sans être démontée, pour ne pas recharger.
           Au-dessus du zoom du cadre, qu'elle recouvrait.
           DANS LE CADRE (17/10/2026) : la scène est l'écran du visiteur, la
           case doit y être où le profil la met. Accrochée au bord de la
           fenêtre, elle débordait du cadre, et le petit carré se retrouvait
           dehors. Elle s'ancre donc au coin bas droit du cadre, à l'échelle de
           la scène : 24 px du coin comme sur le profil (`bottom-6 right-6`),
           eux aussi à l'échelle. */
        <div
          /* TOUJOURS LÀ (22/10/2026, Luc), comme sur le profil : la case passe
             du profil au studio avec le cadre, au lieu de disparaître. */
          /* `pointer-events-none` (07/11/2026, Luc) : réduite, la case garde
             sa boîte de 240 px, hors du cadre qui défile — la molette y mourait.
             MusicCard rend le pointeur à la seule case visible. Idem plus bas. */
          ref={catchUp}
          className="as-scene-follow pointer-events-none z-[10004]"
        >
          <YouTubeMusic
            ref={preview}
            videoId={draft.music.videoId}
            /* Même case que le profil (17/10/2026) : 240 px, petit carré hors
               survol, égaliseur. */
            className="h-[240px] w-[240px]"
            /* L'image du morceau, jamais la vidéo. */
            cover={draft.music.cover}
            card={{
              minimizable: true,
              playing,
              muted: vol === 0,
              volume: vol > 0 ? vol : lastVol.current,
              onToggle: () => {
                const el = preview.current;
                if (!el) return;
                if (el.paused) playInClip(el);
                else el.pause();
              },
              onMuted: (m) =>
                setVol((v) => {
                  if (m) {
                    if (v > 0) lastVol.current = v;
                    return 0;
                  }
                  return lastVol.current || PREVIEW_DEFAULT_VOLUME;
                }),
              onVolume: (v) => {
                if (v > 0) lastVol.current = v;
                setVol(v);
              },
              fallback: PREVIEW_DEFAULT_VOLUME,
              back: musicBack,
            }}
            onPlay={() => {
              setPlaying(true);
              setYtShown(true);
            }}
            onPause={() => setPlaying(false)}
            onEnded={() => setPlaying(false)}
            onWaiting={() => setBuffering(true)}
            onPlaying={() => setBuffering(false)}
            onDuration={(d) => setLen(d)}
            onTime={(x) => setAt(x)}
            onError={() => {
              setPlaying(false);
              setBuffering(false);
            }}
          />
        </div>
      ) : draft.music ? (
        <>
        <audio
          ref={(el) => {
            preview.current = el;
          }}
          src={audioFirst(draft.music.url)}
          onError={(e) => {
            const url = draft.music?.url;
            if (url && e.currentTarget.src !== url) e.currentTarget.src = url;
          }}
          preload="auto"
          onPlay={() => {
            setPlaying(true);
            setYtShown(true);
          }}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onWaiting={() => setBuffering(true)}
          onPlaying={() => setBuffering(false)}
          onCanPlay={() => setBuffering(false)}
          onLoadedMetadata={(e) => setLen(e.currentTarget.duration || 0)}
          /* Le suivi fin appartient à la boucle d'animation ci-dessus ; celui-ci
             ne sert qu'à l'arrêt, où il n'y a pas de boucle qui tourne. */
          onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)}
        />
        {/* SA CASE (17/10/2026) : la même que la version YouTube, à la même
            place, la pochette à la place du lecteur. */}
        <div
          /* TOUJOURS LÀ (22/10/2026, Luc), comme sur le profil : la case passe
             du profil au studio avec le cadre, au lieu de disparaître. */
          ref={catchUp}
          className="as-scene-follow pointer-events-none z-[10004]"
        >
          <MusicCard
            className="h-[240px] w-[240px]"
            art={draft.music.cover || draft.url || ""}
            showArt
            started={ytShown}
            eqKey={draft.music.url}
            clock={() => preview.current?.currentTime ?? 0}
            live={() => !!preview.current && !preview.current.paused}
            playing={playing}
            muted={vol === 0}
            volume={vol > 0 ? vol : lastVol.current}
            onToggle={() => {
              const el = preview.current;
              if (!el) return;
              if (el.paused) playInClip(el);
              else el.pause();
            }}
            onMuted={(m) =>
              setVol((v) => {
                if (m) {
                  if (v > 0) lastVol.current = v;
                  return 0;
                }
                return lastVol.current || PREVIEW_DEFAULT_VOLUME;
              })
            }
            onVolume={(v) => {
              if (v > 0) lastVol.current = v;
              setVol(v);
            }}
            fallback={PREVIEW_DEFAULT_VOLUME}
            minimizable
            back={musicBack}
          />
        </div>
        </>
      ) : videoDraft ? (
        /* LA CASE DU FOND VIDÉO, comme sur le profil (21/10/2026) : sans
           musique, la vidéo a la sienne, au même coin. Le volume est celui
           qu'on enregistre (`videoVolume`), le même que le curseur de la
           carte vidéo. */
        <div ref={catchUp}
          className="as-scene-follow pointer-events-none z-[10004]">
          <MusicCard
            className="h-[240px] w-[240px]"
            art={videoThumb || "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=="}
            showArt
            started={vPlaying}
            silent={isFondMuet(draft.url)}
            eqKey={videoIdentity}
            clock={() => vAt}
            live={() => vPlaying && (draft.videoVolume ?? 0) > 0}
            playing={vPlaying}
            muted={(draft.videoVolume ?? 0) === 0 || bgMuted}
            volume={(draft.videoVolume ?? 0) > 0 ? draft.videoVolume : lastVideoVol.current}
            onToggle={toggleVideo}
            onMuted={(m) => {
              /* Coupé sur le profil : rétablir le son ne fait que lever ce muet. */ if (!m && bgMuted) { setBgMuted(false); if (draft.videoVolume > 0) return; } if (m && draft.videoVolume > 0) lastVideoVol.current = draft.videoVolume;
              patch({ videoVolume: m ? 0 : lastVideoVol.current || DEFAULT_VIDEO_VOLUME });
            }}
            onVolume={(v) => {
              if (v > 0) lastVideoVol.current = v;
              if (v > 0 && bgMuted) setBgMuted(false); patch({ videoVolume: clampVolume(v) });
            }}
            fallback={DEFAULT_VIDEO_VOLUME}
            minimizable
          />
        </div>
      ) : null}

      {/* ── La scène ──────────────────────────────────────────────────────
          Le profil recule, puis glisse à droite (ProfileStage). La place
          libérée porte : en haut le titre et la validation ; à gauche le MENU
          DES FONDS — les sortes de fond, puis la palette de celle ouverte ;
          en bas, sous le cadre, une boîte par réglage du profil (agencement,
          cadre, musique, flou). La flèche rend au profil sa taille réelle et
          ne laisse qu'une pilule. Les colonnes reprennent la géométrie de
          globals.css (`--as-scene-dock-*`) : 27 vw à gauche, 2 vw à droite. */}
      {mini ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-4 z-30 flex justify-center px-3">
          <div className="as-scene-pill pointer-events-auto flex max-w-full items-center gap-2 rounded-full bg-[rgba(20,22,28,.9)] py-1.5 pl-3 pr-1.5 shadow-[0_18px_44px_rgba(0,0,0,0.6)] ring-1 ring-white/10 backdrop-blur-xl">
            <span className="font-outfit text-sm font-bold">{t("profile.studioTitle")}</span>
            <span className="w-2" />
            {cancelButton}
            {saveButton}
            {sizeToggle}
          </div>
        </div>
      ) : (
        <>
          <div className="as-scene-ui as-scene-ui-top pointer-events-auto absolute inset-x-0 top-0 z-30 flex h-[var(--as-scene-top)] items-center gap-2 pl-[var(--as-scene-menu-left)] pr-[var(--as-scene-frame-right)]">
            {/* LE TITRE SEUL (25/10/2026, Luc : « change tout et mets juste
                Personnalisation du profil ») : plus de pastille « En direct »,
                plus le nom du fond porté à côté. */}
            <h2 className="font-outfit text-xl font-bold">{t("profile.studioTitle")}</h2>
            <span className="min-w-[1rem] flex-1" />
            {/* Annuler et Enregistrer, rien d'autre (25/10/2026, Luc) : « Revenir
                à l'automatique » et la flèche de réduction sont retirés. */}
            {cancelButton}
            {saveButton}
          </div>

          {/* LA barre du bas, sous le cadre : TOUS les menus y sont, et celui
              qui est ouvert à gauche y est allumé. La colonne de gauche n'est
              jamais vide — on y change de menu, on ne la ferme pas. */}
          <div className="as-scene-ui as-scene-ui-bottom pointer-events-none absolute bottom-[22px] left-[var(--as-scene-frame-left)] right-[var(--as-scene-frame-right)] top-[var(--as-scene-frame-bottom)] z-30 flex items-stretch pt-3.5">
          {/* Hauteur imposée par la scène (BOTTOM_BAR) : le bas du bandeau tombe
              au même niveau que le bas de la colonne de gauche (22 px). */}
          <div className="pointer-events-auto relative h-full w-full overflow-hidden rounded-2xl as-menu-bg shadow-[0_18px_44px_rgba(0,0,0,0.5)] ring-1 ring-white/10">
          <div
            ref={barLayerEl}
            aria-hidden={!showMusic}
            /* Glissement calculé avec la copie du menu (voir `barMusic`). */
            className={`absolute inset-0 flex items-stretch ${
              showMusic ? "translate-x-0" : "pointer-events-none -translate-x-full"
            }`}
          >
            <div className="flex h-full min-w-0 flex-1 select-none items-center gap-3 pl-4 pr-4">
              {/* Rendu aussi pendant qu'il glisse vers la sortie. */}
              {barMusic || barMusicMounted ? footPlayer : null}
            </div>
            <button
              type="button"
              onClick={() => setBarMusic(false)}
              tabIndex={showMusic ? 0 : -1}
              title={t("profile.studioShowMenus")}
              aria-label={t("profile.studioShowMenus")}
              className="grid w-12 shrink-0 place-items-center border-l border-white/[0.08] text-white/55 transition-colors hover:bg-white/[0.06] hover:text-white"
            >
              <ChevronLeftIcon className="h-5 w-5" strokeWidth={2} />
            </button>
          </div>
          <div
            ref={menusEl}
            data-tour="bar"
            aria-hidden={showMusic}
            /* `as-scene-menus` : sur telephone la rangee defile (mobile.css). */
            className={`as-scene-menus flex h-full w-full items-stretch divide-x divide-white/[0.08] transition-transform duration-500 ease-[cubic-bezier(.22,1,.36,1)] ${
              showMusic ? "pointer-events-none translate-x-full" : "translate-x-0"
            }`}
          >
            <SceneBox
              label={t("profile.studioBackground")}
              /* Par les groupes du dock, pas par DRESSING_KINDS : l'onglet
                 Custom (« fonds ») n'est pas une sorte de fond et laissait
                 le bloc éteint (24/10/2026, Luc). */
              active={groupOf(barScope) != null}
              fit
              tour="background"
            >
              {DOCK_GROUPS.map((kinds) => {
                const id = kinds[0];
                const Icon = KIND_ICON[id];
                const on = kinds.includes(scope as DressingKind);
                /* Le point dit « c'est le fond porté » ; le rose, « ce menu est
                   ouvert ». Les deux ne désignent pas toujours la même case. */
                const worn =
                  !!draft.kind && kinds.includes(draft.kind) && hasOwnPlate(draft);
                return (
                  <button
                    key={id}
                    type="button"
                    data-tour={`bg-${id}`}
                    onClick={() => {
                      /* Le groupe s'ouvre sur l'onglet du fond porté s'il en
                         fait partie, sinon sur le premier ; ouvert, il revient
                         à la liste de son onglet. */
                      openScope(
                        on
                          ? (scope as DressingKind)
                          : draft.kind && kinds.includes(draft.kind)
                            ? /* Une bande-annonce se choisit dans Génériques,
                                 un fond animé dans Fonds. */
                              draft.trailerId && kinds.includes("oped")
                              ? "oped"
                              : isFondUrl(draft.url) && kinds.includes("fonds")
                                ? "fonds"
                                : draft.kind
                            : id,
                      );
                    }}
                    title={t(`profile.studioKind_${id}`)}
                    aria-label={t(`profile.studioKind_${id}`)}
                    aria-pressed={on}
                    className={`relative grid h-10 w-10 shrink-0 place-items-center rounded-xl transition-colors ${
                      on
                        ? "bg-action text-white shadow-[0_6px_18px_rgba(233,69,96,.35)]"
                        : "text-white/55 hover:bg-white/[0.08] hover:text-white"
                    }`}
                  >
                    <Icon className="h-5 w-5" strokeWidth={1.7} />
                    {worn ? (
                      <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    ) : null}
                  </button>
                );
              })}
            </SceneBox>
            <SceneBox tour="layout" label={t("profile.studioKind_layout")} active={barScope === "layout"} onOpen={() => openScope("layout")}>
              <button
                type="button"
                onClick={() => openScope("layout")}
                className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
              >
                <LayoutIcon className="h-6 w-6 shrink-0 text-white/75" strokeWidth={1.6} />
                <span className="truncate font-outfit text-[13.5px] font-bold">
                  {t(`profile.studioLayout_${draft.layout ?? "band"}`)}
                </span>
              </button>
            </SceneBox>

            {/* WIDGETS (07/11/2026, Luc) : la bibliothèque de blocs dans la
                colonne de gauche ; la case dit combien sont posés. */}
            <SceneBox tour="widgets" label={t("profile.studioKind_widgets")} active={barScope === "widgets"} onOpen={() => openScope("widgets")}>
              <button
                type="button"
                onClick={() => openScope("widgets")}
                className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
              >
                <WidgetAddIcon className="h-6 w-6 shrink-0 text-white/75" strokeWidth={1.6} />
                <span className="truncate font-outfit text-[13.5px] font-bold">
                  {/* Le nom du menu seul, sans le nombre (08/11/2026, Luc). */}
                  {t("profile.studioKind_widgets")}
                </span>
              </button>
            </SceneBox>

            {/* Avatar et cadre : un bouton, deux onglets dans le menu. Il rouvre
                le dernier des deux qu'on a ouvert. */}
            <SceneBox tour="avatar" label={t("profile.studioAvatarSection")} active={barScope === "avatar" || barScope === "frame"} onOpen={() => openScope(lastAvatarTab.current)}>
              <button
                type="button"
                onClick={() => openScope(lastAvatarTab.current)}
                className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
              >
                {/* LA VERSION 4 (24/10/2026, Luc) : l'avatar porté, son nom, et
                    l'état du cadre dessous — comme la pochette et le titre de
                    MUSIQUE. */}
                {draft.avatar || identity.avatar ? (
                  <MediaThumb
                    src={draft.avatar || identity.avatar!}
                    className="h-9 w-9 shrink-0 rounded-full object-cover object-[50%_20%]"
                    style={cropStyle(draft.avatarCrop)}
                  />
                ) : (
                  <UserCircleIcon className="h-9 w-9 shrink-0 text-white/75" strokeWidth={1.4} />
                )}
                <span className="flex min-w-0 flex-col leading-[1.15]">
                  <span className="truncate font-outfit text-[13.5px] font-bold">
                    {draft.avatar
                      ? draft.avatarName || t("profile.studioAvatarCustom")
                      : t("profile.studioAvatarDefault")}
                  </span>
                  <span className="truncate font-karla text-[11px] font-medium text-white/50">
                    {t(draft.frame ? "profile.studioFrameOn" : "profile.studioFrameOff")}
                  </span>
                </span>
              </button>
            </SceneBox>

            <SceneBox tour="badges" label={t("profile.studioKind_badges")} active={barScope === "badges"} onOpen={() => openScope("badges")}>
              <button
                type="button"
                onClick={() => openScope("badges")}
                className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
              >
                {/* LES BADGES CHOISIS, quand il y en a (25/10/2026, Luc) : la
                    case montre ce qui est porté, comme l'avatar et la musique.
                    Sinon le trophée et le libellé. */}
                {(() => {
                  const chosen = (draft.badges ?? []).filter((id) => BY_ID[id] && earned?.[id]);
                  if (!chosen.length)
                    return (
                      <>
                        <TrophyIcon className="h-6 w-6 shrink-0 text-white/75" strokeWidth={1.6} />
                        <span className="truncate font-outfit text-[13.5px] font-bold">
                          {t("profile.studioBadgesSection")}
                        </span>
                      </>
                    );
                  return (
                    <span className="flex items-center gap-1.5">
                      <BadgeDefs />
                      {chosen.map((id) => (
                        <span key={id} title={t(`badges.${id}.name`)} className="-my-[3px] shrink-0">
                          <BadgeToken
                            id={id}
                            rarity={BY_ID[id].rarity}
                            icon={BY_ID[id].icon}
                            tag={BY_ID[id].tag}
                            unlocked
                            animate={false}
                            /* 42 px de boîte pour un hexagone qui PARAÎT aussi
                               gros que l'avatar rond de 36 px de la case voisine :
                               l'hexagone est tracé avec une marge dans sa boîte
                               (36 px le faisaient paraître plus petit). */
                            size={42}
                          />
                        </span>
                      ))}
                    </span>
                  );
                })()}
              </button>
            </SceneBox>

            <SceneBox tour="music" label={t("profile.studioKind_music")} active={barScope === "music"} grow onOpen={() => openScope("music")}>
              {/* Deux commandes, pas une : la pochette lance et arrête, le
                  texte ouvre le menu (un bouton dans un bouton n'existe pas). */}
              {draft.music ? (
                <button
                  type="button"
                  onClick={() => {
                    const el = preview.current;
                    if (!el) return;
                    if (el.paused) {
                      if (el.currentTime < from || el.currentTime > to) el.currentTime = from;
                      playSafe(el);
                    } else el.pause();
                  }}
                  aria-label={t(playing ? "profile.studioMusicPause" : "profile.studioMusicPlay")}
                  className="group relative h-10 w-10 shrink-0 overflow-hidden rounded-xl as-clip-bg [--clip-bg:rgba(0,0,0,0.5)]"
                >
                  {draft.music.cover ? (
                    <Image src={draft.music.cover} alt="" fill sizes="40px" className="object-cover" />
                  ) : null}
                  <span className="absolute inset-0 grid place-items-center bg-black/45 text-white transition-colors group-hover:bg-black/65">
                    {buffering ? (
                      <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                    ) : playing ? (
                      <PauseIcon className="h-4 w-4 drop-shadow" />
                    ) : (
                      <PlayIcon className="ml-0.5 h-4 w-4 drop-shadow" />
                    )}
                  </span>
                </button>
              ) : (
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/[0.07] text-white/45">
                  <SpeakerWaveIcon className="h-5 w-5" strokeWidth={1.7} />
                </span>
              )}
              <button
                type="button"
                onClick={() => openScope("music")}
                className="min-w-0 flex-1 rounded-lg text-left"
              >
                <span className="block truncate font-outfit text-[13.5px] font-bold text-white">
                  {draft.music ? draft.music.title : t("profile.studioMusicNone")}
                </span>
                <span className="block truncate font-karla text-[11.5px] leading-snug text-white/40">
                  {draft.music
                    ? [draft.music.artist, draft.music.slug].filter(Boolean).join(" · ")
                    : t("profile.studioMusicAdd")}
                </span>
                {draft.music && to > from ? (
                  <span className="mt-1 block h-[3px] w-full overflow-hidden rounded-full bg-white/12">
                    <span
                      className="block h-full rounded-full bg-action"
                      style={{
                        width: `${((Math.min(Math.max(at, from), to) - from) / (to - from)) * 100}%`,
                      }}
                    />
                  </span>
                ) : null}
              </button>
              {/* Retirer la musique sans rouvrir son menu, comme le cadre. */}
              {draft.music ? (
                <button
                  type="button"
                  onClick={() => {
                    preview.current?.pause();
                    patch({ music: null });
                  }}
                  title={t("profile.studioMusicRemove", { defaultValue: "Retirer la musique" })}
                  aria-label={t("profile.studioMusicRemove", { defaultValue: "Retirer la musique" })}
                  className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-white/50 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <XMarkIcon className="h-4 w-4" />
                </button>
              ) : null}
            </SceneBox>

            {/* Le curseur du flou reprend `as-range`, celui des réglages de
                widget. Une seule poignée : on lui rend le clic sur le rail. */}
            <SceneBox
              label={t("profile.studioBlur")}
              extra={
                <span className="rounded-md bg-white/[0.07] px-1.5 py-0.5 font-karla text-[11px] font-bold text-white/80">
                  {/* UNE ÉCHELLE DE 0 À 32 px (25/10/2026, Luc) : celle que le
                      curseur avait avant, gardée à l'affichage. Le flou réel
                      vaut le double (2 à 64 px) — c'est l'échelle qui compte
                      pour régler, pas le chiffre du filtre. */}
                  {Math.round(draft.blur / 2)} px
                </span>
              }
            >
              <span className="as-range relative block h-4 w-full">
                <span className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-white/[0.14]" />
                <span
                  className="absolute left-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-action"
                  style={{ width: `${((draft.blur - MIN_BLUR) / (MAX_BLUR - MIN_BLUR)) * 100}%` }}
                />
                <input
                  type="range"
                  min={MIN_BLUR}
                  max={MAX_BLUR}
                  step={2}
                  value={draft.blur}
                  onChange={(e) => patch({ blur: clampBlur(e.target.value) })}
                  /* En ligne : `.as-range input[type=range]` coupe les clics
                     avec une spécificité qu'un utilitaire seul ne dépasse pas. */
                  style={{ pointerEvents: "auto" }}
                  aria-label={t("profile.studioBlur")}
                />
              </span>
            </SceneBox>
          </div>
          </div>
          </div>
        </>
      )}
    </div>
    </>
  );
}

/**
 * LES RÉGLAGES DU MUR D'ANIMÉS, en trois cartes qui répondent chacune à UNE
 * question : qu'est-ce que le mur montre maintenant (l'aperçu et le geste qui
 * le porte), qu'est-ce qui y entre (les listes, la note), et comment il bouge.
 * Des cartes et non des intitulés à la suite : la première version empilait
 * cinq titres de même poids, et l'œil ne savait pas où finissait le filtre et
 * où commençait l'animation (15/10/2026).
 *
 * LES LISTES SONT UN MENU DÉROULANT À CASES. Les pastilles prenaient trois
 * lignes dès qu'on avait quelques listes personnalisées, et repoussaient tout
 * le reste. Le bouton fermé résume le choix ; ouvert, il montre toutes les
 * listes avec leur couleur et leur nombre. Elles se COMBINENT (union) ; aucune
 * cochée = toute la liste.
 */
function WallPanel({
  entries,
  wall,
  worn,
  onChange,
  t,
}: {
  entries: ProfileEntry[];
  wall: DressingWall;
  /** Le mur est le fond du brouillon. */
  worn: boolean;
  onChange: (next: DressingWall) => void;
  t: (key: string, opts?: any) => string;
}) {
  const set = (p: Partial<DressingWall>) => onChange({ ...wall, ...p });
  const shown = useMemo(() => wallEntries(entries, wall), [entries, wall]);
  const candidats = useMemo(() => wallCandidates(entries, wall), [entries, wall]);
  const exclus = useMemo(() => new Set(wall.excluded ?? []), [wall.excluded]);
  const [choix, setChoix] = useState(false);
  const choixScroll = useRef<HTMLDivElement | null>(null);
  const [cherche, setCherche] = useState("");
  const [taille, setTaille] = useState<TailleLigne>(() => readTailleLigne());
  /* La liste du sélecteur : par titre, pas dans l'ordre mélangé du mur — on y
     cherche un animé, on ne le regarde pas défiler. */
  const trouves = useMemo(() => {
    const q = cherche.trim().toLowerCase();
    return candidats
      .map((e) => ({ e, titre: entryTitle(e) }))
      .filter(({ titre }) => !q || titre.toLowerCase().includes(q))
      .sort((a, b) => a.titre.localeCompare(b.titre));
  }, [candidats, cherche]);
  const exclure = (ids: number[], off: boolean) => {
    const next = new Set(exclus);
    for (const id of ids) {
      if (off) next.add(id);
      else next.delete(id);
    }
    set({ excluded: [...next] });
  };
  const withCover = useMemo(() => entries.filter((e) => !!e.cover), [entries]);
  const lists = useMemo(() => {
    const all = [
      "favourites",
      ...Object.values(STATUS_TO_LIST),
      ...customListNames(entries).map((n) => `custom:${n}`),
    ];
    return all
      .map((id) => ({ id, n: withCover.filter((e) => inList(e, id)).length }))
      .filter((l) => l.n > 0 || wall.lists.includes(l.id));
  }, [entries, withCover, wall.lists]);
  const toggle = (id: string) =>
    set({ lists: wall.lists.includes(id) ? wall.lists.filter((l) => l !== id) : [...wall.lists, id] });

  /* Le menu se ferme au clic dehors et sur Échap — et Échap ne remonte pas :
     le studio, lui, n'a rien à fermer sur cette touche. */
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const touch = useTouchUI();
  useEffect(() => {
    if (!menu || touch) return; // au doigt, un panneau : il se ferme lui-meme
    const down = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenu(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenu(false);
    };
    document.addEventListener("mousedown", down);
    window.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      window.removeEventListener("keydown", key);
    };
  }, [menu, touch]);

  const meta = (id: string) => {
    const custom = id.startsWith("custom:") ? id.slice("custom:".length) : null;
    return {
      label:
        id === "favourites"
          ? t("profile.widgets.options.sourceFavourites")
          : custom ?? listLabel(t as any, id),
      color: id === "favourites" ? null : custom ? customListColor(custom) : LIST_COLORS[id],
      custom: !!custom,
    };
  };
  const dot = (id: string) => {
    const m = meta(id);
    return id === "favourites" ? (
      <HeartIcon className="h-3 w-3 shrink-0 text-action" />
    ) : (
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: m.color ?? "#fff" }} />
    );
  };
  /* Le résumé du bouton fermé : le nom quand il n'y en a qu'une, les pastilles
     et le nombre au-delà — trois noms ne tiennent pas sur la ligne. */
  const resume =
    wall.lists.length === 0 ? (
      <span className="truncate">{t("profile.studioWallAll")}</span>
    ) : wall.lists.length === 1 ? (
      <span className="flex min-w-0 items-center gap-1.5">
        {dot(wall.lists[0])}
        <span className="truncate">{meta(wall.lists[0]).label}</span>
      </span>
    ) : (
      <span className="flex min-w-0 items-center gap-2">
        <span className="flex shrink-0 -space-x-0.5">{wall.lists.slice(0, 4).map((l) => <span key={l} className="grid h-3 w-3 place-items-center">{dot(l)}</span>)}</span>
        <span className="truncate">{t("profile.studioWallListsN", { count: wall.lists.length })}</span>
      </span>
    );

  const sw = (on: boolean, flip: () => void, label: string) => (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={flip}
      className={`relative h-[18px] w-8 shrink-0 rounded-full transition-colors ${on ? "bg-action" : "bg-white/[0.16]"}`}
    >
      <span
        className={`absolute left-0.5 top-0.5 h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
          on ? "translate-x-[14px]" : ""
        }`}
      />
    </button>
  );
  /** Une carte : un en-tête (icône, titre, et à droite de quoi le piloter). */
  const card = (icon: ReactNode, title: string, body: ReactNode, aside?: ReactNode) => (
    <section className="shrink-0 rounded-xl bg-white/[0.03] ring-1 ring-white/[0.07]">
      <header className="flex items-center gap-2 border-b border-white/[0.06] px-3 py-2.5">
        <span className="text-white/45">{icon}</span>
        <h3 className="min-w-0 flex-1 font-outfit text-[13px] font-bold text-white/90">{title}</h3>
        {aside}
      </header>
      <div className="flex flex-col gap-4 p-3">{body}</div>
    </section>
  );
  const label = (text: string) => (
    <p className="pb-1.5 font-karla text-[11px] font-bold uppercase tracking-[.12em] text-white/35">{text}</p>
  );
  const row = (id: string, n: number) => {
    const on = wall.lists.includes(id);
    return (
      <button
        key={id}
        type="button"
        role="menuitemcheckbox"
        aria-checked={on}
        onClick={() => toggle(id)}
        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left font-karla text-[12.5px] font-bold text-white/80 transition-colors hover:bg-white/[0.06] hover:text-white"
      >
        <span
          className={`grid h-4 w-4 shrink-0 place-items-center rounded-[5px] ring-1 transition-colors ${
            on ? "bg-action ring-action" : "ring-white/25"
          }`}
        >
          {on ? <CheckIcon className="h-3 w-3 text-white" /> : null}
        </span>
        {dot(id)}
        <span className="min-w-0 flex-1 truncate">{meta(id).label}</span>
        <span className="tabular-nums text-white/35">{n}</span>
      </button>
    );
  };
  const statuts = lists.filter((l) => !meta(l.id).custom);
  const perso = lists.filter((l) => meta(l.id).custom);
  const DIR_ICON = { up: ArrowUpIcon, down: ArrowDownIcon, alt: ArrowsUpDownIcon } as const;

  const choixListes = (
    <>
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={wall.lists.length === 0}
                  onClick={() => set({ lists: [] })}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left font-karla text-[12.5px] font-bold text-white/80 transition-colors hover:bg-white/[0.06] hover:text-white"
                >
                  <span
                    className={`grid h-4 w-4 shrink-0 place-items-center rounded-full ring-1 ${
                      wall.lists.length === 0 ? "bg-action ring-action" : "ring-white/25"
                    }`}
                  >
                    {wall.lists.length === 0 ? <span className="h-1.5 w-1.5 rounded-full bg-white" /> : null}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{t("profile.studioWallAll")}</span>
                  <span className="tabular-nums text-white/35">{withCover.length}</span>
                </button>
                {statuts.length ? (
                  <>
                    <p className="px-2.5 pb-1 pt-2.5 font-karla text-[10.5px] font-bold uppercase tracking-[.12em] text-white/30">
                      {t("profile.studioWallStatuses")}
                    </p>
                    {statuts.map((l) => row(l.id, l.n))}
                  </>
                ) : null}
                {perso.length ? (
                  <>
                    <p className="px-2.5 pb-1 pt-2.5 font-karla text-[10.5px] font-bold uppercase tracking-[.12em] text-white/30">
                      {t("profile.studioWallCustom")}
                    </p>
                    {perso.map((l) => row(l.id, l.n))}
                  </>
                ) : null}
                <p className="border-t border-white/[0.06] px-2.5 pb-1 pt-2 font-karla text-[11px] text-white/35">
                  {t("profile.studioWallListsHint")}
                </p>
    </>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 p-1">
      {/* 1. LES ANIMÉS DU MUR. La carte prend toute la hauteur que les deux
          autres laissent : fermée, une mosaïque des affiches qui y passent ;
          ouverte, la liste complète, avec une recherche et une case par animé
          pour en retirer un ou le remettre. */}
      <section className="flex min-h-[10rem] flex-1 flex-col overflow-hidden rounded-xl bg-white/[0.04] ring-1 ring-white/[0.07]">
        {/* PLUS D'EN-TÊTE (15/10/2026) : le compte est sur le bouton du menu
            (685/685), et « Fond actuel » ne disait rien qu'on ne voie déjà sur
            le profil. Restent les deux choses qui servent : porter le mur tant
            qu'il ne l'est pas, et le message d'un mur vide ou retouché. */}
        {!worn ? (
          <button
            type="button"
            onClick={() => onChange(wall)}
            className="group mx-3 mt-3 rounded-lg bg-action px-3.5 py-2 font-karla text-[12.5px] font-bold text-white transition-[filter] hover:brightness-110"
          >
            <span className="inline-block transition-transform duration-150 group-active:scale-95">
              {t("profile.studioWallUse")}
            </span>
          </button>
        ) : null}
        {shown.length === 0 || candidats.length > shown.length ? (
          <p className="mx-3 mt-2.5 font-karla text-[11.5px] leading-snug text-white/45">
            {shown.length === 0
              ? t("profile.studioWallEmpty")
              : t("profile.studioWallRemoved", { count: candidats.length - shown.length })}
          </p>
        ) : null}

        {/* Le bouton du menu : la mosaïque (fermé) ou la liste (ouvert). */}
        <button
          type="button"
          aria-expanded={choix}
          onClick={() => {
            setChoix((o) => !o);
            setCherche("");
          }}
          /* DEUX LIGNES, et la seconde dit à quoi sert le menu : « Choisir les
             animés » seul ne laissait pas deviner qu'on pouvait en retirer un
             par un en le déroulant (15/10/2026). */
          className={`group mx-3 mt-3 flex items-center gap-2.5 rounded-lg px-3 py-2 text-left font-karla ring-1 transition-colors ${
            choix ? "bg-action/[0.12] ring-action/40" : "bg-white/[0.05] ring-white/10 hover:bg-white/[0.08]"
          }`}
        >
          <Squares2X2Icon className="h-4 w-4 shrink-0 text-white/55" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[12.5px] font-bold text-white/90">{t("profile.studioWallPick")}</span>
            <span className="block text-[11px] leading-snug text-white/45">
              {t(choix ? "profile.studioWallPickClose" : "profile.studioWallPickHint")}
            </span>
          </span>
          <span className="tabular-nums text-white/40">
            {shown.length}/{candidats.length}
          </span>
          <ChevronDownIcon
            className={`h-4 w-4 shrink-0 text-white/50 transition-transform duration-200 ${choix ? "rotate-180" : ""}`}
          />
        </button>

        {choix ? (
          <div className="as-acc-in mt-2 flex min-h-0 flex-1 flex-col">
            <div className="flex items-center gap-2 px-3 pb-2">
              <div className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-lg bg-black/25 px-2.5 ring-1 ring-white/[0.08] focus-within:ring-action/60">
                <MagnifyingGlassIcon className="h-4 w-4 shrink-0 text-white/40" />
                <input
                  autoFocus
                  value={cherche}
                  onChange={(e) => setCherche(e.target.value)}
                  placeholder={t("profile.studioSearch")}
                  className="min-w-0 flex-1 bg-transparent font-karla text-[13px] text-white outline-none placeholder:text-white/35"
                />
                {cherche ? (
                  <button
                    type="button"
                    onClick={() => setCherche("")}
                    aria-label={t("common.close", { defaultValue: "Close" })}
                    className="text-white/40 hover:text-white"
                  >
                    <XMarkIcon className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
              {/* Tout cocher / tout décocher porte sur ce que la recherche
                  montre : « naruto » puis « Aucun » retire toute la franchise. */}
              <button
                type="button"
                onClick={() => exclure(trouves.map((x) => x.e.mediaId), false)}
                className="shrink-0 rounded-md px-2 py-1 font-karla text-[11.5px] font-bold text-white/60 transition-colors hover:bg-white/[0.06] hover:text-white"
              >
                {t("profile.studioWallAllOn")}
              </button>
              <button
                type="button"
                onClick={() => exclure(trouves.map((x) => x.e.mediaId), true)}
                className="shrink-0 rounded-md px-2 py-1 font-karla text-[11.5px] font-bold text-white/60 transition-colors hover:bg-white/[0.06] hover:text-white"
              >
                {t("profile.studioWallAllOff")}
              </button>
              {/* Trois tailles en un bouton : petite → moyenne → grande →
                  petite. L'icône montre la taille AFFICHÉE. */}
              <button
                type="button"
                onClick={() => {
                  const v = (taille === 3 ? 1 : taille + 1) as TailleLigne;
                  setTaille(v);
                  writeTailleLigne(v);
                }}
                title={t(`profile.studioWallRowSize_${taille}`)}
                aria-label={t(`profile.studioWallRowSize_${taille}`)}
                className="group grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white/[0.04] text-white/60 ring-1 ring-white/[0.08] transition-colors hover:bg-white/[0.08] hover:text-white"
              >
                {/* Ce qui bouge au clic est DEDANS : un bouton qui rétrécit
                    sous le pointeur perd le clic relâché sur son bord. */}
                <span className="grid place-items-center transition-transform duration-150 group-active:scale-90">
                  {(() => {
                    const Icon = LIGNE_ICON[taille];
                    return <Icon className="h-[1.1rem] w-[1.1rem]" strokeWidth={2} />;
                  })()}
                </span>
              </button>
            </div>
            <p className="px-3 pb-1.5 font-karla text-[11px] text-white/40">
              {t("profile.studioWallPickHelp")}
            </p>
            <div ref={choixScroll} className="as-scroller min-h-0 flex-1 overflow-y-auto px-1.5 pb-1.5">
              {trouves.length === 0 ? (
                <p className="px-3 py-6 text-center font-karla text-[13px] text-white/40">
                  {t("profile.studioNoResult")}
                </p>
              ) : (
                /* Hauteur d'une ligne : l'affiche de la taille choisie + `py-1`. */
                <WindowedRows rows={trouves} rowH={LIGNE_H[taille]} root={choixScroll} render={({ e, titre }) => {
                  const on = !exclus.has(e.mediaId);
                  return (
                    <button
                      key={e.mediaId}
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      onClick={() => exclure([e.mediaId], on)}
                      className="flex w-full items-center gap-2.5 rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-white/[0.05]"
                    >
                      <span
                        className={`grid h-4 w-4 shrink-0 place-items-center rounded-[5px] ring-1 transition-colors ${
                          on ? "bg-action ring-action" : "ring-white/25"
                        }`}
                      >
                        {on ? <CheckIcon className="h-3 w-3 text-white" /> : null}
                      </span>
                      <span
                        className={`relative ${LIGNE[taille].cover} shrink-0 overflow-hidden rounded as-clip-bg [--clip-bg:rgba(255,255,255,0.06)] transition-[opacity,width,height] duration-200 ${
                          on ? "" : "opacity-35"
                        }`}
                      >
                        {e.cover ? <Image src={e.cover} alt="" fill sizes={LIGNE[taille].sizes} className="object-cover" /> : null}
                      </span>
                      <span
                        className={`min-w-0 flex-1 truncate font-karla ${LIGNE[taille].text} font-bold transition-colors ${
                          on ? "text-white/85" : "text-white/35 line-through decoration-white/20"
                        }`}
                      >
                        {titre}
                      </span>
                    </button>
                  );
                }} />
              )}
            </div>
          </div>
        ) : (
          /* La mosaïque remplit la carte ; le bas s'estompe au lieu de couper
             une rangée à mi-hauteur. */
          <div
            className="mt-2.5 min-h-0 flex-1 overflow-hidden px-3 pb-3"
            style={{
              maskImage: "linear-gradient(to bottom, #000 70%, transparent)",
              WebkitMaskImage: "linear-gradient(to bottom, #000 70%, transparent)",
            }}
          >
            <div className="grid grid-cols-[repeat(auto-fill,minmax(3.25rem,1fr))] gap-1">
              {shown.slice(0, 80).map((e) => (
                <span key={e.mediaId} className="relative aspect-[2/3] overflow-hidden rounded-md as-clip-bg [--clip-bg:rgba(255,255,255,0.06)]">
                  {e.cover ? <Image src={e.cover} alt="" fill sizes="56px" className="object-cover" /> : null}
                </span>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 2. Ce qui entre sur le mur. Les cartes 2 et 3 se RANGENT pendant
          qu'on choisit les animés : le menu ouvert prend toute la colonne, au
          lieu de deux lignes de liste coincées entre les réglages. */}
      {choix ? null : card(
        <FunnelIcon className="h-4 w-4" />,
        t("profile.studioWallContent"),
        <>
          <div ref={menuRef} className="relative">
            {label(t("profile.studioWallLists"))}
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={menu}
              onClick={() => setMenu((o) => !o)}
              className={`flex h-9 w-full items-center gap-2 rounded-lg bg-white/[0.05] px-3 text-left font-karla text-[12.5px] font-bold text-white/85 ring-1 transition-colors hover:bg-white/[0.08] ${
                menu ? "ring-action/60" : "ring-white/10"
              }`}
            >
              <span className="flex min-w-0 flex-1 items-center">{resume}</span>
              <ChevronDownIcon className={`h-4 w-4 shrink-0 text-white/50 transition-transform duration-200 ${menu ? "rotate-180" : ""}`} />
            </button>
            {touch ? (
              <Sheet open={menu} onClose={() => setMenu(false)} title={t("profile.studioWallLists")} contentClassName="as-dd-touch px-3 pb-4">
                {choixListes}
              </Sheet>
            ) : menu ? (
              <div
                role="menu"
                className="as-acc-in absolute left-0 right-0 top-full z-30 mt-1.5 max-h-[22rem] overflow-y-auto rounded-xl as-menu-bg p-1.5 shadow-[0_18px_44px_rgba(0,0,0,.6)] ring-1 ring-white/10 as-scroller"
              >
                {choixListes}
              </div>
            ) : null}
          </div>
          <div>
            {label(t("profile.studioWallScores"))}
            <ScoreRange
              min={0}
              max={10}
              step={0.5}
              from={wall.scores[0]}
              to={wall.scores[1]}
              onChange={(lo, hi) => set({ scores: [lo, hi] })}
            />
            <div className="mt-3 flex items-center justify-between gap-3">
              <span className="font-karla text-[12.5px] text-white/70">{t("profile.studioWallUnrated")}</span>
              {sw(wall.unrated, () => set({ unrated: !wall.unrated }), t("profile.studioWallUnrated"))}
            </div>
          </div>
        </>,
      )}

      {/* 3. Comment il bouge — l'interrupteur dans l'en-tête de la carte. */}
      {choix ? null : card(
        <ArrowsUpDownIcon className="h-4 w-4" />,
        t("profile.studioWallMotion"),
        /* Atténués à l'arrêt mais TOUJOURS RÉGLABLES (15/10/2026) : on prépare
           le sens et la vitesse avant de rallumer le défilement. Bloqués, ils
           passaient pour cassés. */
        <div className={`flex flex-col gap-4 transition-opacity ${wall.anim ? "" : "opacity-55 hover:opacity-90"}`}>
          <div>
            {label(t("profile.studioWallDirection"))}
            <div role="radiogroup" className="grid grid-cols-3 gap-1 rounded-xl bg-white/[0.04] p-1 ring-1 ring-white/[0.06]">
              {WALL_DIRS.map((d) => {
                const Icon = DIR_ICON[d];
                const on = wall.dir === d;
                return (
                  <button
                    key={d}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => set({ dir: d })}
                    /* L'icône AU-DESSUS du libellé : trois libellés côte à côte
                       ne tiennent pas dans la colonne (« Sens contr… »). */
                    className={`group min-w-0 rounded-lg px-1 py-2 font-karla text-[11.5px] font-bold leading-tight transition-colors ${
                      on ? "bg-white/[0.1] text-white" : "text-white/45 hover:text-white/80"
                    }`}
                  >
                    <span className="flex flex-col items-center gap-1 transition-transform duration-150 group-active:scale-95">
                      <Icon
                        className={`h-4 w-4 shrink-0 ${on && wall.anim ? `as-wall-nudge-${d}` : ""}`}
                        strokeWidth={2.2}
                      />
                      <span className="text-center">{t(`profile.studioWallDir_${d}`)}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            {label(t("profile.studioWallSpeed"))}
            <div className="flex items-center gap-2.5">
              <StudioRange
                value={wall.speed}
                min={WALL_SPEED_MIN}
                max={WALL_SPEED_MAX}
                step={1}
                onChange={(v) => set({ speed: clampWallSpeed(v) })}
                label={t("profile.studioWallSpeed")}
              />
              <span className="w-14 shrink-0 rounded-md bg-white/[0.07] py-0.5 text-center font-karla text-[11px] font-bold tabular-nums text-white/80">
                {wall.speed} px/s
              </span>
            </div>
          </div>
        </div>,
        sw(wall.anim, () => set({ anim: !wall.anim }), t("profile.studioWallAnim")),
      )}
    </div>
  );
}

/**
 * La grille des motifs. Avec `fill`, elle occupe la hauteur que la colonne lui
 * laisse et choisit le NOMBRE DE COLONNES qui donne les plus grandes vignettes
 * 3:2 tenant dans cette surface. Sans `fill` (dock réduit, hauteur libre), la
 * grille classique à vignettes de ~70 px.
 */
function PatternGrid({ count, fill, children }: { count: number; fill: boolean; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [cols, setCols] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!fill || !el) return setCols(null);
    const GAP = 6;
    const PAD = 5; /* la marge intérieure de la boîte, des deux côtés */
    const fit = () => {
      const W = el.clientWidth - 2 * PAD, H = el.clientHeight - 2 * PAD;
      if (!W || !H) return;
      /* Le moins de colonnes possible (vignettes les plus larges) dont la
         hauteur totale tient encore dans H. */
      for (let n = 2; n <= count; n++) {
        const rows = Math.ceil(count / n);
        const tileH = ((W - GAP * (n - 1)) / n) * (2 / 3);
        if (rows * tileH + GAP * (rows - 1) <= H) return setCols(n);
      }
      setCols(count);
    };
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    fit();
    return () => ro.disconnect();
  }, [fill, count]);
  return (
    /* `p-[5px]` : la boîte rogne ce qui dépasse, et l'anneau de la vignette
       choisie (2 px + 2 px de décalage) comme le grossissement au survol
       dépassent de la grille. Sans cette marge ils étaient coupés au bord. */
    <div ref={box} className={fill ? "min-h-[3rem] overflow-hidden p-[5px]" : undefined}>
      {/* Une fois les colonnes choisies, les rangées s'étirent sur toute la
          hauteur : le reste de la colonne ne reste pas vide sous la grille. */}
      <div
        className={`grid gap-1.5 ${
          cols ? "h-full [&>*]:aspect-auto" : "grid-cols-[repeat(auto-fill,minmax(4.25rem,1fr))]"
        }`}
        style={
          cols
            ? { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridAutoRows: "minmax(0, 1fr)" }
            : undefined
        }
      >
        {children}
      </div>
    </div>
  );
}

/** Le curseur `as-range` du studio (rail, remplissage, poignée native). */
function StudioRange({
  value,
  min,
  max,
  step,
  onChange,
  label,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  label: string;
}) {
  return (
    <span className="as-range relative block h-4 w-full min-w-0">
      <span className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-white/[0.14]" />
      <span
        className="absolute left-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-action"
        style={{ width: `${((value - min) / (max - min)) * 100}%` }}
      />
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        /* En ligne : `.as-range input[type=range]` coupe les clics avec une
           spécificité qu'un utilitaire seul ne dépasse pas. */
        style={{ pointerEvents: "auto" }}
        aria-label={label}
      />
    </span>
  );
}

/** `fn` au prochain temps mort (au plus tard après `timeout` ms) ; rend
 *  l'annulation. Safari n'a pas `requestIdleCallback` : repli sur un délai. */
function whenIdle(fn: () => void, timeout: number): () => void {
  if ("requestIdleCallback" in window) {
    const id = window.requestIdleCallback(fn, { timeout });
    return () => window.cancelIdleCallback(id);
  }
  const id = setTimeout(fn, Math.min(timeout, 200));
  return () => clearTimeout(id);
}

/** Le dernier liseré allumé de la barre, d'où part le suivant. Une seule
 *  barre de studio existe à la fois. */
let lastSceneLine: HTMLSpanElement | null = null;

/**
 * Un compartiment de la barre du bas de la scène : un intitulé, puis la
 * commande. Tous à la même hauteur dans une seule barre — c'est ce qui rend la
 * rangée lisible d'un coup d'œil, là où l'ancien dock alignait douze icônes de
 * même poids.
 */
/** Les menus faits de vignettes (le reste est en lignes). */
const SKELETON_GRID = new Set<string | null>(["avatar", "frame", "badges", "layout", "widgets", "wall", "color"]);

/** La forme du menu qui se prépare : des vignettes ou des lignes, qui
 *  luisent. Le reflet ne touche que `transform` (cf. `.as-skel` dans
 *  globals.css) : il défile même pendant que le vrai menu se calcule. */
function MenuSkeleton({ grid }: { grid: boolean }) {
  return grid ? (
    <div className="grid grid-cols-3 gap-2 p-1" aria-hidden>
      {Array.from({ length: 12 }, (_, i) => (
        <div key={i} className="as-skel aspect-square rounded-xl" style={{ animationDelay: `${i * 30}ms` }} />
      ))}
    </div>
  ) : (
    <div className="space-y-1.5 p-1" aria-hidden>
      {Array.from({ length: 7 }, (_, i) => (
        <div key={i} className="flex items-center gap-3 rounded-lg p-1.5" style={{ animationDelay: `${i * 40}ms` }}>
          <div className="as-skel h-11 w-11 shrink-0 rounded-lg" />
          <div className="flex-1 space-y-1.5">
            <div className="as-skel h-3 rounded-full" style={{ width: `${70 - (i % 3) * 15}%` }} />
            <div className="as-skel h-2.5 w-1/3 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

function SceneBox({
  label,
  active,
  grow,
  fit,
  extra,
  onOpen,
  tour,
  children,
}: {
  label: string;
  /** Le repère du tour du studio (components/profile/StudioTour.tsx). */
  tour?: string;
  /** Son menu est celui ouvert à gauche : le compartiment s'allume. */
  active?: boolean;
  /** Ouvre son menu : TOUT le compartiment est cliquable, pas seulement le
      texte. Les commandes à lui (croix, lecture, curseur) gardent leur clic. */
  onOpen?: () => void;
  grow?: boolean;
  /** À la largeur de son contenu (la rangée des huit fonds). */
  fit?: boolean;
  extra?: ReactNode;
  children: ReactNode;
}) {
  /* Le liseré du haut dit « ce menu est ouvert » d'un coup d'œil. Chaque
     compartiment porte le sien (toujours monté, donc toujours à sa largeur
     exacte) ; à l'allumage il part de la place du précédent (FLIP) : les deux
     rectangles sont lus dans le même repère, et l'animation ne touche que
     `transform`, que le compositeur joue même pendant le rendu du menu. */
  const line = useRef<HTMLSpanElement>(null);
  useBeforePaint(() => {
    const el = line.current;
    if (!active || !el) return;
    const prev = lastSceneLine;
    lastSceneLine = el;
    if (prev && prev !== el && prev.isConnected) {
      const a = prev.getBoundingClientRect();
      const b = el.getBoundingClientRect();
      if (b.width > 0) {
        el.animate(
          [{ transform: `translateX(${a.left - b.left}px) scaleX(${a.width / b.width})` }, { transform: "none" }],
          { duration: 320, easing: "cubic-bezier(.3,.7,.2,1)" },
        );
        return;
      }
    }
    el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: "ease-out" });
  }, [active]);
  /* Au doigt la rangee defile : la case ouverte vient a l'ecran. */
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (active && isTouchUI()) box.current?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [active]);
  return (
    <div
      ref={box}
      data-tour={tour}
      onClick={
        onOpen
          ? (e) => {
              if (!(e.target as HTMLElement).closest("button, input, a")) onOpen();
            }
          : undefined
      }
      /* Les intitulés sont TOUS en haut, à la même hauteur (16/10/2026) :
         centrée, chaque case posait le sien selon la taille de son contenu, et
         FOND, MUSIQUE et FLOU ne tombaient pas sur la même ligne. L'en-tête a
         une hauteur fixe (la pastille « 0 px » du flou le grandissait) et le
         contenu se centre dans ce qui reste. */
      className={`as-scene-box relative flex min-w-0 flex-col justify-start gap-1.5 px-4 py-2 transition-colors ${
        fit ? "flex-none" : grow ? "flex-[1.6]" : "flex-1"
      } ${onOpen ? "cursor-pointer" : ""} ${active ? "bg-action/[0.13]" : "hover:bg-white/[0.04]"}`}
    >
      <span
        ref={line}
        aria-hidden
        className={`as-scene-line pointer-events-none absolute inset-x-0 top-0 h-[2px] origin-left bg-action ${active ? "" : "opacity-0"}`}
      />
      <span className="flex h-4 items-center justify-between gap-2">
        <span
          className={`font-karla text-[10.5px] font-bold uppercase tracking-[.12em] ${
            active ? "text-action" : "text-white/40"
          }`}
        >
          {label}
        </span>
        {extra}
      </span>
      <div className={`flex min-w-0 flex-1 items-center ${fit ? "gap-1" : "gap-2.5"}`}>{children}</div>
    </div>
  );
}

/**
 * LE RAIL À DEUX POIGNÉES — celui de la musique, et celui de la bande-annonce.
 *
 * Un seul exemplaire pour les deux : le geste est le même (cliquer-glisser dans
 * le rail déplace la lecture, saisir une poignée déplace une borne), et deux
 * copies auraient divergé au premier réglage — la première version de l'extrait
 * vidéo, écrite à part, avait déjà perdu la capture du pointeur en route.
 *
 * Il ne joue rien lui-même et ne connaît ni `<audio>` ni lecteur YouTube : il
 * reçoit des secondes, il rend des secondes. C'est ce qui lui permet de servir
 * un fichier local comme une iframe qu'on ne pilote que par messages.
 */
function TrimRail({
  len,
  from,
  to,
  at,
  onSeek,
  onTrim,
  onGrab,
  t,
}: {
  /** La durée totale. Rien ne se dessine tant qu'elle est inconnue. */
  len: number;
  from: number;
  to: number;
  /** Où en est la lecture. */
  at: number;
  /** Une fraction du rail, 0 à 1. */
  onSeek: (ratio: number) => void;
  onTrim: (edge: "from" | "to", seconds: number) => void;
  /** Une poignée est saisie (vrai) ou lâchée (faux). */
  onGrab?: (edge: "from" | "to", held: boolean) => void;
  t: (k: string, o?: Record<string, unknown>) => string;
}) {
  /** Vrai tant qu'on tient le rail : le glissement déplace alors l'écoute. */
  const seeking = useRef(false);
  /** La poignée d'extrait en cours de déplacement, s'il y en a une. */
  const [grab, setGrab] = useState<"from" | "to" | null>(null);
  const pct = (s: number) => (len ? Math.min(100, Math.max(0, (s / len) * 100)) : 0);
  const railAt = (e: React.PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
  };

  return (
    /* Le rail s'écoute EN GLISSANT, pas seulement au clic : chercher un refrain,
       c'est balayer le morceau, et un rail qui ne répond qu'au relâchement
       oblige à cliquer dix fois pour trouver le bon endroit. Le pointeur est
       capturé, donc le geste survit à une sortie du rail — sans quoi il
       s'interrompait au premier écart vertical. `data-grab` laisse les poignées
       à leur propre geste.

       Le « on tient » vit dans une RÉFÉRENCE et non dans un état : les
       remplissages du rail se redessinent à chaque image pendant le glissement,
       et le gestionnaire de `pointermove` lisait un état d'avant le rendu — le
       geste mourait dès qu'il partait de la zone jouée, celle qui bouge le
       plus. */
    <div
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).dataset.grab) return;
        /* Sans ça, le navigateur voit un glissé de SÉLECTION (le pied du
           panneau est du texte) et affiche son curseur d'interdiction
           par-dessus le geste. */
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        seeking.current = true;
        onSeek(railAt(e));
      }}
      onPointerMove={(e) => {
        if (seeking.current && e.buttons & 1) onSeek(railAt(e));
      }}
      onPointerUp={() => {
        seeking.current = false;
      }}
      onPointerCancel={() => {
        seeking.current = false;
      }}
      className="relative h-2 flex-1 cursor-pointer touch-none rounded-full bg-white/[0.09]"
    >
      {/* Ce qui NE SERA PAS joué part en hachures : une zone simplement plus
          sombre se confond avec un rail vide, alors qu'une rayure dit « écarté »
          sans légende. Plus de mémoire tampon dessinée (18/10/2026, Luc) : son
          bord coupait le gris de l'extrait en deux teintes. Le fond est uni. */}
      {from > 0 ? (
        <span
          className="absolute inset-y-0 left-0 rounded-l-full bg-white/[0.14]"
          style={{ width: `${pct(from)}%`, backgroundImage: HATCH }}
        />
      ) : null}
      {to < len ? (
        <span
          className="absolute inset-y-0 right-0 rounded-r-full bg-white/[0.14]"
          style={{ left: `${pct(to)}%`, backgroundImage: HATCH }}
        />
      ) : null}
      {/* L'extrait retenu, éclairci entre ses deux bornes. */}
      <span
        className="absolute inset-y-0 rounded-full bg-white/[0.18]"
        style={{ left: `${pct(from)}%`, right: `${100 - pct(to)}%` }}
      />
      <span
        className="absolute inset-y-0 rounded-full bg-action"
        style={{
          left: `${pct(from)}%`,
          right: `${100 - pct(Math.min(Math.max(at, from), to))}%`,
        }}
      />
      {([
        ["from", from] as const,
        ["to", to] as const,
      ]).map(([edge, value]) => (
        <span
          key={edge}
          data-grab="1"
          role="slider"
          tabIndex={0}
          aria-label={t(
            edge === "from" ? "profile.studioMusicFrom" : "profile.studioMusicTo",
          )}
          aria-valuemin={0}
          aria-valuemax={Math.round(len)}
          aria-valuenow={Math.round(value)}
          onPointerDown={(e) => {
            e.stopPropagation();
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            setGrab(edge);
            onGrab?.(edge, true);
          }}
          onPointerMove={(e) => {
            if (grab !== edge || !len) return;
            const r = e.currentTarget.parentElement!.getBoundingClientRect();
            onTrim(edge, ((e.clientX - r.left) / r.width) * len);
          }}
          onPointerUp={() => {
            setGrab(null);
            onGrab?.(edge, false);
          }}
          onPointerCancel={() => {
            setGrab(null);
            onGrab?.(edge, false);
          }}
          onKeyDown={(e) => {
            const step = e.shiftKey ? 5 : 1;
            if (e.key === "ArrowLeft") onTrim(edge, value - step);
            else if (e.key === "ArrowRight") onTrim(edge, value + step);
            else return;
            e.preventDefault();
          }}
          className="absolute top-1/2 h-4 w-[7px] -translate-x-1/2 -translate-y-1/2 cursor-ew-resize touch-none rounded-full bg-[#facc15] shadow-[0_1px_4px_rgba(0,0,0,.6)] outline-none ring-offset-2 ring-offset-[#14161c] focus-visible:ring-2 focus-visible:ring-[#facc15]"
          style={{ left: `${pct(value)}%` }}
        />
      ))}
    </div>
  );
}

/**
 * L'en-tête de la liste des génériques : l'affiche, le titre, le compte.
 * Le menu des saisons qui y était a été retiré le 17/10/2026 (choix de Luc) :
 * chaque saison est déjà sa propre ligne de la liste.
 */
/** L'en-tête de « Mes presets », dessiné comme un animé : ligne à chevron
    repliée, carte à chevron ouvert dépliée. */
function PresetHead({
  open,
  count,
  onToggle,
  editing,
  onEdit,
  t,
}: {
  open: boolean;
  count: number;
  onToggle: () => void;
  editing: boolean;
  onEdit: () => void;
  t: (k: string, o?: Record<string, unknown>) => string;
}) {
  return (
    <div
      className={`group flex w-full items-center gap-1 rounded-xl px-3 py-2.5 transition-colors ${
        open ? "bg-white/[0.04]" : "hover:bg-white/[0.09]"
      }`}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex min-w-0 flex-1 items-center gap-3 text-left"
      >
        <BookmarkIcon className="h-5 w-5 shrink-0 text-white" strokeWidth={2} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-outfit text-[15px] font-bold text-white">
            {t("profile.studioPresets", { defaultValue: "Mes presets" })}
          </span>
          <span className="mt-0.5 block font-karla text-[12px] text-white/40">
            {/* Le texte par défaut : une page ouverte avant l'ajout de la clé
                affichait la clé brute. */}
            {t("profile.studioPresetCount", { count, defaultValue: `${count} preset${count > 1 ? "s" : ""}` })}
          </span>
        </span>
      </button>
      {/* Modifier : renommer et supprimer les presets. Seulement déplié. */}
      {open ? (
        <button
          type="button"
          onClick={onEdit}
          aria-pressed={editing}
          title={t(editing ? "profile.studioPresetEditDone" : "profile.studioPresetEdit", {
            defaultValue: editing ? "Terminer" : "Modifier",
          })}
          className={`grid h-7 shrink-0 place-items-center rounded-full transition-colors ${
            editing
              ? "bg-action px-3 font-karla text-[11px] font-bold text-white hover:bg-action/85"
              : "w-7 text-white/50 hover:bg-white/10 hover:text-white"
          }`}
        >
          {editing ? (
            t("profile.studioPresetEditDone", { defaultValue: "Terminer" })
          ) : (
            /* Le crayon de Material Symbols, fourni par Luc (21/10/2026). */
            <svg viewBox="0 -960 960 960" className="h-4 w-4" fill="currentColor" aria-hidden>
              <path d="M200-200h57l391-391-57-57-391 391v57Zm-40 80q-17 0-28.5-11.5T120-160v-97q0-16 6-30.5t17-25.5l505-504q12-11 26.5-17t30.5-6q16 0 31 6t26 18l55 56q12 11 17.5 26t5.5 30q0 16-5.5 30.5T817-647L313-143q-11 11-25.5 17t-30.5 6h-97Zm600-584-56-56 56 56Zm-141 85-28-29 57 57-29-28Z" />
            </svg>
          )}
        </button>
      ) : null}
      <button
        type="button"
        onClick={onToggle}
        tabIndex={-1}
        aria-hidden
        className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-white/50 transition-colors hover:text-white"
      >
        <ChevronRightIcon className={`h-4 w-4 transition-transform ${open ? "rotate-90" : ""}`} strokeWidth={2.2} />
      </button>
    </div>
  );
}

function AnimeHead({
  anime,
  count,
  countKey = "profile.studioMusicCount",
  onClose,
  anchor,
  t,
}: {
  anime: StudioAnime | null;
  count: number;
  /** Ce que le compte nomme : des génériques, ou des vidéos. */
  countKey?: string;
  /** En accordéon : l'en-tête est la ligne ouverte, et un clic la replie. */
  onClose?: () => void;
  /** Le repère que le studio retrouve pour garder la ligne sous le pointeur. */
  anchor?: string;
  t: (k: string, o?: Record<string, unknown>) => string;
}) {
  if (!anime) return null;
  const ident = (
    <>
      {anime.cover ? (
        <span className="relative h-16 w-11 shrink-0 overflow-hidden rounded-md as-clip-bg [--clip-bg:rgba(0,0,0,0.5)]">
          <Image src={anime.cover} alt="" fill sizes="44px" className="object-cover" />
        </span>
      ) : null}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-outfit text-[15px] font-bold text-white">{anime.title}</span>
        <span className="mt-0.5 block font-karla text-[12px] text-white/40">
          {t(countKey, { count })}
        </span>
      </span>
    </>
  );
  return (
    <div data-anchor={anchor} className="flex items-center gap-3 rounded-xl bg-white/[0.04] px-3 py-2.5">
      {onClose ? (
        <button
          type="button"
          onClick={onClose}
          aria-expanded
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          {ident}
        </button>
      ) : (
        ident
      )}
      {onClose ? (
        <button
          type="button"
          onClick={onClose}
          aria-label={t("profile.studioArtCollapse")}
          className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-white/50 transition-colors hover:bg-white/10 hover:text-white"
        >
          <ChevronRightIcon className="h-4 w-4 rotate-90" strokeWidth={2.2} />
        </button>
      ) : null}
    </div>
  );
}

/**
 * Le repère de fin de grille : invisible, il appelle `onVisible` quand il
 * arrive à moins de 600 px du bas de la colonne qui défile — assez tôt pour
 * que la page suivante soit là avant qu'on l'atteigne. Il se réarme à chaque
 * rendu (la page arrivée le repousse plus bas), donc rien ne part en boucle :
 * un repère resté visible attend que `onVisible` change.
 */
/**
 * LES LONGUES LISTES D'ANIMÉS NE MONTENT QUE CE QUI EST VISIBLE (21/11/2026,
 * Luc : « c'est très laggy »). Recréer ~700 lignes gelait l'affichage 320 ms
 * à chaque changement d'onglet (1,5 s en CPU ×4). Toutes font 72 px (affiche
 * h-14 + py-2) : deux cales gardent la hauteur totale, donc la barre de
 * défilement, la mémoire de position et l'accordéon ne voient aucune différence.
 * `pinKey` garde montée la ligne que `holdAnchor` doit retrouver.
 */
const WINDOW_FROM = 40;
const WINDOW_ROW = 72;
const WINDOW_EXTRA = 10;
function WindowedRows<T>({
  rows,
  rowH,
  keyOf,
  root,
  pinKey,
  render,
}: {
  rows: T[];
  /** La hauteur exacte d'une ligne, en px. */
  rowH: number;
  keyOf?: (row: T) => string;
  root: React.RefObject<HTMLDivElement | null>;
  pinKey?: string;
  render: (row: T, index: number) => React.ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ first: 0, count: 30 });
  const measure = useRef<() => void>(() => {});
  measure.current = () => {
    const sc = root.current;
    const el = box.current;
    if (!sc || !el) return;
    const top = el.getBoundingClientRect().top - sc.getBoundingClientRect().top;
    const first = Math.max(0, Math.floor(-top / rowH) - WINDOW_EXTRA);
    const count = Math.ceil(sc.clientHeight / rowH) + WINDOW_EXTRA * 2;
    setView((v) => (v.first === first && v.count === count ? v : { first, count }));
  };
  // À chaque rendu : ce qui est au-dessus (une galerie qui arrive) a pu bouger.
  useBeforePaint(() => measure.current());
  useEffect(() => {
    const sc = root.current;
    if (!sc) return;
    let raf = 0;
    const onMove = () => {
      raf ||= requestAnimationFrame(() => {
        raf = 0;
        measure.current();
      });
    };
    sc.addEventListener("scroll", onMove, { passive: true });
    const ro = new ResizeObserver(onMove);
    ro.observe(sc);
    return () => {
      cancelAnimationFrame(raf);
      sc.removeEventListener("scroll", onMove);
      ro.disconnect();
    };
  }, [root]);
  let first = Math.min(view.first, Math.max(0, rows.length - view.count));
  if (pinKey && keyOf) {
    const at = rows.findIndex((r) => keyOf(r) === pinKey);
    if (at >= 0 && (at < first || at >= first + view.count)) first = Math.max(0, at - WINDOW_EXTRA);
  }
  const end = Math.min(rows.length, first + view.count);
  return (
    <div ref={box}>
      {first > 0 ? <div aria-hidden style={{ height: first * rowH }} /> : null}
      {rows.slice(first, end).map((row, i) => render(row, first + i))}
      {end < rows.length ? <div aria-hidden style={{ height: (rows.length - end) * rowH }} /> : null}
    </div>
  );
}

/** Une grille montée par lots, le suivant à l'approche du bas. Une nouvelle
 *  liste repart du premier lot. */
function GrowTiles<T>({
  list,
  root,
  render,
}: {
  list: T[];
  root: React.RefObject<HTMLDivElement | null>;
  render: (part: T[]) => React.ReactNode;
}) {
  const [grown, setGrown] = useState({ list, n: 60 });
  const n = grown.list === list ? grown.n : 60;
  const more = useCallback(
    () => startTransition(() => setGrown({ list, n: n + 96 })),
    [list, n],
  );
  return (
    <>
      {render(list.length > n ? list.slice(0, n) : list)}
      {list.length > n ? <Suite key={n} onVisible={more} root={root} /> : null}
    </>
  );
}

function Suite({
  onVisible,
  root,
}: {
  onVisible: () => void;
  root: React.RefObject<HTMLDivElement | null>;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) onVisible();
      },
      { root: root.current, rootMargin: "0px 0px 600px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [onVisible, root]);
  return <div ref={ref} aria-hidden className="h-px w-full" />;
}

/**
 * LE LECTEUR D'UN ÉPISODE EN FOND (20/10/2026). Seuls les lecteurs qui ont
 * l'épisode sont proposés, chacun avec sa langue entre crochets
 * (« Ansembed [VOSTFR] »). La liste s'ouvre VERS LE HAUT, rendue dans <body> :
 * la barre du bas glisse par `transform`, et un ancêtre transformé devient le
 * repère d'une position fixe — la liste partait hors de l'écran (21/10/2026).
 */
function ServerMenu({
  value,
  ids,
  done,
  onPick,
  t,
}: {
  value: string;
  /** Les lecteurs confirmés jusqu'ici. */
  ids: string[];
  /** Toutes les sondes ont répondu. */
  done: boolean;
  onPick: (id: string) => void;
  t: (k: string, o?: Record<string, unknown>) => string;
}) {
  const [box, setBox] = useState<DOMRect | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const touch = useTouchUI();
  useEffect(() => {
    if (!box || touch) return;
    const outside = (e: MouseEvent) => {
      const n = e.target as Node;
      if (!btn.current?.contains(n) && !list.current?.contains(n)) setBox(null);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setBox(null);
    };
    document.addEventListener("mousedown", outside);
    window.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", outside);
      window.removeEventListener("keydown", esc);
    };
  }, [box, touch]);

  const none = done && ids.length === 0;
  const has = ids.length > 0;
  return (
    <>
      <button
        ref={btn}
        type="button"
        disabled={!has}
        aria-haspopup="listbox"
        aria-expanded={!!box}
        title={t("profile.studioServer")}
        onClick={() => setBox((b) => (b ? null : btn.current?.getBoundingClientRect() ?? null))}
        className="flex h-6 shrink-0 items-center gap-1 rounded-full bg-white/[0.07] pl-2.5 pr-1.5 font-karla text-[11px] font-bold text-white/80 ring-1 ring-white/[0.06] transition-colors hover:text-white disabled:opacity-60"
      >
        {!done ? (
          /* Les sondes continuent : d'autres lecteurs peuvent encore s'ajouter. */
          <span className="h-3 w-3 animate-spin rounded-full border-2 border-white/25 border-t-white/80" />
        ) : null}
        {none ? t("profile.studioServerNone") : !has ? t("profile.studioServerSearching") : serverLabel(value)}
        {has ? (
          <ChevronDownIcon className={`h-3.5 w-3.5 transition-transform ${box ? "" : "rotate-180"}`} />
        ) : null}
      </button>
      {touch ? (
        <Sheet
          open={!!box && has}
          onClose={() => setBox(null)}
          title={t("profile.studioServer")}
          contentClassName="as-touch-list px-3 pb-4"
        >
          {ids.map((id) => (
            <button
              key={id}
              type="button"
              role="option"
              aria-selected={id === value}
              className="as-list-opt"
              onClick={() => {
                onPick(id);
                setBox(null);
              }}
            >
              <span className="min-w-0 flex-1 text-left">{serverLabel(id)}</span>
              {id === value ? <CheckIcon className="h-5 w-5 text-action" /> : null}
            </button>
          ))}
        </Sheet>
      ) : box && has
        ? createPortal(
        <ul
          ref={list}
          role="listbox"
          aria-label={t("profile.studioServer")}
          style={{ position: "fixed", left: box.left, bottom: window.innerHeight - box.top + 6 }}
          className="pointer-events-auto z-[10010] min-w-[11rem] rounded-xl as-menu-bg p-1 shadow-xl ring-1 ring-white/10"
        >
          {ids.map((id) => (
            <li key={id}>
              <button
                type="button"
                role="option"
                aria-selected={id === value}
                onClick={() => {
                  onPick(id);
                  setBox(null);
                }}
                className={`flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-left font-karla text-[12px] font-bold transition-colors ${
                  id === value ? "bg-action/20 text-white" : "text-white/65 hover:bg-white/[0.06] hover:text-white"
                }`}
              >
                {serverLabel(id)}
                {id === value ? <CheckIcon className="h-3.5 w-3.5 text-action" /> : null}
              </button>
            </li>
          ))}
        </ul>,
            document.body,
          )
        : null}
    </>
  );
}
