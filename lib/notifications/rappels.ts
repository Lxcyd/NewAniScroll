/**
 * « AJOUTER UN RAPPEL », du navigateur au serveur (docs/NOTIFICATIONS.md). Les rappels vivent sur
 * l'appareil (lib/prefs/episodeAlerts, synchronises avec le compte) ; ici ils sont recopies dans
 * la base des notifications, ou une tache GitHub les lit pour alerter site ferme.
 */
import { getEpisodeAlerts, removeEpisodeAlert } from "@/lib/prefs/episodeAlerts";
import { getTitlePref } from "@/lib/prefs/titlePref";
import { compte, poste } from "./boite";
import { idIci } from "./push";
import { grandeAffiche } from "./style";
import type { Notif } from "./types";

const CLE = "aniscroll:ici:rappels";
/** Ce que le serveur a recu de cet appareil : anime -> episode. */
type Envoyes = { uid: string; la: Record<string, number> };
const lis = (uid: string): Envoyes => {
  try {
    const e = JSON.parse(localStorage.getItem(CLE) || "null");
    if (e?.uid === uid) return e;
  } catch {}
  return { uid, la: {} };
};
const ecris = (e: Envoyes) => {
  try {
    localStorage.setItem(CLE, JSON.stringify(e));
  } catch {}
};

/** `heures` : celles qu'AniList vient de donner, pour un rappel pose sans. */
export async function envoieRappels(heures: Record<number, number | null>): Promise<void> {
  const uid = compte();
  if (!uid) return;
  const envoyes = lis(uid);
  const tous = getEpisodeAlerts();
  const pose = Object.values(tous).flatMap((a) => {
    const sortLe = heures[a.mediaId] ?? a.airingAt;
    if (!sortLe || sortLe < Date.now() || envoyes.la[a.mediaId] === a.fromEpisode) return [];
    return [{ id: a.mediaId, ep: a.fromEpisode, sortLe, titre: { english: a.title?.english, romaji: a.title?.romaji }, affiche: grandeAffiche(a.coverImage) }];
  });
  const ote = Object.keys(envoyes.la).filter((id) => !tous[id]).map(Number);
  if (!pose.length && !ote.length) return;
  const r = await poste({ action: "rappels", pose: pose.slice(0, 50), ote: ote.slice(0, 50), pref: getTitlePref() === "en" ? "english" : "romaji" }).catch(() => null);
  if (!r?.ok) return; // reessaye a la prochaine collecte
  for (const p of pose.slice(0, 50)) envoyes.la[p.id] = p.ep;
  for (const id of ote) delete envoyes.la[id];
  ecris(envoyes);
}

/** L'episode est sorti et la cloche l'a dit : le rappel s'eteint. Les AUTRES appareils recoivent
    quand meme leur alerte ; celui-ci non, il vient de la montrer. */
export function eteintRappels(notes: Notif[]): void {
  const dits = notes.filter((n) => n.rappel && n.oeuvre).map((n) => ({ id: n.oeuvre!.id, ep: n.ep! }));
  if (!dits.length) return;
  const uid = compte();
  if (uid) {
    const e = lis(uid);
    for (const d of dits) delete e.la[d.id];
    ecris(e);
    const ici = idIci();
    if (ici) void poste({ action: "rappels", dits, appareil: ici }).catch(() => {});
  }
  for (const d of dits) removeEpisodeAlert(d.id);
}
