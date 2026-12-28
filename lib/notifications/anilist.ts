/** Ce qu'on lit d'un anime chez AniList pour les notifications : memes champs, meme lecture, dans la
    page (computeNotifications.ts) et dans la tache GitHub (envoiSuivis.ts). Module pur. */
import type { Fiche, Suite } from "./regles";

export const CHAMPS = "id status episodes bannerImage startDate{year month day} endDate{year month day} nextAiringEpisode{episode airingAt}";
export const CHAMPS_SUITE = "relations{edges{relationType node{id type format status episodes startDate{year month day} title{english romaji} coverImage{extraLarge} bannerImage}}}";

/** Le prochain episode : son numero, son heure (ms). */
export type Prochain = [number, number];
const date = (d: any): number | null => (d?.year && d?.month && d?.day ? Date.UTC(d.year, d.month - 1, d.day) : null);

export const lisProchain = (m: any): Prochain | null => (m.nextAiringEpisode?.airingAt ? [m.nextAiringEpisode.episode, m.nextAiringEpisode.airingAt * 1000] : null);
export const lisFiche = (m: any): Fiche => ({
  statut: m.status,
  episodes: m.episodes ?? null,
  sortis: m.nextAiringEpisode ? m.nextAiringEpisode.episode - 1 : m.status === "FINISHED" ? m.episodes ?? null : null,
  debut: date(m.startDate),
  fin: date(m.endDate),
});
/** L'heure est passee, AniList n'a pas encore tourne la page : l'episode est sorti. */
export const aJour = (f: Fiche, p: Prochain | null, now: number): Fiche => (p && p[1] <= now ? { ...f, sortis: p[0] } : f);

/** Une vraie saison : ni film recapitulatif, ni OVA. */
export function lisSuite(m: any): Suite | null {
  const n = m.relations?.edges?.find((e: any) => e?.relationType === "SEQUEL" && e.node?.type === "ANIME" && ["TV", "TV_SHORT", "ONA"].includes(e.node.format))?.node;
  return n
    ? {
        oeuvre: { id: n.id, titre: { english: n.title?.english, romaji: n.title?.romaji }, affiche: n.coverImage?.extraLarge ?? null, banniere: n.bannerImage ?? null },
        fiche: { statut: n.status, episodes: n.episodes ?? null, sortis: null, debut: date(n.startDate) },
      }
    : null;
}
