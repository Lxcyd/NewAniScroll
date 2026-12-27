import type { Charge, Langue } from "@/lib/notifications/types";
import { BASE_TELE } from "./adresse";

/**
 * L'ALERTE « AniScroll joue sur Salle TV » (docs/NOTIFICATIONS.md). Elle dit un etat, pas une nouveaute :
 * elle ne va pas dans la cloche. La toucher ouvre la telecommande (mene.ts, cle `tele:`). Sur Android et
 * PC, deux boutons que le service worker envoie lui-meme a la tele : `tele` lui donne de quoi le faire.
 */
export const CLE_TELE = "tele:";
const propre = (x: unknown, max: number) => String(x ?? "").replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

export function chargeTele(b: { tele?: unknown; titre?: unknown; episode?: unknown }, langue: Langue, jeton: string, quand: number): Charge {
  const fr = langue === "fr";
  const tele = propre(b.tele, 40);
  const n = Number(b.episode);
  const cle = `${CLE_TELE}${quand}`;
  return {
    titre: fr ? `AniScroll joue sur ${tele || "la télé"}` : `AniScroll is playing on ${tele || "your TV"}`,
    corps: [propre(b.titre, 90), Number.isFinite(n) && n > 0 ? `${fr ? "Épisode" : "Episode"} ${n}` : ""].filter(Boolean).join(" · "),
    lien: `/${fr ? "fr" : "en"}#n=${encodeURIComponent(cle)}`,
    cle,
    tag: "tele",
    actions: [
      { action: "tele-bascule", title: fr ? "Pause / Lecture" : "Pause / Play" },
      { action: "tele-arrete", title: fr ? "Arrêter" : "Stop" },
    ],
    tele: { relais: BASE_TELE.replace(/^http/, "ws"), jeton },
  };
}
