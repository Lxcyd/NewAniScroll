/**
 * LES CLÉS DE CACHE D'UN TITRE, en un seul endroit (08/12/2026).
 *
 * Le site les écrit ; le surveillant (tools/veille/) les efface quand AniList
 * change un titre. Deux copies d'une clé divergeraient au premier changement de
 * version, et l'effacement viserait des clés que plus personne ne lit. Fichier
 * sans dépendance lourde : le surveillant l'importe hors du site.
 */
import { FRANCHISE_TREE_V } from "@/lib/anilist/franchiseTreeVersion";
import { versionFiche, versionImages } from "@/lib/anilist/saisonsFusionnees";

/** La forme d'une fiche préchargée (lib/anime/ficheEntries.ts). */
export const FICHE_V = 2;

/** Redis : la page anime rendue (pages/en/anime/[...id].tsx). Depuis le 08/12
    la clé ne porte plus le slug de l'adresse (`anime:v6:154587,frieren-…`) :
    une par titre. Même version (v6) : les clés sans slug, les plus nombreuses,
    restent lues — pas de cache entier refroidi d'un coup. */
export const PAGE_KEY = (id: number) => `anime:v6:${id}`;

/** Redis : la fiche préchargée, par langue. */
export const FENTRY_KEY = (lang: string, id: number) => `fentry:v${FICHE_V}.${FRANCHISE_TREE_V}:${lang}:${id}${versionFiche(id)}`;

/** Redis : l'arbre de franchise (lib/anilist/franchiseTree.ts). */
export const FTREE_KEY = (id: number) => `ftree:v${FRANCHISE_TREE_V}:${id}`;

/** Turso `season_cache` : saison n de N, liste des saisons, films
    (lib/anilist/seasonChain.ts). */
export const SEASON_CHAIN_KEY = (id: number) => `seasonChain:v12:${id}`;
export const SEASON_LIST_KEY = (id: number) => `seasonList:v23:${id}`;
export const BONUS_FILMS_KEY = (id: number) => `bonusFilms:v10:${id}`;

/** Redis : la liste des épisodes et leurs images (pages/api/v2/episode/[id].tsx). */
export const EPISODE_KEY = (id: number | string) => `episode:v12:${id}${versionImages(id)}`;

/** Les langues d'une fiche préchargée. */
export const FICHE_LANG_LIST = ["en", "fr"] as const;
