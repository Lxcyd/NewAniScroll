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

/** Le journal du diagnostic (lib/notifications/diagnostic.ts) : iPhone seulement. */
let ecrit = Promise.resolve();
const range = (quoi, f) =>
  (ecrit = ecrit
    .then(async () => {
      const c = await caches.open("aniscroll-appui");
      const r = await c.match(quoi);
      await c.put(quoi, new Response(JSON.stringify(f(r ? await r.json() : []))));
    })
    .catch(() => {}));
const trace = (quoi) => (SAFARI ? range("/__journal", (l) => [...l, { t: Date.now(), quoi }].slice(-40)) : null);
/** Ce qui est affiche sur l'iPhone. Au retour dans l'app, celle qui manque est celle qu'on a touchee
    (lib/notifications/appui.ts) : iOS ne le dit pas. */
const affiche = (cle, tag) => (SAFARI && cle ? range("/__affichees", (l) => [...l.filter((x) => x.tag !== tag), { cle, tag, t: Date.now() }].slice(-30)) : null);
/** Comme lib/notifications/diagnostic.ts. */
const code = (cle) => {
  let h = 7;
  for (const c of String(cle || "")) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h.toString(36).slice(-4);
};
const cleDe = (lien) => new URL(interne(lien)).searchParams.get("notif");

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
      trace("recue, contenu illisible");
      await affiche(cleDe(prete.navigate), prete.tag || "");
      return;
    }
  }
  /* Le format « Declarative Web Push » d'Apple : iOS l'affiche sans nous, les autres navigateurs
     nous le donnent tel quel. */
  if (c.web_push === 8030 && c.notification) {
    const n = c.notification;
    c = { titre: n.title, corps: n.body, lien: n.navigate, menu: cleDe(n.navigate) ? n.navigate : undefined, tag: n.tag, icone: n.icon, image: n.image, force: true };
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
  trace(`recue ${code(c.menu ? cleDe(c.menu) : c.notif && c.notif.cle)} ${prete ? "format Apple" : "directe"}, ${pages.length} page(s), ${visible.length} visible(s)`);
  await self.registration.showNotification(c.titre || "AniScroll", {
    body: c.corps || "",
    icon: c.icone || ICONE,
    badge: BADGE,
    // iOS 18.4 : il ouvre cette adresse lui-meme.
    ...(SAFARI && c.menu ? { navigate: interne(c.menu) } : {}),
    image: c.image || undefined,
    tag: c.tag || undefined,
    // Un nouvel episode remplace l'ancien, mais sonne quand meme.
    renotify: !!c.tag,
    timestamp: Date.now(),
    // Sur iPhone et Mac, un appui n'a qu'un sens : la cloche.
    actions: SAFARI ? [] : c.actions || [],
    data: { lien: interne(c.page || c.lien), menu: c.menu && interne(c.menu), cle: c.menu ? cleDe(c.menu) : c.notif && c.notif.cle, notif: c.notif },
  });
  // Une fois a l'ecran : notee avant, une image lente a venir la ferait passer pour touchee.
  await affiche(c.menu ? cleDe(c.menu) : c.notif && c.notif.cle, c.tag || "");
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

/** L'app iPhone gelee ou fermee n'entend ni le message ni l'adresse d'ouverture : elle lit
    ceci en se reveillant (PushRuntime). */
async function note(lien, cle, menu, notif) {
  const c = await caches.open("aniscroll-appui");
  await c.put("/__appui", new Response(JSON.stringify({ lien, cle, menu, notif, t: Date.now() })));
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
    if (page.url === lien || (await demande(page, { type: "ouvre", lien }, 1500))) return;
  }
  await self.clients.openWindow(lien);
}

/** La cloche, sur cette carte, par-dessus la page en cours : elle ne change pas. Trois secondes pour
    repondre : une app gelee se reveille, et lit la note si le message s'est perdu. */
async function ouvreCloche(menu, cle, notif) {
  const pages = await fenetres();
  const page = pages.find((p) => p.focused) || pages.find((p) => p.visibilityState === "visible") || pages[0];
  if (page && (await demande(await page.focus().catch(() => page), { type: "cloche", cle, notif }, 3000))) return;
  await self.clients.openWindow(menu);
}

self.addEventListener("push", (event) => event.waitUntil(recoit(event)));
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  trace(`appui signale ${code((event.notification.data || {}).cle)}`);
  const d = event.notification.data || {};
  const lien = interne(d.lien);
  // Le bouton de l'alerte fait ce qu'il dit ; le reste ouvre la cloche.
  const menu = d.menu && d.cle && (SAFARI || event.action !== "ouvrir") ? d.menu : null;
  event.waitUntil(note(menu || lien, d.cle, !!menu, d.notif).catch(() => {}).then(() => (menu ? ouvreCloche(menu, d.cle, d.notif) : ouvre(lien))));
});
