import Image from "next/image";
/* Sans URL en bas de l'écran au survol (QuietLink). */
import Link from "./QuietLink";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { extractSeasonFromTitle } from "@/components/anime/v2/helpers";
import { getPrefetchedSeasons, setPrefetchedSeasons } from "@/lib/watch/seasonsPrefetch";
import { readHistory, watchHref, type HistoryRow } from "@/lib/profile/history";
import {
  decorateRows,
  HISTORY_ROWS,
  watchStreak,
  type ActivityRow,
  type FeedEvent,
  type ProgressMap,
} from "@/lib/profile/activity";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";
import type { ProfileTitle } from "@/lib/profile/types";
import { readProgressMap, PROGRESS_EVENT } from "@/lib/watch/progress";
import { Bar, EmptyBlock, useAgo, useRowsEntrance } from "./common";
import { DEFAULT_SERVER_ID } from "@/lib/servers";
import { fetchEpisodes } from "@/lib/profile/episodeStream";

/**
 * Les deux widgets d'activité de lecture.
 *
 * DEUX SOURCES, ET LA BONNE SE CHOISIT PAR `rows`.
 *
 * Sans `rows`, ils lisent le localStorage de CET appareil, au montage et jamais
 * au rendu serveur : localStorage n'existe pas là-bas, et un premier rendu qui
 * invente des lignes puis les remplace est exactement le clignotement qu'on
 * évite ailleurs. D'où `loaded`, et un bloc vide — pas un état vide — tant
 * qu'on ne sait pas. C'est le cas du propriétaire chez lui, où la lecture en
 * cours doit se mettre à jour vivante (PROGRESS_EVENT), et celui du profil
 * local d'un invité, qui n'a pas de compte.
 *
 * Avec `rows`, ils affichent ce que le rendu serveur a reconstruit depuis la
 * sauvegarde de compte du PROPRIÉTAIRE (lib/profile/activity.ts). C'est ce qui
 * permet enfin de les montrer à un visiteur : jusqu'ici ils lui auraient servi
 * sa propre lecture sous le nom d'un autre.
 */

/**
 * La table de CET appareil, complétée par `extra` (la progression du compte et
 * du fil AniList, servie au propriétaire) : pour un même épisode, la date la
 * plus récente l'emporte — la même règle que la fusion côté serveur
 * (lib/auth/userData.ts).
 */
function mergeProgress(local: ProgressMap, extra?: ProgressMap | null): ProgressMap {
  if (!extra) return local;
  const out: ProgressMap = { ...extra };
  for (const [k, v] of Object.entries(local)) {
    if (!out[k] || Number(v?.updatedAt) >= Number(out[k]?.updatedAt)) out[k] = v;
  }
  return out;
}

/**
 * L'historique de CET appareil, complété par celui du compte (`extra`, servi au
 * propriétaire) : une ligne par anime, la plus récente gagne. Sans lui, ce
 * qu'un autre appareil avait regardé n'apparaissait chez soi qu'après un pull
 * qui ramène la copie du compte — jamais, tant que ce navigateur était le
 * dernier à avoir écrit (25/11/2026 : Firefly Wedding chez les visiteurs, pas
 * chez Luc).
 */
function mergeHistory(local: HistoryRow[], extra: HistoryRow[] | null | undefined, limit: number): HistoryRow[] {
  if (!extra?.length) return local;
  const byId = new Map<number, HistoryRow>();
  for (const r of [...extra, ...local]) {
    const had = byId.get(r.aniId);
    if (!had || r.at >= had.at) byId.set(r.aniId, r);
  }
  return [...byId.values()].sort((a, b) => b.at - a.at).slice(0, limit);
}

function useHistory(
  limit: number,
  extra?: ProgressMap | null,
  extraRows?: HistoryRow[] | null,
  feed?: FeedEvent[] | null,
): {
  rows: ActivityRow[];
  streak: number;
  loaded: boolean;
} {
  const [state, setState] = useState<{
    rows: ActivityRow[];
    streak: number;
    loaded: boolean;
  }>({
    rows: [],
    streak: 0,
    loaded: false,
  });
  useEffect(() => {
    const read = () => {
      /* LA RECETTE DU VISITEUR (lib/profile/activity.ts, activityFromCloud) :
         ce qui a été vu SUR LE SITE — cet appareil, plus le compte (les autres
         appareils). Plus de fil AniList dans les cartes (25/11/2026, Luc). */
      const map = mergeProgress(readProgressMap(), extra);
      setState({
        rows: decorateRows(mergeHistory(readHistory(limit), extraRows, limit), map),
        /* Chez soi, la série est comptée ICI et pas au rendu serveur : le
           « jour » d'une série est un jour de CALENDRIER, donc il dépend du
           fuseau, et celui du navigateur est le bon. Mêmes sources que chez
           le visiteur (table du compte + fil), sinon deux flammes différentes. */
        streak: watchStreak(map, Date.now(), feed),
        loaded: true,
      });
    };
    read();
    window.addEventListener(PROGRESS_EVENT, read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener(PROGRESS_EVENT, read);
      window.removeEventListener("storage", read);
    };
  }, [limit, extra, extraRows, feed]);
  return state;
}

/** Les lignes servies s'il y en a, sinon celles de l'appareil. */
function useRows(
  served: ActivityRow[] | undefined,
  limit: number,
  servedStreak = 0,
  extra?: ProgressMap | null,
  extraRows?: HistoryRow[] | null,
  feed?: FeedEvent[] | null,
) {
  const local = useHistory(limit, extra, extraRows, feed);
  return served ? { rows: served, streak: servedStreak, loaded: true } : local;
}

/**
 * Le numéro de saison d'une entrée, comme la fiche l'affiche.
 *
 * D'ABORD LE TITRE, ENSUITE LE RÉSEAU. `extractSeasonFromTitle` est pure et
 * gratuite ; elle suffit pour « Vinland Saga Season 2 ». Elle ne peut rien pour
 * « Kimetsu no Yaiba: Yuukaku-hen », dont le nom ne porte aucun numéro — et
 * c'est justement le cas courant, puisque beaucoup de franchises nomment leurs
 * saisons par leur arc.
 *
 * Le numéro vient alors de /api/v2/seasons/[id], la MÊME source que le sélecteur
 * de saison du lecteur et que le « · S3 » de la fiche — donc le même numéro,
 * ce qui est tout l'intérêt : deux comptages différents du même anime sur deux
 * écrans du site seraient pires que pas de numéro du tout. La réponse est en
 * cache d'edge pour une journée et ne coûte pas de commande Upstash.
 *
 * Comme la fiche (cf. Hero.tsx), le numéro ne s'affiche que si la franchise a
 * PLUSIEURS saisons : « Saison 1 » sur une œuvre unique n'apprend rien.
 */
function useSeasonNumber(aniId: number | null, title: string | null): number | null {
  const fromTitle = title ? extractSeasonFromTitle({ romaji: title }) : null;
  const [fetched, setFetched] = useState<number | null>(null);

  useEffect(() => {
    setFetched(null);
    if (!aniId || fromTitle != null) return;
    let cancelled = false;
    const deja = getPrefetchedSeasons(aniId);
    (deja ? Promise.resolve(deja) : fetch(`/api/v2/seasons/${aniId}`).then((r) => (r.ok ? r.json() : null)))
      .then((list) => {
        if (!deja) setPrefetchedSeasons(list);
        if (cancelled || !Array.isArray(list) || list.length < 2) return;
        const mine = list.find((s) => Number(s?.id) === aniId);
        if (mine?.number > 0) setFetched(Number(mine.number));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [aniId, fromTitle]);

  return fromTitle ?? fetched;
}

/** La vignette de l'épisode `n`, prise dans la liste d'épisodes de la fiche. */
function useEpisodeImage(aniId: number, n: number, enabled: boolean): string | null {
  const [img, setImg] = useState<string | null>(null);
  useEffect(() => {
    setImg(null);
    if (!enabled) return;
    let off = false;
    /* Import statique : PlateBackground charge deja ce module sur le profil, et
       l'import() dynamique d'un module aussi importe statiquement casse
       Turbopack (« module factory is not available »). */
    fetchEpisodes(aniId)
      .then((eps) => {
        if (!off) setImg(eps.find((e) => e.n === n)?.img ?? null);
      })
      .catch(() => {});
    return () => {
      off = true;
    };
  }, [aniId, n, enabled]);
  return img;
}

export type ActivityProps = {
  /** L'activité du propriétaire, venue du rendu serveur. Absent : cet appareil. */
  rows?: ActivityRow[];
  /** Les textes qui tutoient le lecteur ne valent pas sur le profil d'un autre. */
  other?: boolean;
  /**
   * LES VARIANTES DE TITRE, par `mediaId`, pour suivre la préférence du site.
   *
   * L'historique du lecteur n'enregistre qu'UNE chaîne (`aniTitle`) : celle qui
   * s'affichait au moment de la lecture. Elle ne peut donc pas suivre le réglage
   * « romaji / anglais » — l'anime restait écrit dans la langue d'alors, seul
   * endroit du site à ne pas obéir au réglage.
   *
   * Les variantes existent pourtant déjà à côté, dans la liste du profil. On les
   * passe en table plutôt que d'aller les redemander au réseau : c'est gratuit,
   * et ça ne dépend pas d'AniList au moment du rendu.
   *
   * Absent, ou anime hors liste (un titre regardé sans être ajouté) : on retombe
   * sur la chaîne de l'historique, qui vaut toujours mieux qu'un numéro.
   */
  titles?: Map<number, ProfileTitle | null>;
  /**
   * La série du PROPRIÉTAIRE, comptée au rendu serveur, et qui n'a de sens
   * qu'avec `rows` — chez soi elle est recomptée dans le navigateur, où le
   * fuseau est le bon.
   */
  streak?: number;
};

/**
 * LES VARIANTES D'UN ANIME QUI N'EST PAS DANS LA LISTE.
 *
 * La table venue du profil couvre presque tout : on regarde généralement ce
 * qu'on a ajouté. Presque. Un titre essayé sans être ajouté n'y figure pas, et
 * il restait alors écrit dans la langue de l'historique — d'où deux titres en
 * deux langues sur la même carte, ce qui se lit comme un bug et en est un.
 *
 * `/api/v2/media/[id]` porte les quatre variantes. Il est SANS SESSION donc
 * partagé par le cache d'edge, et il est servi par le cache à trois étages
 * (mémoire → AniList → Turso) : il répond même quand AniList est coupé.
 *
 * DEUX BORNES, parce que la réponse est grosse (~30 ko) pour un titre :
 *   — on n'appelle QUE pour les lignes que la liste ne résout pas ;
 *   — le résultat est gardé pour la session, donc une même ligne ne le
 *     redemande pas à chaque rendu, ni deux widgets pour le même anime.
 *
 * Si un jour l'appel se voit, la vraie économie est ailleurs : le lecteur a
 * l'objet `title` complet sous la main quand il écrit l'historique, et n'en
 * garde qu'une chaîne. L'y écrire rendrait ce détour inutile — pour les
 * lectures à venir seulement, d'où ce repli qui, lui, vaut aussi pour le passé.
 */
const remoteTitles = new Map<number, ProfileTitle | null>();

function useRemoteTitle(aniId: number, needed: boolean): ProfileTitle | null {
  const [found, setFound] = useState<ProfileTitle | null>(
    () => remoteTitles.get(aniId) ?? null,
  );

  useEffect(() => {
    if (!needed || !aniId || remoteTitles.has(aniId)) return;
    let cancelled = false;
    fetch(`/api/v2/media/${aniId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((media) => {
        const title = (media?.title ?? null) as ProfileTitle | null;
        // Mémorisé même quand c'est `null` : un anime sans titre connu ne doit
        // pas être redemandé à chaque montage de la ligne.
        remoteTitles.set(aniId, title);
        if (!cancelled && title) setFound(title);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [aniId, needed]);

  return found;
}

/** Le titre d'une ligne, dans la langue réglée quand on la connaît. */
function useRowTitle(titles: ActivityProps["titles"]) {
  const pref = useTitlePref();
  return (row: { aniId: number; animeTitle: string | null }, remote?: ProfileTitle | null) => {
    const known = titles?.get(row.aniId) ?? remote;
    if (known) return pickTitle(known, pref);
    return row.animeTitle || `#${row.aniId}`;
  };
}

/* ── Reprendre la lecture ────────────────────────────────────────────── */

export function ResumeBlock({
  rows: served,
  other,
  titles,
  /* Réglable depuis la roue dentée du bloc, en mode réorganisation (cf.
     lib/profile/blocks.ts). Allumée par défaut. */
  ambient = true,
  totals,
  stacked = false,
  extra = null,
  extraRows = null,
  feed = null,
}: ActivityProps & {
  /** Chez soi : progression et historique du compte (cf. mergeProgress / mergeHistory). */
  extra?: ProgressMap | null;
  extraRows?: HistoryRow[] | null;
  feed?: FeedEvent[] | null;
  ambient?: boolean;
  /** Bloc en 2×2 : l'image en haut, le texte dessous. Sinon, côte à côte. */
  stacked?: boolean;
  /** Dernier épisode SORTI par `mediaId` (total, ou prochain à diffuser − 1), tiré de la liste — `null` si inconnu. */
  totals?: Map<number, number | null>;
} = {}) {
  const { t } = useTranslation();
  const rowTitle = useRowTitle(titles);
  const { rows, loaded } = useRows(served, HISTORY_ROWS, 0, extra, extraRows, feed);

  /* L'ANIME LE PLUS RÉCENT, et la bonne suite pour lui.
     — épisode commencé, pas fini : on le reprend ;
     — épisode TERMINÉ : on propose le suivant. L'ancienne règle ne gardait que
       les épisodes en cours, et sautait donc l'anime qu'on venait de regarder
       dès qu'on avait vu son épisode jusqu'au bout (13/09/2026) ;
     — dernier épisode de la série (total connu par la liste) : rien à suivre,
       on passe à l'anime d'avant.
     Total inconnu (série en cours, anime hors liste) : on propose le suivant. */
  const row = useMemo(() => {
    for (const r of rows) {
      // Les cartes des jours d'avant ne sont pas la dernière lecture de l'anime.
      if (r.older) continue;
      /* MOINS D'UNE MINUTE NE COMPTE PAS ICI NON PLUS (08/11/2026, Luc :
         « Reprendre la lecture ne doit pas afficher un anime regardé moins
         d'une minute »). Un épisode à peine ouvert est sauté : s'il a une
         ligne d'avant (`before`), elle suit dans la liste et c'est elle qu'on
         reprend. */
      if (r.glance) continue;
      if (!r.done) {
        if (r.pct > 0) return { ...r, href: watchHref(r) };
        continue;
      }
      const total = totals?.get(r.aniId) ?? null;
      /* `lastSeen` : l'épisode suivant est déjà celui de l'historique, ouvert
         sans être lancé — c'est lui qu'on propose. */
      const seen = r.lastSeen ?? r.episode;
      if (total != null && seen >= total) continue;
      const n = seen + 1;
      return {
        ...r,
        episode: n,
        pct: 0,
        /* Même forme que le bouton de lecture de la fiche : la page de lecture
           résout l'épisode par `num`, l'identifiant d'hôte n'est connu que pour
           l'épisode déjà ouvert. */
        href:
          `/en/anime/watch/${r.aniId}/${r.provider || "watch"}` +
          `?id=${DEFAULT_SERVER_ID}-${r.aniId}-${n}&num=${n}` +
          (r.dub ? "&dub=true" : ""),
      };
    }
    return null;
  }, [rows, totals]);
  /* Avant les sorties anticipées : un hook ne se saute pas. */
  const season = useSeasonNumber(row?.aniId ?? null, row?.animeTitle ?? null);
  /* Même repli que la liste voisine : un anime absent de la liste n'a pas de
     variantes, et resterait écrit dans la langue de l'historique. */
  const remoteTitle = useRemoteTitle(
    row?.aniId ?? 0,
    !!row && !titles?.get(row.aniId),
  );

  if (!loaded) return <div className="h-full" />;
  if (!row)
    return (
      <EmptyBlock
        note={t(other ? "profile.blocks.resume.emptyOther" : "profile.blocks.resume.empty")}
      />
    );

  const art = row.image || row.cover;
  const href = row.href;

  /* LE BLOC TIENT DE 1×2 À 2×4 (hauteur × largeur, cf. lib/profile/blocks.ts),
     donc rien ici n'est en pixels fixes.
     — Côte à côte (toutes les tailles sauf 2×2) : la vignette tire sa largeur
       de la hauteur offerte (16/9), plafonnée pour ne pas manger la colonne de
       texte ; le titre va jusqu'à TROIS lignes — dans la plus petite taille
       c'est le cas courant, et un titre tronqué n'est pas reconnaissable.
     — Empilé (2×2, 23/10/2026, Luc) : l'image en pleine largeur prend toute la
       hauteur que le texte laisse (`flex-1 min-h-0`), le texte dessous.
     L'ENTRÉE (`as-resume-in`, globals.css) : l'image se pose en dézoomant, le
     texte monte ensuite, ligne par ligne. La `key` la rejoue quand l'épisode
     proposé change ET quand le bloc change de disposition — c'est la transition
     d'une forme à l'autre au redimensionnement. */
  return (
    <div
      key={`${row.aniId}-${row.episode}-${stacked ? "s" : "r"}`}
      className={`as-resume-in flex h-full min-w-0 ${
        stacked ? "as-resume-stacked flex-col gap-3" : "items-center gap-4"
      }`}
    >
      <div
        className={`as-resume-art relative ${
          /* 60 % et non plus 48 % : en 4×2 le plafond rognait la vignette en
             presque-carré (420×290) alors que la place permettait un vrai
             16/9 (~515×290). Les tailles d'une rangée n'atteignent jamais ce
             plafond. */
          stacked ? "min-h-0 w-full flex-1" : "aspect-video h-full w-auto max-w-[60%] shrink-0"
        }`}
      >
        {/* LA LUMIÈRE D'AMBIANCE.
            Même principe que le lecteur et que la carte de survol (cf.
            TrailerAmbient) : des copies concentriques de la vignette, chacune
            plus large et beaucoup plus pâle, floutées EN UN SEUL passage sur la
            pile — un flou par calque coûterait quatre fois plus au compositeur
            pour la même image (le flou et la multiplication d'opacité sont tous
            deux linéaires).

            LE PAS EST GROS, ET C'EST LE POINT. Une première version montait de
            6 % par calque : à cette échelle, TOUT le halo tombait derrière la
            vignette, qui est opaque, et il n'en dépassait que la frange du flou
            — « à peine visible, on dirait qu'elle n'est pas là ». Ce qui éclaire
            n'est pas le flou, c'est la surface de lumière qui SORT de la
            vignette : à 18 % de pas, le calque le plus large déborde de ~55 px
            de chaque côté, largement de quoi remplir le padding de la carte et
            border la colonne de texte.

            La carte, elle, coupe à son bord (`overflow-hidden`) — c'est ce qui
            empêche la lueur d'aller trop loin et de baigner les widgets
            voisins. */}
        {art && ambient ? (
          <div
            className="pointer-events-none absolute inset-0"
            aria-hidden
            /* Tamisée : le halo doit se deviner derrière la vignette, pas
               éclairer la carte. C'est l'OPACITÉ qui a baissé (0.9 → 0.55) et
               pas la portée — l'étalement à 18 % de pas est ce qui la rend
               visible, le baisser la ferait à nouveau disparaître sous la
               vignette. */
            style={{ filter: "blur(34px) saturate(1.6)" }}
          >
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="absolute inset-0"
                style={{ transform: `scale(${1 + i * 0.18})`, opacity: 0.55 * Math.pow(0.6, i) }}
              >
                {/* Même src et même `sizes` que la vignette : c'est la même URL
                    optimisée, donc le cache du navigateur, pas un téléchargement
                    de plus par calque. */}
                <Image src={art} alt="" fill sizes={stacked ? "640px" : "320px"} className="object-cover" />
              </div>
            ))}
          </div>
        ) : null}

        <Link
          href={href}
          className="group absolute inset-0 overflow-hidden rounded-2xl as-clip-bg [--clip-bg:var(--surface-card,#1a1a24)]"
        >
          {/* Pleine largeur du bloc désormais : 640 px, pas 320, ou l'image
              arrive floue sur un bloc de 4 de large. Au survol, elle avance
              doucement (`as-resume-img`). */}
          {art ? (
            <Image src={art} alt="" fill sizes={stacked ? "640px" : "320px"} className="as-resume-img object-cover" />
          ) : null}
          <span className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/45 to-transparent" />
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="as-widget-play flex h-11 w-11 items-center justify-center rounded-full bg-action shadow-glow transition-transform duration-200 group-hover:scale-110">
              {/* LE TRIANGLE DU LECTEUR, au trait près : celui du bouton de
                  démarrage d'UniversalPlayer et de la vignette de l'épisode en
                  cours. Coins arrondis, et surtout centré par son CENTRE DE
                  GRAVITÉ — un triangle dont la boîte est centrée paraît poussé à
                  gauche, son aire étant massée du côté de l'arête arrière. D'où
                  le `translate(1.8 0)`, qui vient du même dessin et n'est pas à
                  recalculer ici (cf. UniversalPlayer.tsx). */}
              <svg viewBox="0 0 20 20" fill="#fff" className="h-5 w-5">
                <g transform="translate(1.8 0)">
                  <path d="M6.3 2.841A1.5 1.5 0 004 4.11V15.89a1.5 1.5 0 002.3 1.269l9.344-5.89a1.5 1.5 0 000-2.538L6.3 2.84z" />
                </g>
              </svg>
            </span>
          </span>
          {/* Collée au bord de la carte, dont les coins arrondissent le rail ;
              seul le bout de la partie remplie est arrondi. */}
          <span className="absolute inset-x-0 bottom-0 h-1 bg-white/15">
            <span className="block h-full rounded-r-full bg-action" style={{ width: `${row.pct}%` }} />
          </span>
        </Link>
      </div>

      {/* `relative z-10` : le halo est en position absolue, et un élément
          positionné se peint PAR-DESSUS le contenu non positionné qui le suit.
          Sans ça la lueur voilait le titre et les boutons. */}
      <div
        /* Côte à côte, la colonne est son propre conteneur (`as-resume-text`) :
           le texte se mesure sur la place qu'il a vraiment, pas sur la carte. */
        className={`relative z-10 flex min-w-0 flex-col ${stacked ? "shrink-0" : "as-resume-text flex-1 justify-center self-stretch"}`}
      >
        <Link href={href} className="as-resume-line min-w-0" style={{ animationDelay: "120ms" }}>
          <h3
            className={`as-widget-lead font-outfit text-lg font-bold leading-snug text-white transition-colors hover:text-action ${
              stacked ? "line-clamp-2" : "line-clamp-3"
            }`}
          >
            {rowTitle(row, remoteTitle)}
          </h3>
        </Link>
        <p
          className={`as-resume-line as-resume-sub as-widget-sub line-clamp-1 font-karla text-[13px] text-white/50 ${
            stacked ? "mt-1" : "mt-1.5"
          }`}
          style={{ animationDelay: "190ms" }}
        >
          {season != null
            ? t("profile.blocks.resume.seasonEp", { season, episode: row.episode })
            : t("profile.blocks.resume.ep", { episode: row.episode })}
        </p>

        {/* LA PAIRE DE BOUTONS DU HERO D'ACCUEIL, en plus petit : même pilule
            pleine à gauche, même pilule translucide bordée à droite, même
            glyphe « info » plein. Le `outline-none focus-visible:outline-none`
            en vient aussi, et il n'est pas décoratif : sans lui, le contour de
            focus bleu du navigateur cerne la pilule dès qu'on l'active à la
            souris.
            Le libellé, lui, ne vient PAS de `anime.moreInfoCta` : le hero écrit
            ses deux boutons en capitales, et cette paire-ci se lit à côté de
            « Reprendre ».
            `h-9` sur les deux : sans hauteur commune, l'icône de gauche fait
            grandir la seule pilule qui en porte une, et les deux boutons ne
            s'alignent plus. */}
        {/* UNE seule ligne, jamais deux : en `flex-wrap`, une colonne de texte
            étroite renvoyait « Plus d'infos » sous « Reprendre », et la carte
            (hauteur fixe, `overflow-hidden`) le coupait à moitié (15/10/2026).
            Trop étroite, les deux pilules rapetissent, libellés gardés —
            `.as-resume-actions`, une requête sur la largeur de cette ligne. */}
        <div
          className={`as-resume-line as-resume-actions flex flex-nowrap items-center gap-1.5 ${
            stacked ? "mt-2.5" : "mt-3"
          }`}
          style={{ animationDelay: "260ms" }}
        >
          <Link
            href={href}
            className="as-widget-btn inline-flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-action px-4 font-outfit text-xs font-bold leading-none tracking-wide text-white shadow-glow outline-none transition-transform hover:scale-105 focus:outline-none focus-visible:outline-none"
          >
            {t(other ? "profile.blocks.resume.ctaOther" : "profile.blocks.resume.cta")}
          </Link>
          {/* La fiche, à côté de « reprendre » : le bloc envoie sinon toujours au
              même endroit, et « c'est quoi déjà ? » n'a pas de réponse sans
              quitter le profil. */}
          <Link
            /* La FICHE, pas `animeHref` : avec la préférence « clic = lecture »
               ce dernier renverrait vers un épisode, c'est-à-dire là où mène
               déjà tout le reste du bloc. */
            href={`/en/anime/${row.aniId}`}
            className="as-widget-btn inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-4 font-outfit text-xs font-bold leading-none tracking-wide text-white outline-none backdrop-blur-sm transition-colors hover:bg-white/20 focus:outline-none focus-visible:outline-none"
          >
            <svg viewBox="0 0 24 24" fill="currentColor" className="h-3.5 w-3.5 shrink-0">
              <path d="M11 17h2v-6h-2v6zm1-15C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zM11 9h2V7h-2v2z" />
            </svg>
            <span className="whitespace-nowrap">{t("profile.blocks.resume.info")}</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

/* ── Vu récemment ────────────────────────────────────────────────────── */

/**
 * LA FLAMME, dans le coin de l'en-tête du bloc.
 *
 * Elle est posée en NÉGATIF au-dessus du contenu parce que l'en-tête appartient
 * à la GRILLE et non au bloc : celui-ci ne reçoit que sa boîte de contenu, et
 * remonter de 38 px l'amène à hauteur du titre, à droite. C'est le placement des
 * flèches de la vitrine, au pixel près (cf. ListBlocks.tsx) — deux commandes de
 * bloc dans le même coin doivent tomber sur la même ligne.
 *
 * ELLE DISPARAÎT EN RÉORGANISATION : ce coin appartient alors à la roue dentée
 * et au moins, et la place lui est réservée par `endRoom` (WidgetGrid.tsx).
 */
function StreakBadge({
  days,
  t,
  editing = false,
}: {
  days: number;
  t: (k: string, o?: any) => string;
  editing?: boolean;
}) {
  return (
    <div
      /* LE BORD EST GRIS, PLUS ROUGE : le rouge d'accent est la couleur de ce
         qu'on ACTIONNE ici — les pilules « Reprendre », le bouton de lecture.
         La série se lit, elle ne s'actionne pas.

         ET IL EST OPAQUE, ce qui est le vrai correctif. Le plateau et le bord
         étaient des blancs translucides (`bg-white/[0.06]`, `ring-white/15`) :
         la carte du widget laisse passer la bannière, une image de ville en
         bleu nuit, et un blanc à 15 % posé là-dessus n'est pas gris — il prend
         la couleur du dessous. D'où le liseré bleu. Un plateau et un bord
         DONNÉS, pris à la palette des cartes, ne dépendent plus de ce qui passe
         derrière et restent gris sur toutes les bannières.

         La taille et la hauteur viennent de `as-recent-streak` (globals.css) :
         comme les vignettes, la pilule grandit avec le bloc.

         PUIS UN NOIR TRANSLUCIDE (24/10/2026, Luc : « ressort un peu trop »).
         L'aplat opaque tranchait sur des cartes devenues transparentes avec le
         flou. Un NOIR translucide fonce ce qui passe dessous sans en prendre
         la teinte — c'est le blanc translucide qui virait au bleu. */
      /* EN ÉDITION, SOUS LA ROUE ET LE MOINS (25/10/2026, Luc) : même place
         qu'en lecture, descendue de 6 px pour ne pas toucher l'icône de la
         roue, qui est dans le coin de la carte (WidgetGrid.tsx). */
      style={editing ? { transform: "translateY(calc(-50% + 6px))" } : undefined}
      className={`as-recent-streak absolute right-0 z-10 flex items-center gap-1.5 rounded-full bg-black/25 px-2.5 py-1.5 ring-1 ring-black/20`}
      title={t("profile.blocks.recents.streakTitle", { count: days })}
    >
      {/* L'EMOJI PLUTÔT QU'UN CHEMIN SVG. Il est en couleurs, celles du système,
          donc il ne suit pas `text-action` — c'est justement ce qu'on veut ici :
          la flamme se voit tout de suite sur un coin d'en-tête sombre.
          `aria-hidden` parce qu'il n'apporte rien à qui ne le voit pas : le
          nombre est juste à côté, et le `title` du badge porte la phrase
          entière. Sans lui, un lecteur d'écran annoncerait « feu 3 ». */}
      <span aria-hidden className="as-streak-flame leading-none">
        🔥
      </span>
      <span className="font-outfit font-bold leading-none text-white">{days}</span>
    </div>
  );
}

/** Le nombre de lignes de « Vu récemment ». */
const RECENTS_MAX = 10;

export function RecentsBlock({
  rows: served,
  other,
  titles,
  streak: servedStreak = 0,
  /* Réglable depuis la roue dentée du bloc (cf. lib/profile/blocks.ts). */
  streakOn = true,
  /* En réorganisation, le coin de l'en-tête appartient à la roue et au moins. */
  editing = false,
  /* La couverture de l'anime au lieu de l'image de l'épisode. */
  coverArt = false,
  /* Chez soi : la progression du compte et du fil AniList (cf. mergeProgress). */
  extra = null,
  extraRows = null,
  feed = null,
}: ActivityProps & {
  streakOn?: boolean;
  editing?: boolean;
  coverArt?: boolean;
  extra?: ProgressMap | null;
  extraRows?: HistoryRow[] | null;
  feed?: FeedEvent[] | null;
} = {}) {
  const { t } = useTranslation();
  const ago = useAgo();
  const rowTitle = useRowTitle(titles);
  const { rows: all, streak, loaded } = useRows(served, HISTORY_ROWS, servedStreak, extra, extraRows, feed);
  /* Un épisode ouvert quelques secondes (missclic) n'a pas de carte. */
  const rows = useMemo(() => all.filter((r) => !r.glance), [all]);
  /* L'ENTRÉE (08/11/2026, Luc : « il manque l'anim du contenu ») : les lignes
     tombent en cascade, les barres poussent depuis zéro (useRowsEntrance). */
  const listRef = useRef<HTMLDivElement>(null);
  const entered = useRowsEntrance(
    listRef,
    loaded && rows.length
      ? rows.slice(0, RECENTS_MAX).map((r) => `${r.aniId}:${r.episode}`).join(",")
      : null,
  );

  if (!loaded) return <div className="h-full" />;
  if (!rows.length)
    return (
      <EmptyBlock
        note={t(other ? "profile.blocks.recents.emptyOther" : "profile.blocks.recents.empty")}
      />
    );

  /* LA FLAMME S'ALLUME DÈS LE PREMIER JOUR. Elle n'apparaissait qu'à partir de
     deux, au motif qu'un seul jour n'est pas encore une série — mais une série
     qui reste invisible jusqu'à ce qu'elle soit acquise ne donne aucune raison
     de l'entretenir, et surtout on ne peut pas vérifier qu'elle marche. Elle
     s'éteint donc au seul cas où elle serait fausse : zéro. */
  return (
    /* DEUX BOÎTES, et c'est le défilement qui l'impose : la flamme est posée
       au-dessus du contenu (`-top-[38px]`), donc la mettre dans la boîte qui
       défile la ferait couper par son `overflow`. L'enveloppe ne défile pas et
       ne sert qu'à lui donner son coin. */
    <div className="relative h-full">
      {/* En édition aussi (25/10/2026, Luc), sous la roue et le moins. */}
      {streakOn && streak > 0 ? <StreakBadge days={streak} t={t} editing={editing} /> : null}
      {/* `minmax(0,1fr)` : une colonne `auto` prend la largeur naturelle du plus
          long titre et poussait les lignes hors de la carte, coupées à droite.
          `as-scroller` rend la barre de défilement que le site masque partout. */}
      <div
        ref={listRef}
        className="as-scroller grid h-full grid-cols-[minmax(0,1fr)] content-start gap-2 overflow-y-auto overflow-x-hidden pr-1"
      >
        {/* Dix lignes au plus (24/10/2026, Luc), qu'elles viennent de
            l'historique local ou du serveur. Coupé ICI et non dans `useRows` :
            la flamme se calcule sur l'historique entier. */}
        {rows.slice(0, RECENTS_MAX).map((r) => (
          <RecentRow
            key={`${r.aniId}:${r.episode}`}
            row={r}
            ago={ago}
            t={t}
            known={titles?.get(r.aniId) ?? null}
            rowTitle={rowTitle}
            coverArt={coverArt}
            entered={entered}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * UNE LIGNE DE L'HISTORIQUE, et pourquoi c'est un composant à part.
 *
 * Le numéro de saison peut demander un appel réseau (`useSeasonNumber`), donc un
 * hook — et un hook ne s'appelle pas dans un `map`. Chaque ligne est donc son
 * propre composant, ce qui lui donne au passage son propre cycle de vie : une
 * saison qui arrive ne rerend que sa ligne.
 *
 * CE QUE LA LIGNE DIT, dans cet ordre :
 *   1. l'anime ;
 *   2. « Saison 2 · Épisodes 1–6 » — la saison quand la franchise en a
 *      plusieurs, et la SÉRIE consécutive qu'on vient d'enchaîner plutôt que le
 *      seul dernier épisode (cf. `runFrom`) ;
 *   3. le titre du DERNIER épisode vu, celui sur lequel la série s'arrête ;
 *   4. quand, et où on en est — « il y a 2 jours · 8 min restantes ».
 *
 * La barre reprend l'avancement du dernier épisode : c'est celui qu'on
 * reprendrait en cliquant, donc celui dont l'avancement veut dire quelque chose.
 */
function RecentRow({
  row: r,
  ago,
  t,
  known,
  rowTitle,
  coverArt = false,
  entered = true,
}: {
  coverArt?: boolean;
  /** Faux tant que l'entrée du bloc n'est pas partie : ligne cachée, barre à zéro. */
  entered?: boolean;
  row: ActivityRow;
  ago: (at: number) => string;
  t: (key: string, opts?: Record<string, unknown>) => string;
  /** Les variantes que la liste du profil connaît déjà, `null` sinon. */
  known: ProfileTitle | null;
  rowTitle: (
    row: { aniId: number; animeTitle: string | null },
    remote?: ProfileTitle | null,
  ) => string;
}) {
  /* Le réseau n'est sollicité que pour ce que la liste ne résout pas. */
  const remote = useRemoteTitle(r.aniId, !known);
  const title = rowTitle(r, remote);
  /* La saison se cherche sur le titre DE L'HISTORIQUE et pas sur celui qu'on
     affiche : `extractSeasonFromTitle` lit « Season 2 » ou « 2nd Season », des
     tournures qui vivent dans le romaji d'AniList. Un titre anglais traduit peut
     ne plus les porter, et on perdrait la saison en changeant de langue. */
  const season = useSeasonNumber(r.aniId, r.animeTitle);
  /* L'IMAGE DU PREMIER ÉPISODE DE LA CARTE (08/11/2026, Luc). L'historique ne
     garde que la vignette du dernier épisode OUVERT : « 9–11 » montrait celle
     du 10, et les cartes plus anciennes la couverture. Les vignettes viennent de
     la liste d'épisodes de la fiche (/api/v2/episode, en cache 30 j). */
  const ownImage = r.image && r.episode === r.runFrom ? r.image : null;
  const firstImage = useEpisodeImage(r.aniId, r.runFrom, !coverArt && !ownImage);
  const epImage = ownImage ?? firstImage ?? r.image;
  const art = coverArt ? r.cover || epImage : epImage || r.cover;
  /* L'autre image n'est montée qu'au premier basculement de l'option : la
     charger d'office doublerait les images de chaque ligne pour rien. */
  const [toggled, setToggled] = useState(false);
  const firstCover = useRef(coverArt);
  useEffect(() => {
    if (coverArt !== firstCover.current) setToggled(true);
  }, [coverArt]);
  const showImage = !!epImage && (toggled || art === epImage);
  const showCover = !!r.cover && r.cover !== epImage && (toggled || art === r.cover);
  /* Le dernier épisode VU, pas celui ouvert sans être lancé (cf. `lastSeen`). */
  const end = r.lastSeen ?? r.episode;
  const range = r.runFrom < end;
  const where = season != null
    ? range
      ? t("profile.blocks.recents.seasonEpRange", {
          season,
          from: r.runFrom,
          to: end,
        })
      : t("profile.blocks.recents.seasonEp", { season, episode: end })
    : range
      ? t("profile.blocks.recents.epRange", { from: r.runFrom, to: end })
      : t("profile.blocks.recents.ep", { episode: end });

  /* « Terminé » l'emporte sur les minutes restantes : à la fin d'un épisode il
     en reste zéro, et « 0 min restantes » est une façon inutilement laborieuse
     de dire qu'on l'a fini. */
  const state = r.done
    ? t("profile.blocks.recents.done")
    : r.minutesLeft != null && r.minutesLeft > 0
      ? t("profile.blocks.recents.left", { minutes: r.minutesLeft })
      : null;

  return (
    <Link
      href={watchHref(r)}
      data-row
      style={entered ? undefined : { opacity: 0 }}
      /* `as-recent-row` porte la hauteur de vignette du palier courant, et le
         `gap` qui va avec (cf. globals.css) : tout le reste de la ligne en
         descend. */
      className="as-recent-row group flex min-w-0 items-center rounded-2xl bg-white/[0.03] p-2 ring-1 ring-white/[0.06] transition-colors hover:bg-action/10 hover:ring-action/30"
    >
      <div
        className={`as-recent-thumb relative shrink-0 overflow-hidden rounded-xl as-clip-bg [--clip-bg:var(--surface-card,#1a1a24)]${
          coverArt && r.cover ? " as-recent-cover" : ""
        }`}
      >
        {/* La vignette monte à 178 px de large dans le plus grand palier : un
            `sizes` resté à 160 px y aurait fait servir une image trop petite,
            étirée. */}
        {/* LES DEUX IMAGES SONT POSÉES, l'une sur l'autre, et l'option ne fait
            que croiser leur opacité pendant que la vignette change de format
            (`.as-recent-thumb`, globals.css) : un simple changement de `src`
            sauterait d'une image à l'autre. */}
        {showImage ? (
          <Image
            src={epImage!}
            alt=""
            fill
            sizes="220px"
            className={`object-cover transition-opacity duration-300 ${
              art === epImage ? "opacity-100" : "opacity-0"
            }`}
          />
        ) : null}
        {showCover ? (
          <Image
            src={r.cover!}
            alt=""
            fill
            sizes="220px"
            className={`object-cover transition-opacity duration-300 ${
              art === r.cover ? "opacity-100" : "opacity-0"
            }`}
          />
        ) : null}
        {/* LE MÊME BOUTON QUE « Reprendre la lecture », en plus petit : la ligne
            mène elle aussi à la lecture, et sans pastille la vignette se lisait
            comme une illustration.

            Le dessin est celui d'à côté au trait près (même viewBox, même
            `translate(1.8 0)` qui recentre le triangle sur son centre de
            gravité). Ce qui change est la TAILLE.

            ET ELLE EST UNE FRACTION DE LA VIGNETTE, pas un nombre de pixels.
            Une pastille fixe est forcément fausse quelque part : à 36 px elle
            mangeait plus de la moitié d'une vignette haute de 66. À 32 % de
            cette hauteur elle reste juste à tous les paliers, y compris ceux où
            la vignette grandit avec le bloc (`--as-recent-h`, globals.css) —
            c'est tout l'intérêt d'un pourcentage : un seul nombre à régler par
            palier, et les proportions ne peuvent pas se désaccorder.

            Pas de `as-widget-play`, qui saute d'un coup de 2.75rem à 4.5rem :
            ce n'est pas la même progression que celle de la vignette ici. */}
        <span className="absolute inset-0 flex items-center justify-center">
          <span className="flex aspect-square h-[32%] items-center justify-center rounded-full bg-action shadow-glow transition-transform duration-200 group-hover:scale-110">
            <svg viewBox="0 0 20 20" fill="#fff" className="h-1/2 w-1/2">
              <g transform="translate(1.8 0)">
                <path d="M6.3 2.841A1.5 1.5 0 004 4.11V15.89a1.5 1.5 0 002.3 1.269l9.344-5.89a1.5 1.5 0 000-2.538L6.3 2.84z" />
              </g>
            </svg>
          </span>
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="as-recent-title truncate font-semibold text-white">{title}</p>
        <p className="as-recent-sub mt-0.5 truncate font-karla text-white/70">{where}</p>
        {/* PAS DE TITRE D'ÉPISODE. Il a été essayé et retiré : il n'est pas
            traduit — il arrive de la source de lecture, en anglais, quel que
            soit le réglage de langue — et sur une ligne qui nomme déjà l'anime,
            la saison et les épisodes, il ajoutait une quatrième ligne pour un
            renseignement qu'on ne cherche pas dans un historique. */}
        <p className="as-recent-meta mt-0.5 font-karla text-white/35">
          {r.at ? ago(r.at) : "—"}
          {state ? ` · ${state}` : ""}
        </p>
        <span className="mt-1.5 block">
          <Bar pct={entered ? (r.done ? 100 : r.pct) : 0} />
        </span>
      </div>
    </Link>
  );
}
