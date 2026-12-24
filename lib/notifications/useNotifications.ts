import { useEffect, useMemo } from "react";
import { LOCAL_LIST_EVENT } from "@/lib/list/localList";
import { EPISODE_ALERTS_EVENT } from "@/lib/prefs/episodeAlerts";
import { genreVoulu, NOTIF_PREFS_EVENT, useNotifPrefs } from "@/lib/prefs/notifPrefs";
import { ajoute, enleve, quandPret, toutes, useActives, type Ligne } from "./boite";
import { computeNotifications, entreesLocales, trouveBanniere } from "./computeNotifications";
import { doublons, perimees } from "./regles";

/**
 * La cloche : ce que contient la boite (boite.ts), nourrie par ce qui se calcule ici. Plusieurs
 * montages (barre du PC, onglet Profil, menu) : une seule collecte.
 */
const ATTENTE_MS = 1500;
let montages = 0;
let minuteur: ReturnType<typeof setTimeout> | null = null;
let enCours = false;

async function collecte() {
  if (enCours) return programme();
  enCours = true;
  try {
    await quandPret();
    const entrees = entreesLocales();
    const notes = await computeNotifications(entrees);
    const connues = new Set(toutes().map((l) => l.n.cle));
    const neuves = notes.filter((n) => !connues.has(n.cle) && n.oeuvre && !n.oeuvre.banniere).slice(0, 6);
    await Promise.all(neuves.map(async (n) => (n.oeuvre!.banniere = await trouveBanniere(n.oeuvre!.id))));
    ajoute(notes);
    const la = toutes().filter((l) => !l.retire).map((l) => l.n);
    enleve([...doublons(la), ...perimees(la, notes, entrees)]);
  } catch {
    /* AniList ou stockage : la cloche garde ce qu'elle a */
  } finally {
    enCours = false;
  }
}
function programme() {
  if (minuteur) clearTimeout(minuteur);
  minuteur = setTimeout(() => void collecte(), ATTENTE_MS);
}

const EVENEMENTS = [LOCAL_LIST_EVENT, EPISODE_ALERTS_EVENT, NOTIF_PREFS_EVENT, "aniscroll:cloudPullDone"];
function demarre() {
  if (montages++ === 0) {
    programme();
    for (const e of EVENEMENTS) window.addEventListener(e, programme);
  }
  return () => {
    if (--montages) return;
    for (const e of EVENEMENTS) window.removeEventListener(e, programme);
  };
}

export function useNotifications(): { lignes: Ligne[]; nonLues: number } {
  const actives = useActives();
  const prefs = useNotifPrefs();
  useEffect(demarre, []);
  return useMemo(() => {
    const trop = doublons(actives.map((l) => l.n));
    const lignes = actives.filter((l) => !trop.has(l.n.cle) && (l.n.test || genreVoulu(l.n.genre, prefs)));
    return { lignes, nonLues: lignes.filter((l) => !l.n.luLe).length };
  }, [actives, prefs]);
}
