/**
 * Comment un profil est habillé — le fond, la musique, le flou.
 *
 * Jusqu'ici le champ stocké était une URL et un `source` : « la bannière
 * épinglée ». Le studio (components/profile/BannerStudio.tsx) en fait un OBJET,
 * parce qu'un fond n'est plus forcément une image — ce peut être une couleur
 * unie ou une vidéo — et parce que deux réglages s'y ajoutent qui ne sont pas
 * des propriétés de l'image : la musique et le flou derrière les widgets.
 *
 * La migration est silencieuse et ne coûte pas de colonne : `profile_banner`
 * contenait déjà du JSON (`{url, animeId, title, source}`), et
 * `normalizeDressing` relit cette forme-là comme un fond de type « banner ».
 * Rien à réécrire en base ; une valeur ancienne se met à jour à la première
 * sauvegarde depuis le studio.
 *
 * Ce module est importé par l'API ET par le navigateur : il ne doit toucher ni
 * la base, ni `window`.
 */

import type { BannerOption } from "./types";
import { isFrameAsset } from "./frames";
import { isUploadUrl, isVideoUpload } from "../upload/media";
import {
  clampPatternSpeed,
  clampPatternZoom,
  isPatternId,
  PATTERN_SPEED_DEFAULT,
  PATTERN_ZOOM_DEFAULT,
  type PatternId,
} from "./patterns";
import { normalizeWall, type DressingWall } from "./wall";

/** Les fonds proposés par le dock du studio. */
export type DressingKind =
  | "color"
  | "wall"
  | "banner"
  | "anim"
  | "image"
  | "video"
  | "oped"
  | "clip"
  | "upload";

export type DressingMusic = {
  /** Fichier joué. Même hôte que les vidéos d'AnimeThemes. */
  url: string;
  title: string;
  artist: string | null;
  /** "OP1", "ED2"… — ce qui est affiché à côté du titre. */
  slug: string | null;
  /**
   * L'affiche de l'anime dont vient le morceau.
   *
   * Rangée AVEC la musique et non déduite du fond : on peut porter l'opening
   * d'un titre sur la bannière d'un autre, et c'est même l'usage courant. Sans
   * elle, le dock affichait une icône de haut-parleur là où une pochette dit
   * tout de suite de quel anime on parle.
   */
  cover: string | null;
  /**
   * Les bornes de lecture, en secondes — la partie du morceau qui sera jouée.
   *
   * `null` des deux côtés veut dire « tout le fichier », et c'est le cas par
   * défaut. Un générique dure 90 s dont on ne veut souvent que le refrain :
   * plutôt que de laisser le hasard décider par où la boucle repasse, on
   * découpe une fois pour toutes.
   *
   * S'applique à la source jouée : le fichier d'AnimeThemes, OU la vidéo
   * YouTube quand `videoId` est posé (pilotée depuis le 16/10/2026, voir
   * components/profile/YouTubeMusic). Les deux n'ont pas la même durée : le
   * studio remet les bornes à zéro quand on passe de l'une à l'autre.
   */
  from: number | null;
  to: number | null;
  /**
   * Vidéo YouTube du morceau, quand elle est connue.
   *
   * L'audio d'AnimeThemes est le rip du générique : 90 s, mesuré à ffprobe sur
   * plusieurs titres. C'est la version télévisée, pas le morceau. Quand cet
   * identifiant est renseigné, le profil joue la version COMPLÈTE via le
   * lecteur YouTube officiel plutôt que `url` — même mécanique que les
   * bandes-annonces au survol, scène « music » (voir stageStore).
   *
   * Reste `null` tant que la table de résolution n'est pas remplie : le
   * résolveur de tools/ost-resolver produit ces identifiants hors ligne. Le
   * studio laisse aussi le poser à la main (lien collé) ou y mettre la
   * bande-annonce de l'anime : `url` est alors vide, la vidéo est la seule
   * source.
   */
  videoId: string | null;
  /**
   * Fondu d'entrée et de sortie sur l'extrait, en secondes. `0` = coupe franche.
   *
   * Un extrait coupé au milieu d'une mesure claque à chaque tour de boucle ;
   * une seconde et demie de fondu suffit à rendre la reprise inaudible. Le
   * fondu est SYMÉTRIQUE (même durée des deux côtés) : deux réglages pour un
   * geste qu'on veut « adoucir la boucle » auraient coûté un panneau.
   *
   * Comme les bornes, s'applique à la source jouée, fichier ou YouTube.
   */
  fade: number;
};

/** Le fondu le plus long qu'on accepte : au-delà, l'extrait n'est plus que montée et descente. */
export const MAX_FADE = 5;

/** Le fondu au noir d'un fond vidéo, tant que personne ne l'a réglé. Une
    seconde : de quoi effacer le raccord sans que la page clignote. */
export const DEFAULT_VIDEO_FADE = 1;

/** Le son d'une vidéo qu'on vient de rendre audible : la moitié. */
export const DEFAULT_VIDEO_VOLUME = 0.5;

/** Un volume de 0 à 1, au centième ; tout le reste vaut muet. */
export function clampVolume(v: unknown): number {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(1, Math.round(n * 100) / 100);
}

export function clampFade(v: unknown): number {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(MAX_FADE, Math.round(n * 10) / 10);
}

/**
 * Le gain à appliquer à `t` secondes, de 0 à 1 — 1 partout si le fondu est nul.
 *
 * Le fondu se calcule à la volée et se pose sur `volume` plutôt que d'ouvrir un
 * `AudioContext` : une rampe WebAudio demanderait un contexte par lecteur, sa
 * reprise après un geste de l'utilisateur, et un `MediaElementSource` qui
 * confisque l'élément. La boucle qui tient déjà le raccord passe soixante fois
 * par seconde ; y poser un `volume` suffit, l'oreille ne distingue pas.
 *
 * Le fondu est écrasé quand l'extrait est plus court que deux fondus : sinon un
 * extrait de 2 s avec 3 s de fondu ne serait jamais audible.
 *
 * FIN INCONNUE = FONDU D'ENTRÉE QUAND MÊME (24/11/2026, Luc : « le son très
 * fort pendant la première seconde, puis il coupe, puis le fondu »). Sans borne
 * de fin, les appelants passent la durée du fichier — 0 tant qu'il n'a pas ses
 * métadonnées. On rendait alors 1 (plein volume), puis la durée arrivait et le
 * gain tombait à zéro. Une fin inconnue n'empêche pas de monter depuis le début.
 */
export function fadeGain(
  t: number,
  from: number,
  to: number,
  fade: number,
): number {
  if (!(fade > 0)) return 1;
  if (!(to > from)) return Math.max(0, Math.min(1, (t - from) / fade));
  const f = Math.min(fade, (to - from) / 2);
  const inGain = (t - from) / f;
  const outGain = (to - t) / f;
  return Math.max(0, Math.min(1, inGain, outGain));
}

/**
 * L'AGENCEMENT du haut de profil — où se tiennent l'avatar, le nom et les
 * chiffres. Il ne touche ni au fond ni à la musique : c'est la disposition,
 * pas l'habillage. Il voyage quand même avec le reste parce qu'il se choisit
 * au même endroit et se sauvegarde par le même appel.
 *
 *   "band"      l'existant : identité en bas à gauche, quatre cartes dessous ;
 *   "center"    axe centré, le nom devient le titre de la page ;
 *   "medallion" grand avatar rond débordant sur la plaque, chiffres en ligne ;
 *   "column"    identité en colonne collante à gauche, le contenu à droite ;
 *   "showcase"  le fond prend tout l'écran, identité et chiffres posés en bas,
 *               le contenu commence sous la ligne de flottaison (15/10/2026).
 */
export type HeroLayout = "band" | "center" | "medallion" | "column" | "showcase";

export const HERO_LAYOUTS: HeroLayout[] = ["band", "center", "medallion", "column", "showcase"];

export function isHeroLayout(v: unknown): v is HeroLayout {
  return typeof v === "string" && (HERO_LAYOUTS as string[]).includes(v);
}

export type DressingEpisode = { n: number; server: string };

export type Dressing = {
  kind: DressingKind;
  /** Image ou vidéo de fond. `null` pour un fond de couleur. */
  url: string | null;
  /** Couleur du fond quand `kind === "color"`, en #rrggbb. */
  color: string | null;
  /** Motif dessiné dans cette couleur (lib/profile/patterns.ts), ou `null` :
      l'aplat. Ne vit qu'avec un fond de couleur. */
  pattern: PatternId | null;
  /** Zoom du motif, ×1 à ×16 (défaut ×8). */
  patternZoom: number;
  /** Le motif défile en boucle infinie. */
  patternAnim: boolean;
  /** Vitesse de ce défilement, en px par seconde. */
  patternSpeed: number;
  animeId: number | null;
  title: string | null;
  /** Nature de l'illustration — décide fond-de-page ou bandeau (types.plateMode). */
  source: BannerOption["source"] | null;
  /**
   * La bande-annonce YouTube portée en fond, quand le fond est de type
   * « video ». Onze caractères, l'identifiant seul.
   *
   * Elle ne passe pas par `url` : une bande-annonce n'est pas un fichier qu'on
   * peut donner à un `<video>`, c'est un lecteur YouTube, et le seul moyen
   * légitime de la jouer est son embed — celui qui sert la publicité qui paie
   * la licence. La liste blanche d'hôtes de `url` reste donc ce qu'elle est.
   */
  trailerId: string | null;
  /**
   * UN ÉPISODE porté en fond (kind « video », 20/10/2026) : son numéro et le
   * lecteur choisi (id de lib/servers.js), l'anime étant `animeId`. Pas d'URL :
   * le flux d'un épisode expire et ne vaut parfois que pour une IP, chaque
   * visiteur le retrouve donc au chargement (lib/profile/episodeStream.ts).
   */
  episode: DressingEpisode | null;
  /**
   * Les bornes du FOND VIDÉO, en secondes — bande-annonce comme générique.
   * Mêmes règles que celles de la musique (`DressingMusic.from`), et pour la
   * même raison : une bande-annonce commence par un logo de studio, un opening
   * par un carton de titre, et ce n'est pas ce qu'on veut voir tourner.
   *
   * `null` des deux côtés veut dire « toute la vidéo », et c'est le défaut.
   *
   * Le découpage est tenu à la main par-dessus le lecteur (voir
   * PlateBackground) : côté YouTube les paramètres `start`/`end` de l'embed ne
   * survivent pas à la boucle, qui repart du début de la vidéo et non de la
   * borne ; côté fichier, un `<video>` n'a pas de bornes du tout.
   */
  videoFrom: number | null;
  videoTo: number | null;
  /**
   * Fondu AU NOIR à la reprise de la boucle, en secondes. `0` = coupe franche.
   *
   * L'équivalent visuel du fondu de la musique, et le même besoin : un extrait
   * qui repart claque, et l'œil le voit encore mieux que l'oreille ne l'entend.
   * Il vaut une seconde par défaut — non pas zéro : un fond de profil boucle
   * toutes les vingt secondes sous les yeux de qui lit la page, et la coupe
   * franche y est la gêne, pas l'exception.
   */
  videoFade: number;
  /**
   * LE SON DU FOND VIDÉO, de 0 à 1 (21/10/2026, Luc). `0` = muet, le défaut.
   * Quatre profils possibles : vidéo seule muette, vidéo avec son propre son,
   * musique sur une vidéo, musique sans vidéo. LA MUSIQUE GAGNE : dès qu'il y
   * en a une, la vidéo se tait, quel que soit ce réglage.
   */
  videoVolume: number;
  /**
   * L'image de la case du fond vidéo, en bas à droite du profil (21/10/2026) :
   * la vignette de l'épisode, de la bande-annonce ou la pochette du
   * générique, figée par le studio à l'enregistrement — le profil ne la
   * retrouverait pas seul (un épisode n'a pas d'image sans requête).
   */
  videoCover: string | null;
  /** Musique du profil. Prioritaire sur la bande-son d'une vidéo de fond. */
  music: DressingMusic | null;
  /** Flou derrière les widgets, en pixels. */
  blur: number;
  /**
   * Le mur d'animés (kind « wall », lib/profile/wall.ts) : le FILTRE qui choisit
   * les affiches et la façon dont elles défilent. Les affiches, elles, sont
   * relues dans la liste à chaque rendu. `null` sur tout autre fond.
   */
  wall: DressingWall | null;
  /** Agencement du haut de profil. Absent des anciennes valeurs : « band ». */
  layout: HeroLayout;
  /**
   * Le cadre posé autour de l'avatar : un `asset` de décoration Discord
   * (lib/profile/frames.ts), ou `null`. Comme l'agencement, il n'habille pas le
   * fond mais se choisit dans le studio et se sauvegarde par le même appel.
   */
  frame: string | null;
  /**
   * L'image d'avatar choisie au studio (24/10/2026, Luc) — un personnage
   * AniList —, ou `null` pour l'avatar du compte AniList. Comme le cadre, elle
   * n'habille que le profil.
   */
  avatar: string | null;
  /**
   * Le cadrage de l'image d'avatar dans son rond : le point visé (`x`, `y`,
   * en % de l'image, comme `object-position`) et le zoom (100-400 %). `null` :
   * calé en haut, sans zoom (les portraits AniList sont verticaux).
   */
  avatarCrop: AvatarCrop | null;
  /**
   * Le nom de ce qu'on porte (le personnage, ou le nom d'un import), pour la
   * case Avatar du studio (24/10/2026). `null` avec l'avatar du compte.
   */
  avatarName: string | null;
  /**
   * La taille de l'avatar et celle du pseudo, en % de la taille de
   * l'agencement (100 = inchangé). Un facteur et non une taille : chaque
   * agencement garde ses tailles par écran (téléphone, ordinateur), le
   * réglage les multiplie toutes, et le profil reste responsive.
   */
  avatarScale: number;
  nameScale: number;
  /** La taille des badges mis en avant, en % (100 = celle de l'agencement). */
  badgeScale: number;
  /**
   * Les badges mis en avant à côté du pseudo (ids de lib/badges/catalog.ts),
   * trois au plus, dans l'ordre choisi. Validés à la FORME seulement : le
   * catalogue n'est pas importé ici (ce fichier sert aussi l'API), et
   * l'affichage refiltre de toute façon par ce que le profil a obtenu
   * (components/profile/FeaturedBadges.tsx).
   */
  badges: string[];
};

const BADGE_ID_RE = /^[a-z0-9][a-z0-9-]{0,47}$/;
/* Trois, et non cinq (15/10/2026) : à côté du pseudo, cinq jetons faisaient
   une rangée qui rivalisait avec lui. Garder en phase avec FEATURED_MAX. */
const BADGES_MAX = 3;

function cleanBadges(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.filter((x): x is string => typeof x === "string" && BADGE_ID_RE.test(x)))].slice(
    0,
    BADGES_MAX,
  );
}

export const SCALE_MIN = 60;
export const SCALE_MAX = 200;

export function clampScale(v: unknown): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return 100;
  return Math.max(SCALE_MIN, Math.min(SCALE_MAX, Math.round(n)));
}

/**
 * Les fonds que le studio propose (le dock les regroupe : DOCK_GROUPS de
 * BannerStudio).
 *
 * `ready: false` : le bouton reste dans le dock, la palette dit ce qui manque.
 * L'import est ouvert depuis le 24/10/2026 (Luc) : stockage dans le KV du
 * Worker, contrôles de format et de poids (lib/upload/media.ts). Pas de
 * filtre anti-NSFW automatique pour l'instant — décision de Luc.
 *
 * « Bannière animée » et « Clip d'anime » ont été retirés le 13/10/2026 (aucune
 * source en vue) : le type les garde pour ne pas casser `isVideoKind`, mais
 * `normalizeDressing` ne les accepte plus.
 */
export const DRESSING_KINDS: Array<{ id: DressingKind; ready: boolean }> = [
  { id: "color", ready: true },
  { id: "banner", ready: true },
  { id: "image", ready: true },
  /* Le mur d'animés (15/10/2026) : les affiches de la liste, en colonnes. */
  { id: "wall", ready: true },
  /* « Vidéo » est servi par les bandes-annonces AniList depuis le 06/09/2026 :
     elles existent pour presque tous les titres, et arrivent dans la requête
     que le profil fait déjà. */
  { id: "video", ready: true },
  { id: "oped", ready: true },
  { id: "upload", ready: true },
];

/** 64 px depuis le 25/10/2026 (Luc : « augmente le max du flou ») ; 32 avant. */
export const MAX_BLUR = 64;
/** Le flou nul est permis. « 0 est moche » (25/10/2026, Luc) visait la TEINTE :
    sans flou, les cartes repassaient au fond sombre de 0,72. Elles gardent
    désormais la même teinte à tous les niveaux (ProfileHero) ; 0 retire
    seulement le flou, et son calque. */
export const MIN_BLUR = 0;
/** Le flou d'un profil qui ne l'a jamais réglé (24/11/2026, Luc : « par
    défaut le blur est à 0, c'est un bug » — un nouveau compte avait ses
    cartes sans flou sur son fond). 26 = « 13 px » dans le studio (25/11,
    Luc). Un 0 ENREGISTRÉ reste un choix : seule l'absence du champ prend ce
    défaut. */
export const DEFAULT_BLUR = 26;

export function clampBlur(v: unknown): number {
  if (v === undefined || v === null || v === "") return DEFAULT_BLUR;
  const n = Number(v);
  if (!Number.isFinite(n)) return DEFAULT_BLUR;
  return Math.max(MIN_BLUR, Math.min(MAX_BLUR, Math.round(n)));
}

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

export function isHexColor(v: unknown): v is string {
  return typeof v === "string" && HEX_RE.test(v);
}

/**
 * Hôtes qu'une vidéo de fond ou une musique peut viser.
 *
 * Même raison que la liste blanche des images (lib/profile/banner.ts) : la
 * valeur est écrite par le propriétaire puis servie à tous les visiteurs de son
 * profil, donc sans liste ce serait un `<video src>` arbitraire sur une page
 * publique. AnimeThemes donne les openings et les endings
 * (lib/animethemes/themes.ts), AnisongDB les inserts (/api/v2/anisongs).
 */
const ALLOWED_MEDIA_HOSTS = [
  "v.animethemes.moe",
  "a.animethemes.moe",
  /* Les fichiers d'AnisongDB (inserts compris), servis par AMQ : 18/10/2026. */
  "naedist.animemusicquiz.com",
  /* Les fonds animés du studio, notre projet Cloudflare Pages (lib/profile/fonds.ts) :
     23/10/2026. Écrit en dur et non importé de fonds.ts, pour que ce module
     reste sans dépendance (il est lu côté serveur à chaque rendu de profil). */
  "fonds.aniscroll.com",
];

export function isAllowedMediaUrl(url: unknown): url is string {
  if (typeof url !== "string" || url.length > 500) return false;
  /* Une vidéo importée au studio (lib/upload/media.ts) : forme exacte. */
  if (isVideoUpload(url)) return true;
  /* Les fonds animés servis en local par le serveur de dev (lib/profile/fonds.ts) :
     jamais en production, où ils viennent de fonds.aniscroll.com. */
  if (process.env.NODE_ENV === "development" && /^\/fonds\/[\w/.-]+\.webm$/.test(url)) return true;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && ALLOWED_MEDIA_HOSTS.includes(u.hostname);
  } catch {
    return false;
  }
}

/** Un fond de ce type est une vidéo : le plateau la lit au lieu de l'afficher. */
/**
 * L'habillage porte-t-il un fond À LUI ? Une image, une couleur, une
 * bande-annonce — ou un mur, qui n'a ni URL ni couleur : sans lui dans ce test,
 * le studio retombait sur la plaque automatique au lieu du mur choisi.
 */
export function hasOwnPlate(
  d: (Pick<Dressing, "url" | "color" | "trailerId" | "kind"> & { episode?: DressingEpisode | null }) | null | undefined,
): boolean {
  return !!d && !!(d.url || d.color || d.trailerId || d.episode || d.kind === "wall");
}

/** Quelque chose de réglé en dehors du fond : cadre, avatar, badges, musique, agencement… */
export function aDesReglages(d: Dressing): boolean {
  return (
    !!(d.frame || d.avatar || d.avatarCrop || d.music || d.badges.length) ||
    d.layout !== "band" ||
    d.blur !== DEFAULT_BLUR ||
    d.avatarScale !== 100 ||
    d.nameScale !== 100 ||
    d.badgeScale !== 100
  );
}

/** Un habillage sans fond à lui se pose sur la plaque automatique, quand il y en a une. */
export function poseSurAuto<A extends { url: string | null; animeId: number | null; title: string | null }>(
  d: Dressing,
  auto: A | null | undefined,
): Dressing | (Dressing & A) {
  return hasOwnPlate(d) || !auto?.url ? d : { ...d, ...auto };
}

/** Un épisode stocké, relu à la FORME : son lecteur part dans une URL d'API. */
function episodeOf(raw: any): DressingEpisode | null {
  const n = Number(raw?.n);
  const server = typeof raw?.server === "string" ? raw.server : "";
  return Number.isInteger(n) && n > 0 && n < 10000 && /^[a-z0-9-]{1,40}$/.test(server)
    ? { n, server }
    : null;
}

export function isVideoKind(kind: DressingKind | null | undefined): boolean {
  return kind === "oped" || kind === "video" || kind === "clip" || kind === "anim";
}

const KINDS = new Set<string>(DRESSING_KINDS.map((k) => k.id));
const SOURCES = new Set([
  "background",
  "thumb",
  "seasonthumb",
  "banner",
  "seasonbanner",
  "anilist",
  "cover",
]);

function str(v: unknown, max = 200): string | null {
  return typeof v === "string" && v.trim() && v.length <= max ? v.trim() : null;
}

/**
 * Les bornes d'un extrait, relues d'une valeur stockée.
 *
 * Une borne seule ne veut rien dire, et une fin avant son début non plus : dans
 * ces cas on rend le morceau entier plutôt qu'un extrait à moitié valide, qui
 * se traduirait à la lecture par un silence qu'on ne saurait pas expliquer.
 */
/**
 * Un identifiant YouTube, ou `null`.
 *
 * Il part dans l'URL d'une iframe : on le valide sur sa forme exacte — onze
 * caractères de l'alphabet YouTube — plutôt que de le laisser passer en texte
 * libre. Tout le reste devient `null`, jamais une chaîne assainie à moitié.
 */
function youtubeId(raw: unknown): string | null {
  const s = str(raw, 16);
  return s && /^[A-Za-z0-9_-]{11}$/.test(s) ? s : null;
}

/**
 * Une URL d'image ramenee a la plus grande taille que l'hote publie a la meme
 * adresse.
 *
 * Deux hotes servent la MEME image sous une echelle de tailles, et une galerie
 * y affiche forcement la vignette. Posee en fond de profil, cette vignette est
 * ensuite etiree sur toute la largeur de l'ecran. Mesures du 08/09/2026 :
 *
 *   TMDB     `/t/p/w780/…`     780x439   ->  `/t/p/original/…`  1920x1080
 *   AniList  `/cover/medium/…` 230x320   ->  `/cover/large/…`   460x640
 *
 * `extraLarge` n'est PAS une troisieme marche accessible ici : le fichier y
 * porte un autre nom, et la substitution rend 404 sur les cinq affiches
 * testees. `large` est donc le plafond atteignable sans aller redemander la
 * fiche a AniList.
 *
 * La reecriture vaut aussi pour les valeurs DEJA enregistrees, puisqu'elle a
 * lieu a la relecture : une banniere posee avant ce correctif se rattrape sans
 * qu'on ait a la rechoisir.
 *
 * Seul le segment de taille change, jamais l'hote : la liste blanche
 * (lib/profile/banner.ts) garde exactement la meme prise.
 */
export function pleineTaille(url: string | null): string | null {
  if (!url) return url;
  if (url.includes("image.tmdb.org")) {
    return url.replace(/\/t\/p\/w\d+\//, "/t/p/original/");
  }
  if (url.includes("anilist.co")) {
    return url.replace("/cover/medium/", "/cover/large/");
  }
  return url;
}

function trim(rawFrom: unknown, rawTo: unknown): { from: number | null; to: number | null } {
  const from = Number(rawFrom);
  const to = Number(rawTo);
  const ok =
    Number.isFinite(from) && Number.isFinite(to) && from >= 0 && to > from && to < 36000;
  return ok ? { from, to } : { from: null, to: null };
}

/**
 * Relit une valeur stockée — nouvelle forme, ancienne forme, ou n'importe quoi.
 *
 * Retourne `null` quand il n'y a rien d'exploitable, ce qui est exactement le
 * cas « pas d'épinglage, le profil suit son anime préféré ». La validation des
 * URL est faite par l'appelant serveur (les listes blanches) : ici on ne fait
 * que remettre en forme, y compris pour du contenu qui vient déjà de la base.
 */
export function normalizeDressing(raw: unknown): Dressing | null {
  let obj: any = raw;
  if (typeof raw === "string") {
    try {
      obj = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!obj || typeof obj !== "object") return null;

  const kind: DressingKind = KINDS.has(obj.kind)
    ? obj.kind
    : isHexColor(obj.color) && !obj.url
      ? "color"
      : "banner"; /* l'ancienne forme n'avait pas de type : c'était une bannière */

  const url = pleineTaille(str(obj.url, 500));
  const color = isHexColor(obj.color) ? obj.color : null;
  /* Une bande-annonce est un fond à elle seule : ni fichier, ni couleur. Sans
     elle dans ce garde-fou, tout l'habillage — musique et agencement compris —
     serait jeté à la relecture d'un profil qui porte un trailer. */
  const trailerId = youtubeId(obj.trailerId);
  const animeId = Number(obj.animeId);
  const animeOk = Number.isFinite(animeId) && animeId > 0;
  /* Un épisode n'a de sens qu'avec son anime, et seulement en fond vidéo. */
  const episode = kind === "video" && !trailerId && animeOk ? episodeOf(obj.episode) : null;
  /* PAS DE FOND, MAIS DES RÉGLAGES (30/12/2026, Luc) : un compte neuf n'a pas de liste, donc
     pas de plaque automatique. Son cadre, son avatar ou ses badges se gardent quand même. */
  const sansFond = !url && !color && !trailerId && !episode && kind !== "wall";

  const rawMusic = obj.music;
  const musicUrl = rawMusic ? str(rawMusic.url, 500) : null;
  const videoId = youtubeId(rawMusic?.videoId);

  /* Une musique sans fichier est légitime dès qu'elle a sa vidéo : c'est le
     cas de la bande-annonce prise comme musique. */
  const music: DressingMusic | null = musicUrl || videoId
    ? {
        url: musicUrl ?? "",
        title: str(rawMusic.title) || "—",
        artist: str(rawMusic.artist),
        slug: str(rawMusic.slug, 16),
        cover: str(rawMusic.cover, 500),
        ...trim(rawMusic.from, rawMusic.to),
        videoId,
        fade: clampFade(rawMusic.fade),
      }
    : null;

  /* Les bornes ne se gardent qu'avec la vidéo qu'elles découpent : sinon un
     fond changé pour une image laisserait derrière lui un extrait qui
     réapparaîtrait à la prochaine vidéo choisie.
     `trailerFrom`/`trailerTo` sont l'orthographe des tout premiers profils
     découpés (08/09/2026), quand seule la bande-annonce l'était. */
  const hasVideo = isVideoKind(kind) && (!!url || !!trailerId || !!episode);
  const videoTrim = hasVideo
    ? trim(obj.videoFrom ?? obj.trailerFrom, obj.videoTo ?? obj.trailerTo)
    : { from: null, to: null };

  const d: Dressing = {
    kind: sansFond ? "banner" : kind,
    /* Un épisode n'a pas d'URL : un fichier resté d'un choix précédent
       serait joué à sa place. */
    url: kind === "color" || kind === "wall" || episode ? null : url,
    color: kind === "color" ? color : null,
    pattern: kind === "color" && isPatternId(obj.pattern) ? obj.pattern : null,
    patternZoom: clampPatternZoom(obj.patternZoom),
    patternAnim: obj.patternAnim === true,
    patternSpeed: clampPatternSpeed(obj.patternSpeed),
    animeId: animeOk ? animeId : null,
    title: str(obj.title, 300),
    source: SOURCES.has(obj.source) ? obj.source : null,
    trailerId: kind === "video" ? trailerId : null,
    episode,
    videoFrom: videoTrim.from,
    videoTo: videoTrim.to,
    /* Le fondu vaut une seconde tant que personne ne l'a réglé — un `0` écrit,
       lui, est un choix et se respecte. D'où le test sur l'ABSENCE du champ
       plutôt qu'un `||` qui rallumerait le fondu qu'on vient d'éteindre. */
    videoFade: hasVideo
      ? obj.videoFade === undefined || obj.videoFade === null
        ? DEFAULT_VIDEO_FADE
        : clampFade(obj.videoFade)
      : 0,
    videoVolume: hasVideo ? clampVolume(obj.videoVolume) : 0,
    /* Une adresse https seulement, comme la pochette d'une musique. */
    videoCover: hasVideo && /^https:\/\//.test(str(obj.videoCover, 500) ?? "") ? str(obj.videoCover, 500) : null,
    music,
    blur: clampBlur(obj.blur),
    wall: kind === "wall" ? normalizeWall(obj.wall) : null,
    layout: isHeroLayout(obj.layout) ? obj.layout : "band",
    /* Validé à la FORME : seul un asset Discord exact part dans l'URL du CDN. */
    frame: isFrameAsset(obj.frame) ? obj.frame : null,
    /* Une image servie à tous les visiteurs : les hôtes d'images d'AniList
       seulement (personnages, avatars). */
    avatar: isAvatarUrl(obj.avatar) ? obj.avatar : null,
    avatarCrop: cleanAvatarCrop(obj.avatarCrop),
    /* Du texte libre, affiché seulement dans le studio : court, sans
       caractères de contrôle, et rien sans image. */
    avatarName:
      isAvatarUrl(obj.avatar) && typeof obj.avatarName === "string"
        ? obj.avatarName.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 60) || null
        : null,
    avatarScale: clampScale(obj.avatarScale),
    nameScale: clampScale(obj.nameScale),
    badgeScale: clampScale(obj.badgeScale),
    badges: cleanBadges(obj.badges),
  };
  return sansFond && !aDesReglages(d) ? null : d;
}

/** Le fond par défaut d'un brouillon de studio : ce que le profil porte déjà. */
export function emptyDressing(): Dressing {
  return {
    kind: "banner",
    url: null,
    color: null,
    pattern: null,
    patternZoom: PATTERN_ZOOM_DEFAULT,
    patternAnim: false,
    patternSpeed: PATTERN_SPEED_DEFAULT,
    animeId: null,
    title: null,
    source: null,
    trailerId: null,
    episode: null,
    videoFrom: null,
    videoTo: null,
    videoFade: DEFAULT_VIDEO_FADE,
    videoVolume: 0,
    videoCover: null,
    music: null,
    blur: DEFAULT_BLUR,
    wall: null,
    layout: "band",
    frame: null,
    avatar: null,
    avatarCrop: null,
    avatarName: null,
    avatarScale: 100,
    nameScale: 100,
    badgeScale: 100,
    badges: [],
  };
}

export type AvatarCrop = { x: number; y: number; zoom: number };
export const AVATAR_ZOOM_MIN = 100;
export const AVATAR_ZOOM_MAX = 400;
/**
 * Le cadrage vertical par défaut d'un portrait, en % (`object-position`). Les
 * images de personnages d'AniList sont des gros plans verticaux (2:3) : calé
 * en haut, le rond montrait surtout les cheveux ; à 20 % le visage tombe au
 * centre sur la plupart (mesuré sur 20 favoris, 24/10/2026), sans couper le
 * haut des têtes comme à 35 %. Sans effet sur une image carrée.
 */
export const AVATAR_FOCUS_Y = 20;

/** Un cadrage valide, ou `null` (le cadrage par défaut). */
export function cleanAvatarCrop(v: unknown): AvatarCrop | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const n = (x: unknown, lo: number, hi: number, d: number) => {
    const f = Number(x);
    return Number.isFinite(f) ? Math.round(Math.min(hi, Math.max(lo, f)) * 10) / 10 : d;
  };
  const crop = { x: n(o.x, 0, 100, 50), y: n(o.y, 0, 100, AVATAR_FOCUS_Y), zoom: n(o.zoom, AVATAR_ZOOM_MIN, AVATAR_ZOOM_MAX, 100) };
  return crop.x === 50 && crop.y === AVATAR_FOCUS_Y && crop.zoom === 100 ? null : crop;
}

/** Une image d'avatar acceptable : https, sur un hôte d'images d'AniList. */
export function isAvatarUrl(url: unknown): url is string {
  if (typeof url !== "string") return false;
  /* Un import envoyé au Worker (image, GIF ou vidéo, lib/upload/media.ts) :
     l'adresse a la forme exacte des imports, rien d'autre ne passe. */
  if (isUploadUrl(url)) return true;
  /* Un import du studio : une data URL d'image en base64, rien d'autre (pas de
     SVG, qui pourrait porter du script), sous `AVATAR_DATA_MAX`. */
  if (url.startsWith("data:"))
    return url.length <= AVATAR_DATA_MAX && /^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(url);
  return url.length <= 500 && /^https:\/\/(s4\.anilist\.co|img\.anili\.st)\/[\w/.%-]+$/.test(url);
}

/** La taille maximale d'un avatar importé (data URL, ~60 Ko d'image). */
export const AVATAR_DATA_MAX = 80_000;
