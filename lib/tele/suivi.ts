import { animeFinished } from "@/lib/anime/animeFinished";
import { getSyncPrefs } from "@/lib/prefs/syncPrefs";
import { recordWatchToday } from "@/lib/stats/streak";
import { getServer } from "@/lib/servers";
import { markComplete, saveProgress } from "@/lib/watch/progress";
import { chargeInfos, voisin } from "./infos";
import { trouveFlux, type Cible } from "./source";
import type { Media } from "./etat";

/** Ce que la page de lecture fait d'un episode regarde, pour un episode regarde sur la tele :
    position, serie de jours, liste (et AniList) a la fin. */
let dernier = 0;
let vu = "";
let prepare = "";

export function suisEpisode(m: Media, temps: number, duree: number, fin: boolean, outro: number | null = null): void {
  if (!(duree > 0)) return;
  const cle = `${m.aniId}:${m.episode}`;
  if (fin) markComplete(m.aniId, m.episode, duree);
  else {
    if (Date.now() - dernier < 3000) return;
    dernier = Date.now();
    saveProgress(m.aniId, m.episode, temps, duree);
    if (temps >= 120) recordWatchToday();
  }
  const assez = fin || (outro != null ? temps >= outro : temps / duree >= getSyncPrefs().syncThreshold);
  if (!assez || vu === cle) return;
  vu = cle;
  recordWatchToday();
  void (async () => {
    const infos = await chargeInfos(m.aniId, getServer(m.server)?.lang === "vf");
    if (!infos) return;
    const { info } = infos;
    const { onEpisodeFinished } = await import("@/lib/list/syncEngine");
    await onEpisodeFinished({
      aniId: m.aniId,
      episode: m.episode,
      total: info.episodes ?? (info.nextAiringEpisode?.episode ? info.nextAiringEpisode.episode - 1 : null),
      finished: animeFinished(info),
      title: info.title,
      coverImage: info.coverImage?.large || info.coverImage?.extraLarge || null,
    });
  })().catch(() => {});
}

/** Deux minutes avant la fin, le flux du suivant est deja demande : la reponse reste en
    cache, l'enchainement n'attend plus. */
export function prechargeSuivant(m: Media, temps: number, duree: number, cible: Cible): void {
  const cle = `${m.aniId}:${m.episode}`;
  if (!(duree > 300) || duree - temps > 120 || prepare === cle) return;
  prepare = cle;
  void chargeInfos(m.aniId, getServer(m.server)?.lang === "vf").then((infos) => {
    const suivant = voisin(infos, m.episode, 1);
    if (suivant) return trouveFlux(suivant.reel?.id ?? m.aniId, Number(suivant.number), m.voulu ?? m.server, cible);
  }).catch(() => {});
}
