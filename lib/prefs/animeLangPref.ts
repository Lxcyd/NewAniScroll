/**
 * LA LANGUE CHOISIE POUR UN ANIME, depuis sa fiche (25/12/2026) : « vf » ou « vo », par appareil.
 *
 * Elle passe devant l'ordre general des langues (langPref), et un lecteur retenu ou epingle dans
 * l'autre langue ne compte plus : les magasins par anime le filtrent eux-memes (animeServerPref,
 * animeHostMemory). Cliquer un lecteur de l'autre langue pendant l'episode la change
 * (`accordeLangue`). Un episode sans VF s'ouvre dans l'autre langue, le choix reste.
 *
 * Lue aussi par le script du <head> (lib/watch/earlySource) : cle et forme `{aniId:"vf"|"vo"}`.
 */
import SERVERS from "@/lib/servers";
import { putRecent, readStore, writeStore } from "./animeKeyedStore";

export type LangueAnime = "vf" | "vo";
type Id = string | number | null | undefined;

export const ANIME_LANG_KEY = "aniscroll:animeLang";
export const ANIME_LANG_EVENT = "aniscroll:animeLang:change";
const MAX = 300;

export const langueDuLecteur = (server: string): string =>
  (SERVERS as { id: string; lang: string }[]).find((s) => s.id === server)?.lang || "";

export function getAnimeLang(aniId: Id): LangueAnime | "" {
  if (typeof window === "undefined" || aniId == null) return "";
  const l = readStore<string>(ANIME_LANG_KEY)[String(aniId)];
  return l === "vf" || l === "vo" ? l : "";
}

export function setAnimeLang(aniId: Id, langue: LangueAnime): void {
  if (typeof window === "undefined" || aniId == null) return;
  const store = readStore<string>(ANIME_LANG_KEY);
  putRecent(store, String(aniId), langue, MAX);
  writeStore(ANIME_LANG_KEY, store);
  window.dispatchEvent(new Event(ANIME_LANG_EVENT));
}

/** Un lecteur choisi a la main : son choix est le plus recent, la langue le suit. */
export function accordeLangue(aniId: Id, server: string): void {
  const voulue = getAnimeLang(aniId);
  const l = langueDuLecteur(server);
  if (!voulue || voulue === l) return;
  if (l === "vf" || l === "vo") return setAnimeLang(aniId, l);
  const store = readStore<string>(ANIME_LANG_KEY);
  delete store[String(aniId)];
  writeStore(ANIME_LANG_KEY, store);
}

/** Ce lecteur, ou "" s'il n'est pas dans la langue choisie pour cet anime. */
export function dansSaLangue(aniId: Id, server: string): string {
  const voulue = server && getAnimeLang(aniId);
  return voulue && langueDuLecteur(server) !== voulue ? "" : server;
}

/** Prepare pour un autre episode, ce lecteur n'est pas dans la langue choisie alors que celui-ci
    l'a (`presents` : null tant qu'on ne sait pas). */
export function contreSaLangue(aniId: Id, server: string, presents: string[] | null): boolean {
  if (dansSaLangue(aniId, server) === server) return false;
  const voulue = getAnimeLang(aniId);
  return !presents || presents.some((s) => langueDuLecteur(s) === voulue);
}
