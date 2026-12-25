/* LES NOTIFICATIONS, SITE FERME (docs/NOTIFICATIONS.md). Ce fichier s'ajoute au service
   worker de next-pwa (`customWorkerDir: "sw"` dans next.config.js ; surtout pas `worker/`,
   qui est le proxy video Cloudflare). Il n'intercepte aucune requete : la lecture video et
   le cache ne passent pas par ici. */

const ICONE = "/icon-192.png";
const BADGE = "/notifs/badge.png";

/* Safari exige que CHAQUE push recu montre une notification, sinon il retire l'abonnement.
   Chrome et Firefox en dispensent quand le site est sous les yeux. */
const SAFARI = !/chrom(e|ium)\/|firefox\//i.test(self.navigator.userAgent);

const interne = (lien) => {
  try {
    const u = new URL(lien || "/en", self.location.origin);
    return u.origin === self.location.origin ? u.href : `${self.location.origin}/en`;
  } catch {
    return `${self.location.origin}/en`;
  }
};
const fenetres = () => self.clients.matchAll({ type: "window", includeUncontrolled: true });

/** Une page gelee (iPhone) n'entend pas le message : elle lit ceci en se reveillant (PushRuntime). */
async function garde(notif) {
  const c = await caches.open("aniscroll-appui");
  const r = await c.match("/__recues");
  const l = r ? await r.json() : [];
  await c.put("/__recues", new Response(JSON.stringify([...l, notif].slice(-20))));
}

async function recoit(event) {
  let c = {};
  try {
    c = event.data ? event.data.json() : {};
  } catch {
    /* charge illisible : on montre quand meme quelque chose */
  }
  /* Le format « Declarative Web Push » d'Apple : iOS l'affiche sans nous, les autres navigateurs
     nous le donnent tel quel. */
  if (c.web_push === 8030 && c.notification) {
    const n = c.notification;
    c = { titre: n.title, corps: n.body, lien: n.navigate, tag: n.tag, icone: n.icon, image: n.image, force: true };
  }
  const pages = await fenetres();
  const visible = pages.filter((p) => p.visibilityState === "visible");
  if (c.notif) {
    for (const p of pages) p.postMessage({ type: "notif", notif: c.notif });
    if (!visible.length) await garde(c.notif).catch(() => {});
  }
  if (typeof c.pastille === "number" && self.navigator.setAppBadge) {
    await (c.pastille > 0 ? self.navigator.setAppBadge(c.pastille) : self.navigator.clearAppBadge()).catch(() => {});
  }
  // La page ouverte montre deja sa carte.
  if (visible.length && c.notif && !c.force && !SAFARI) return;
  await self.registration.showNotification(c.titre || "AniScroll", {
    body: c.corps || "",
    icon: c.icone || ICONE,
    badge: BADGE,
    image: c.image || undefined,
    tag: c.tag || undefined,
    // Un nouvel episode remplace l'ancien, mais sonne quand meme.
    renotify: !!c.tag,
    timestamp: Date.now(),
    actions: c.actions || [],
    data: { lien: interne(c.lien), cle: c.notif && c.notif.cle },
  });
}

/** La page a-t-elle pris l'adresse ? Une page gelee ou en cours de chargement ne repond pas. */
const demande = (page, lien) =>
  new Promise((ok) => {
    const canal = new MessageChannel();
    const fin = setTimeout(() => ok(false), 1500);
    canal.port1.onmessage = () => {
      clearTimeout(fin);
      ok(true);
    };
    page.postMessage({ type: "ouvre", lien }, [canal.port2]);
  });

/** L'app iPhone gelee ou fermee n'entend ni le message ni l'adresse d'ouverture : elle lit
    ceci en se reveillant (PushRuntime). */
async function note(lien, cle) {
  const c = await caches.open("aniscroll-appui");
  await c.put("/__appui", new Response(JSON.stringify({ lien, cle, t: Date.now() })));
}

async function ouvre(lien) {
  const pages = await fenetres();
  // Une page deja a la bonne adresse d'abord ; jamais remplacer une video en cours sur PC.
  const libre =
    pages.find((p) => p.url === lien) ||
    pages.find((p) => !p.url.includes("/anime/watch/")) ||
    (SAFARI ? pages[0] : undefined);
  if (libre) {
    const page = await libre.focus().catch(() => libre);
    if (page.url === lien || (await demande(page, lien))) return;
  }
  await self.clients.openWindow(lien);
}

self.addEventListener("push", (event) => event.waitUntil(recoit(event)));
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const d = event.notification.data || {};
  const lien = interne(d.lien);
  event.waitUntil(note(lien, d.cle).catch(() => {}).then(() => ouvre(lien)));
});
