/**
 * LE RESUME DE LA LISTE, depose par la page (docs/NOTIFICATIONS.md) : ce qu'il faut a la tache GitHub
 * pour alerter site ferme. Seulement quand il a change ; le serveur n'en garde rien si aucun appareil
 * du compte ne recoit d'alerte.
 */
import { getNotifPrefs } from "@/lib/prefs/notifPrefs";
import { getTitlePref } from "@/lib/prefs/titlePref";
import { compte, depuisQuand, envoieTout, poste } from "./boite";
import { etatPush } from "./push";
import type { Entree } from "./regles";

const CLE = "aniscroll:ici:suivi";
const RANG: Record<string, number> = { CURRENT: 0, PLANNING: 1, COMPLETED: 2, PAUSED: 3, DROPPED: 4 };
/** Refuse faute d'appareil : on redemande apres 6 h, ou des que celui-ci recoit. */
const REFUS_MS = 6 * 3_600_000;

const empreinte = (s: string) => {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = (h * 33) ^ s.charCodeAt(i);
  return `${s.length}:${h >>> 0}`;
};

export async function envoieSuivi(entrees: Entree[]): Promise<void> {
  const uid = compte();
  if (!uid || !depuisQuand()) return;
  const liste = Object.fromEntries(
    [...entrees].sort((a, b) => a.oeuvre.id - b.oeuvre.id).map((e) => [e.oeuvre.id, [RANG[e.statut ?? ""] ?? -1, Math.max(0, Math.floor(e.vus) || 0), Math.floor((e.activite ?? 0) / 1000)]]),
  );
  const corps = { pref: getTitlePref() === "en" ? "english" : "romaji", reglages: getNotifPrefs(), liste };
  const h = empreinte(JSON.stringify(corps));
  try {
    const v = JSON.parse(localStorage.getItem(CLE) || "null");
    if (v?.uid === uid && (v.non ? Date.now() - v.non < REFUS_MS && etatPush(uid) !== "allume" : v.h === h)) return;
  } catch {}
  /* D'abord ce que la cloche a trouve : au premier depot, tout ce qu'elle contient est « deja dit ». */
  await envoieTout();
  const r = await poste({ action: "suivi", ...corps }).catch(() => null);
  if (!r?.ok) return; // reessaye a la prochaine collecte
  const { garde } = await r.json();
  try {
    localStorage.setItem(CLE, JSON.stringify({ uid, h, ...(garde ? {} : { non: Date.now() }) }));
  } catch {}
}
