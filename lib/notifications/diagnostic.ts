/**
 * CE QUE L'IPHONE A SIGNALE LORS DES DERNIERS APPUIS (docs/NOTIFICATIONS.md). Reste sur l'appareil ;
 * Reglages, Notifications, « Copier le diagnostic ». Le service worker ecrit dans le meme journal
 * (`/__journal`, sw/index.js). Ni titre, ni nom.
 */
const CLE = "aniscroll:ici:appuis";
const MAX = 60;
type Trace = { t: number; quoi: string };

/** Une alerte en quatre lettres : la reconnaitre d'une ligne a l'autre sans dire laquelle (meme calcul
    dans sw/index.js). */
export const code = (cle: string) => {
  let h = 7;
  for (const c of cle) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h.toString(36).slice(-4);
};

export function trace(quoi: string) {
  try {
    const l: Trace[] = JSON.parse(localStorage.getItem(CLE) || "[]");
    localStorage.setItem(CLE, JSON.stringify([...l, { t: Date.now(), quoi }].slice(-MAX)));
  } catch {
    /* stockage refuse */
  }
}

export async function diagnostic(): Promise<string> {
  let page: Trace[] = [];
  let sw: Trace[] = [];
  try {
    page = JSON.parse(localStorage.getItem(CLE) || "[]");
    sw = (await (await (await caches.open("aniscroll-appui")).match("/__journal"))?.json()) ?? [];
  } catch {
    /* rien de note */
  }
  const l = [...page.map((x) => ({ ...x, d: "page" })), ...sw.map((x) => ({ ...x, d: "sw" }))].sort((a, b) => a.t - b.t);
  const app = matchMedia("(display-mode: standalone)").matches || (navigator as any).standalone === true;
  return [
    "Diagnostic des alertes AniScroll",
    navigator.userAgent,
    `app ${app ? "oui" : "non"}, format Apple ${"pushManager" in window ? "oui" : "non"}, navigate ${"Notification" in window && "navigate" in Notification.prototype ? "oui" : "non"}`,
    ...l.map((x) => `${new Date(x.t).toISOString().slice(5, 23)} ${x.d} ${x.quoi}`),
  ].join("\n");
}
