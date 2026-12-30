import { useEffect, useMemo } from "react";
import { LOCAL_LIST_EVENT } from "@/lib/list/localList";
import { EPISODE_ALERTS_EVENT } from "@/lib/prefs/episodeAlerts";
import { genreVoulu, NOTIF_PREFS_EVENT, useNotifPrefs, type NotifPrefs } from "@/lib/prefs/notifPrefs";
import { ajoute, enleve, quandPret, rafraichis, toutes, useActives, type Ligne } from "./boite";
import { computeNotifications, entreesLocales, heuresRappels, prochaineSortie, trouveBanniere } from "./computeNotifications";
import { envoieRappels, eteintRappels } from "./rappels";
import { PUSH_EVENT } from "./push";
import { envoieSuivi } from "./suivi";
import { doublons, perimees, sansRedite } from "./regles";
import type { Notif } from "./types";

/**
 * La cloche : ce que contient la boite (boite.ts), nourrie par ce qui se calcule ici. Plusieurs
 * montages (barre du PC, onglet Profil, menu) : une seule collecte.
 */
const ATTENTE_MS = 1500;
let montages = 0;
let minuteur: ReturnType<typeof setTimeout> | null = null;
let enCours = false;
let manque = false;
/** AniList met quelques secondes a tourner la page. */
const APRES_MS = 20_000;
/** Revenu sur l'onglet : la cloche se relit, une fois par minute au plus. */
const RETOUR_MS = 60_000;
/** Au-dela, la synchro du compte la relit deja au retour (lib/list/cloudSync, REFRESH_MS). */
const SYNCHRO_MS = 5 * 60_000;

/** Un essai et un rappel demande se montrent toujours. */
const voulue = (n: Notif, p: NotifPrefs) => !!n.test || !!n.rappel || genreVoulu(n.genre, p);

let reveil: ReturnType<typeof setTimeout> | null = null;
/** Un episode sort pendant que le site est ouvert : on regarde juste apres. */
function reveille() {
  if (reveil) clearTimeout(reveil);
  const dans = prochaineSortie - Date.now();
  if (dans < 86_400_000) reveil = setTimeout(() => void collecte(), Math.max(0, dans) + APRES_MS);
}

async function collecte() {
  if (enCours) return programme();
  /* Onglet cache : ce qu'on trouverait, personne ne le verrait, et la tache des rappels croirait
     la chose dite (elle n'alerte pas ce que la cloche a deja). Au retour. */
  if (document.hidden) return void (manque = true);
  enCours = true;
  try {
    await quandPret();
    const entrees = entreesLocales();
    const connues = new Set(toutes().map((l) => l.n.cle));
    const notes = sansRedite(await computeNotifications(entrees), connues);
    const neuves = notes.filter((n) => !connues.has(n.cle) && n.oeuvre && !n.oeuvre.banniere).slice(0, 6);
    await Promise.all(neuves.map(async (n) => (n.oeuvre!.banniere = await trouveBanniere(n.oeuvre!.id))));
    ajoute(notes);
    eteintRappels(notes);
    void envoieRappels(heuresRappels);
    void envoieSuivi(entrees).catch(() => {});
    const la = toutes().filter((l) => !l.retire).map((l) => l.n);
    enleve([...doublons(la), ...perimees(la, notes, entrees)]);
  } catch {
    /* AniList ou stockage : la cloche garde ce qu'elle a */
  } finally {
    enCours = false;
    reveille();
  }
}
function programme() {
  if (minuteur) clearTimeout(minuteur);
  minuteur = setTimeout(() => void collecte(), ATTENTE_MS);
}

const EVENEMENTS = [LOCAL_LIST_EVENT, EPISODE_ALERTS_EVENT, NOTIF_PREFS_EVENT, PUSH_EVENT, "aniscroll:cloudPullDone"];
const revient = () => {
  if (!document.hidden) rafraichis(RETOUR_MS, SYNCHRO_MS);
  if (document.hidden || !(manque || prochaineSortie + APRES_MS < Date.now())) return;
  manque = false;
  programme();
};
function demarre() {
  if (montages++ === 0) {
    document.addEventListener("visibilitychange", revient);
    programme();
    for (const e of EVENEMENTS) window.addEventListener(e, programme);
  }
  return () => {
    if (--montages) return;
    document.removeEventListener("visibilitychange", revient);
    for (const e of EVENEMENTS) window.removeEventListener(e, programme);
  };
}

export function useNotifications(): { lignes: Ligne[]; nonLues: number } {
  const actives = useActives();
  const prefs = useNotifPrefs();
  useEffect(demarre, []);
  return useMemo(() => {
    const trop = doublons(actives.map((l) => l.n));
    const lignes = actives.filter((l) => !trop.has(l.n.cle) && voulue(l.n, prefs));
    return { lignes, nonLues: lignes.filter((l) => !l.n.luLe).length };
  }, [actives, prefs]);
}
