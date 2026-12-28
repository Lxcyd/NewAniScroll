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

/** La cle d'une alerte, dans son adresse (`adresseDe`, textes.ts). */
const cleDe = (lien) => decodeURIComponent((new URL(interne(lien)).hash.match(/[#&]n=([^&]+)/) || [])[1] || "");

async function recoit(event) {
  let c = {};
  try {
    c = event.data ? event.data.json() : {};
  } catch {
    /* charge illisible : on montre quand meme quelque chose */
  }
  /* Le format d'Apple : iOS a deja prepare l'alerte. Notre contenu est dans `data`. */
  const prete = event.notification;
  const apple = c.notification || prete;
  if (apple) {
    let d = apple.data;
    try {
      if (typeof d === "string") d = JSON.parse(d);
    } catch {
      d = null;
    }
    if (d && d.titre) c = d;
    else if (prete) {
      // Contenu illisible : la sienne s'affiche telle quelle, avec la bonne adresse.
      return;
    }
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
  if (visible.length && (c.notif || c.tele) && !c.force && !SAFARI) return;
  await self.registration.showNotification(c.titre || "AniScroll", {
    body: c.corps || "",
    icon: c.icone || ICONE,
    badge: BADGE,
    // iOS 18.4 : il ouvre cette adresse lui-meme.
    ...(SAFARI ? { navigate: interne(c.lien) } : {}),
    image: c.image || undefined,
    tag: c.tag || undefined,
    // Un nouvel episode remplace l'ancien, mais sonne quand meme.
    renotify: !!c.tag,
    timestamp: Date.now(),
    actions: SAFARI ? [] : c.actions || [],
    data: { lien: interne(c.lien), cle: c.cle || cleDe(c.lien), notif: c.notif, tele: c.tele },
  });
}

/** La page a-t-elle pris l'adresse ? Une page gelee ou en cours de chargement ne repond pas. */
const demande = (page, message, ms) =>
  new Promise((ok) => {
    const canal = new MessageChannel();
    const fin = setTimeout(() => ok(false), ms);
    canal.port1.onmessage = () => {
      clearTimeout(fin);
      ok(true);
    };
    page.postMessage(message, [canal.port2]);
  });

/** Une app gelee ou fermee n'entend ni le message ni l'adresse d'ouverture : elle lit ceci en se
    reveillant (lib/notifications/appui.ts). */
async function note(lien, notif) {
  const c = await caches.open("aniscroll-appui");
  await c.put("/__appui", new Response(JSON.stringify({ lien, notif, t: Date.now() })));
}

const DOIGT = SAFARI || /android/i.test(self.navigator.userAgent);
/** La page de l'alerte. Le site ouvert y va sans se recharger ; sur PC, une video en cours n'est jamais
    remplacee. Un groupe ouvre la cloche par-dessus la page, donc n'importe laquelle convient. */
async function ouvre(lien, notif) {
  const pages = await fenetres();
  const partout = DOIGT || /[?&]groupe=/.test(lien);
  const sans = (u) => u.split("#")[0];
  const l = partout ? pages : pages.filter((p) => sans(p.url) === sans(lien) || !p.url.includes("/anime/watch/"));
  const page = l.find((p) => sans(p.url) === sans(lien)) || l.find((p) => p.focused) || l.find((p) => p.visibilityState === "visible") || l[0];
  // Trois secondes : une app gelee se reveille, et lit la note si le message s'est perdu.
  if (page && (await demande(await page.focus().catch(() => page), { type: "ouvre", lien, notif }, 3000))) return;
  await self.clients.openWindow(lien);
}

/** « Pause / Lecture » ou « Arreter » dans l'alerte de la tele (lib/tele/alerte.ts) : l'ordre part au
    relais sans ouvrir le site. Rend faux si aucune tele ne joue ou si le relais ne repond pas. */
const commande = (tele, type) =>
  new Promise((ok) => {
    let fini = false;
    const s = new WebSocket(`${tele.relais}/compte?moi=alerte-${Date.now()}`, ["aniscroll", tele.jeton]);
    const fin = (r) => {
      if (fini) return;
      fini = true;
      clearTimeout(trop);
      ok(r);
      setTimeout(() => s.close(), 300);
    };
    const trop = setTimeout(() => fin(false), 6000);
    s.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.type !== "bonjour") return;
      if (m.tele) s.send(JSON.stringify({ type }));
      fin(!!m.tele);
    };
    s.onclose = () => fin(false);
  });

self.addEventListener("push", (event) => event.waitUntil(recoit(event)));
self.addEventListener("notificationclick", (event) => {
  const d = event.notification.data || {};
  const ordre = d.tele && { "tele-bascule": "bascule", "tele-arrete": "quitte" }[event.action];
  if (ordre) {
    // Pause : l'alerte reste, on voudra reprendre. Arretee, ou plus de tele : elle n'a plus d'objet.
    event.waitUntil(commande(d.tele, ordre).then((fait) => (!fait || ordre === "quitte") && event.notification.close()));
    return;
  }
  event.notification.close();
  const lien = interne(d.lien);
  event.waitUntil(note(lien, d.notif).catch(() => {}).then(() => ouvre(lien, d.notif)));
});
