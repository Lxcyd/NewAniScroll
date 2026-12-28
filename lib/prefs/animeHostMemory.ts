/**
 * Le lecteur qui a REELLEMENT joue cet anime, retenu tout seul.
 *
 * A ne pas confondre avec `animeServerPref` : celui-la est une DECISION de
 * l'utilisateur (un clic dans le selecteur) et prime sur tout. Celui-ci est une
 * simple observation — « la derniere fois, c'est cet hote qui a rendu une
 * image » — et ne sert qu'a mieux parier au chargement suivant.
 *
 * Pourquoi il manquait. Rien, nulle part, ne reliait « cet anime » a « cet
 * hote » : `serverPerf` mesure les hotes GLOBALEMENT (jamais par serie),
 * `animeServerPref` attend un clic, et l'instantane de disponibilite est lu
 * APRES le premier rendu de la page de lecture. Consequence, sur les nombreuses
 * series ou frembed n'existe pas : a chaque ouverture on repartait du meme
 * classement theorique, on retentait frembed (ou voir-anime), on echouait, on
 * basculait. La panne etait donc rejouee a l'identique a chaque visite, alors
 * que la reponse etait connue depuis la premiere.
 *
 * Volontairement pauvre : un id de lecteur et une date. La disponibilite reelle
 * reste verifiee par les sondes et par la bascule — ceci ne fait que choisir par
 * quoi COMMENCER. Une entree qui se revele fausse est ecrasee des que la
 * bascule trouve mieux, et elle se perime d'elle-meme.
 */

import SERVERS from "@/lib/servers";
import { readStore, writeStore, putRecent } from "./animeKeyedStore";
import { dansSaLangue, getAnimeLang, langueDuLecteur } from "./animeLangPref";
import { estInterdit, ordreChoisi } from "./lecteursPref";

const KEY = "aniscroll:animeHost";
/** Plafond du nombre de series memorisees (les plus anciennes sautent). */
const MAX = 200;
/* Un mois. Les hotes vont et viennent : au-dela, mieux vaut re-observer que
   suivre un souvenir. */
const MAX_AGE_MS = 30 * 24 * 3600_000;

/* Joue faute de mieux : la VF peut arriver entre-temps, on la redemande au bout de trois jours. */
const REPLI_MS = 3 * 24 * 3600_000;

/** `r` : lecteur de repli, la langue preferee n'existait pas pour cet anime ce jour-la. */
type Entry = { s: string; at: number; r?: 1 };
type Store = Record<string, Entry>;

const read = (): Store => readStore<Entry>(KEY);
const write = (store: Store): void => writeStore(KEY, store);

const isKnownServer = (id: string) =>
  (SERVERS as { id: string }[]).some((s) => s.id === id);

/** Le dernier lecteur qui a joue cet anime, ou "" (inconnu, perime, retire). */
export function getAnimeHost(aniId: string | number | null | undefined): string {
  if (typeof window === "undefined" || aniId == null) return "";
  const store = read();
  const e = store[String(aniId)];
  if (!e?.s) return "";
  if (Date.now() - (e.at || 0) > MAX_AGE_MS || !isKnownServer(e.s)) {
    delete store[String(aniId)];
    write(store);
    return "";
  }
  // Un ordre choisi passe avant ce souvenir ; un interdit n'en est pas un.
  if (estInterdit(e.s) || ordreChoisi().length) return "";
  /* Un souvenir ne passe pas devant la langue preferee (26/12/2026, Luc : SNK ouvert en VOSTFR
     alors qu'il a mis la VF en premier). Regle recopiee dans lib/watch/earlySource. */
  const premiere = getAnimeLang(aniId) ? "" : premiereLangue();
  if (premiere && langueDuLecteur(e.s) !== premiere && !(e.r && Date.now() - e.at < REPLI_MS)) return "";
  return dansSaLangue(aniId, e.s);
}

/** La langue classee n°1, ou "" si on n'a jamais repondu. */
function premiereLangue(): string {
  try {
    const o = JSON.parse(localStorage.getItem("lang_pref_order") || "null");
    return Array.isArray(o) ? String(o[0] || "") : "";
  } catch {
    return "";
  }
}

/** Appele quand un lecteur a livre sa premiere image pour cet anime. */
export function rememberAnimeHost(
  aniId: string | number | null | undefined,
  serverId: string,
  /** La langue preferee n'existe pas pour cet anime. */
  repli = false,
): void {
  if (typeof window === "undefined" || aniId == null || !serverId) return;
  if (!isKnownServer(serverId)) return;
  const store = read();
  const key = String(aniId);
  const deja = store[key];
  // Rien de neuf : pas d'ecriture (un repli perime se redate).
  if (deja?.s === serverId && !!deja.r === repli && !(repli && Date.now() - deja.at > REPLI_MS)) return;
  putRecent(store, key, { s: serverId, at: Date.now(), ...(repli ? { r: 1 as const } : {}) }, MAX);
  write(store);
}
