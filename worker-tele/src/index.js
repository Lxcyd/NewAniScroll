import { DurableObject } from "cloudflare:workers";
import { assEnVtt } from "./ass.js";

/**
 * Le relais entre une tele (tv.aniscroll.com) et le telephone qui la commande.
 *   POST /api/code                         la tele demande un code → { code, cle, finit }
 *   WS   /ws?code&role=tele&cle            la tele attend
 *   WS   /ws?code&role=manette             le telephone entre le code (une seule fois)
 *   WS   /ws?code&role=manette&cle         le meme telephone revient (veille, rechargement)
 * Le code vaut 10 minutes et un seul telephone ; ensuite seule la cle ouvre le salon.
 *   WS   /compte?moi   sous-protocoles « aniscroll », jeton    les appareils d'un meme compte (Compte)
 */
const LETTRES = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // ni 0/O ni 1/I
const CODE_MS = 10 * 60_000;
const SEANCE_MS = 12 * 3600_000;
const MESSAGE_MAX = 32 * 1024;
const FIN = { interdit: 4401, inconnu: 4404, pris: 4409, remplace: 4410, fini: 4411, trop: 4429 };

const hasard = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (o) => LETTRES[o % LETTRES.length]).join("");
const duSite = (o) => /^https:\/\/([a-z0-9-]+\.)*aniscroll\.com$/.test(o || "") || /^http:\/\/localhost(:\d+)?$/.test(o || "");

/** Un navigateur ne voit pas le statut d'un WebSocket refuse : on l'accepte, puis on le
    ferme avec un numero qui dit pourquoi. */
function refuse(code, entetes) {
  const [client, serveur] = Object.values(new WebSocketPair());
  serveur.accept();
  serveur.close(code, "refuse");
  return new Response(null, { status: 101, webSocket: client, headers: entetes });
}

/** Signe par le site (lib/tele/jeton.ts) avec la meme cle : salon.role.finit.signature. Jamais dans
    l'adresse, qui finit dans les journaux : dans le sous-protocole du WebSocket. */
async function lisJeton(jeton, secret) {
  const m = /^([\w-]{43})\.(tele|manette)\.(\d{13})\.([\w-]{43})$/.exec(jeton || "");
  if (!m || !secret || Number(m[3]) < Date.now()) return null;
  const octets = new TextEncoder();
  const cle = await crypto.subtle.importKey("raw", octets.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const signature = Uint8Array.from(atob(m[4].replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  const bon = await crypto.subtle.verify("HMAC", cle, signature, octets.encode(`jeton:${m[1]}.${m[2]}.${m[3]}`));
  return bon ? { salon: m[1], role: m[2], finit: m[3] } : null;
}
const PROTOCOLE = { "sec-websocket-protocol": "aniscroll" };

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const ip = req.headers.get("cf-connecting-ip") || "?";
    if (url.pathname === "/api/code") {
      if (req.method !== "POST") return new Response(null, { status: 405 });
      if (!(await env.ESSAIS.limit({ key: `code:${ip}` })).success) return Response.json({ erreur: "trop" }, { status: 429 });
      for (let i = 0; i < 5; i++) {
        const code = hasard(6);
        const ouvert = await env.SALON.get(env.SALON.idFromName(code)).ouvre();
        if (ouvert) return Response.json({ code, ...ouvert }, { headers: { "cache-control": "no-store" } });
      }
      return Response.json({ erreur: "occupe" }, { status: 503 });
    }
    if (url.pathname === "/ws") {
      if (req.headers.get("upgrade") !== "websocket") return new Response(null, { status: 426 });
      const role = url.searchParams.get("role");
      const code = (url.searchParams.get("code") || "").toUpperCase();
      const origine = req.headers.get("origin");
      if (!/^[A-Z2-9]{6}$/.test(code) || (role !== "tele" && role !== "manette")) return refuse(FIN.inconnu);
      if (!duSite(origine) && origine !== url.origin) return new Response(null, { status: 403 });
      // ESSAIS compte par machine de Cloudflare, donc laisse passer des rafales : pour les codes,
      // un objet par adresse compte pour de bon.
      if (role === "manette" && !(await env.SALON.get(env.SALON.idFromName(`ip:${ip}`)).essai())) return refuse(FIN.trop);
      return env.SALON.get(env.SALON.idFromName(code)).fetch(req);
    }
    if (url.pathname === "/compte") {
      if (req.headers.get("upgrade") !== "websocket") return new Response(null, { status: 426 });
      const origine = req.headers.get("origin");
      if (!duSite(origine) && origine !== url.origin) return new Response(null, { status: 403 });
      const [nom, jeton] = (req.headers.get("sec-websocket-protocol") || "").split(",").map((x) => x.trim());
      const moi = url.searchParams.get("moi") || "";
      const j = nom === "aniscroll" && /^[\w-]{8,40}$/.test(moi) ? await lisJeton(jeton, env.TELE_SECRET) : null;
      if (!j) return refuse(FIN.interdit, PROTOCOLE);
      const dedans = new URL("https://compte/");
      dedans.search = new URLSearchParams({ role: j.role, finit: j.finit, moi });
      return env.COMPTE.get(env.COMPTE.idFromName(j.salon)).fetch(new Request(dedans, { headers: { upgrade: "websocket" } }));
    }
    if (url.pathname === "/airplay.m3u8") return maitre(url);
    if (url.pathname === "/st.m3u8") return listeSousTitres(url);
    if (url.pathname === "/st.vtt") {
      if (!(await env.ESSAIS.limit({ key: `vtt:${ip}` })).success) return new Response(null, { status: 429 });
      return sousTitres(url);
    }
    return env.ASSETS.fetch(req);
  },
};

/* ── AirPlay (lib/tele/airplay.ts) : l'Apple TV ne prend les sous-titres que DANS la playlist.
   Le site la compose, ce Worker la rend a une adresse que la tele peut lire. La video, elle,
   ne passe jamais par ici. ── */
const M3U8 = { "content-type": "application/vnd.apple.mpegurl", "access-control-allow-origin": "*", "cache-control": "no-store", "x-content-type-options": "nosniff" };

function maitre(url) {
  try {
    const b = atob((url.searchParams.get("m") || "").replace(/-/g, "+").replace(/_/g, "/"));
    const texte = new TextDecoder().decode(Uint8Array.from(b, (c) => c.charCodeAt(0)));
    if (texte.startsWith("#EXTM3U")) return new Response(texte, { headers: M3U8 });
  } catch {
    /* adresse abimee */
  }
  return new Response(null, { status: 400 });
}

const entier = (v, max) => Math.min(max, Math.max(0, Math.round(Number(v)) || 0));

function listeSousTitres(url) {
  const d = entier(url.searchParams.get("d"), 6 * 3600) || 1;
  const q = new URLSearchParams({ u: url.searchParams.get("u") || "", p: String(entier(url.searchParams.get("p"), 2 ** 33 - 1)) });
  return new Response(`#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:${d}\n#EXT-X-PLAYLIST-TYPE:VOD\n#EXTINF:${d},\n/st.vtt?${q}\n#EXT-X-ENDLIST\n`, { headers: M3U8 });
}

const VTT_MAX = 2 * 1024 * 1024;
/** Un fichier de sous-titres et rien d'autre : l'heure du flux y est ajoutee en tete. */
async function sousTitres(url) {
  let cible;
  try {
    cible = new URL(url.searchParams.get("u"));
  } catch {
    return new Response(null, { status: 400 });
  }
  if (cible.protocol !== "https:") return new Response(null, { status: 400 });
  const r = await fetch(cible, { headers: { origin: url.origin, referer: `${url.origin}/` }, cf: { cacheTtl: 3600 } }).catch(() => null);
  if (!r?.ok || Number(r.headers.get("content-length") || 0) > VTT_MAX) return new Response(null, { status: 502 });
  const brut = (await r.text()).replace(/^\uFEFF/, "");
  if (brut.length > VTT_MAX) return new Response(null, { status: 415 });
  const texte = /^\s*\[Script Info\]/i.test(brut) ? assEnVtt(brut) : brut;
  if (!texte.startsWith("WEBVTT")) return new Response(null, { status: 415 });
  const p = entier(url.searchParams.get("p"), 2 ** 33 - 1);
  return new Response(texte.replace(/^WEBVTT[^\n]*\n(X-TIMESTAMP-MAP[^\n]*\n)?/, `WEBVTT\nX-TIMESTAMP-MAP=MPEGTS:${p},LOCAL:00:00:00.000\n`), {
    headers: { "content-type": "text/vtt; charset=utf-8", "access-control-allow-origin": "*", "cache-control": "public, max-age=3600", "x-content-type-options": "nosniff" },
  });
}

export class Salon extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // Garder la ligne ouverte ne reveille pas le salon.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  /** Vingt essais par minute et par adresse. En memoire seulement : aucune adresse n'est gardee. */
  essai() {
    const t = Date.now();
    this.essais = (this.essais || []).filter((x) => x > t - 60_000);
    if (this.essais.length >= 20) return false;
    this.essais.push(t);
    return true;
  }

  async ouvre() {
    const deja = await this.ctx.storage.get("salon");
    if (deja && deja.finit > Date.now()) return null;
    const salon = { cleTele: hasard(24), cleManette: null, finit: Date.now() + CODE_MS };
    await this.ctx.storage.put("salon", salon);
    await this.ctx.storage.setAlarm(salon.finit);
    return { cle: salon.cleTele, finit: salon.finit };
  }

  async fetch(req) {
    const p = new URL(req.url).searchParams;
    const role = p.get("role");
    const cle = p.get("cle");
    const salon = await this.ctx.storage.get("salon");
    if (!salon || salon.finit < Date.now()) return refuse(FIN.inconnu);
    let bienvenue = null;
    if (role === "tele") {
      if (cle !== salon.cleTele) return refuse(FIN.inconnu);
    } else if (cle) {
      if (cle !== salon.cleManette) return refuse(FIN.inconnu);
    } else {
      if (salon.cleManette) return refuse(FIN.pris);
      if (!this.ctx.getWebSockets("tele").length) return refuse(FIN.inconnu);
      salon.cleManette = hasard(24);
      salon.finit = Date.now() + SEANCE_MS;
      await this.ctx.storage.put("salon", salon);
      await this.ctx.storage.setAlarm(salon.finit);
      bienvenue = { type: "apparie", cle: salon.cleManette };
    }
    for (const w of this.ctx.getWebSockets(role)) w.close(FIN.remplace, "remplace");
    const [client, serveur] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(serveur, [role]);
    serveur.send(JSON.stringify(bienvenue || { type: "bonjour", apparie: !!salon.cleManette }));
    this.dis(role === "tele" ? "manette" : "tele", { type: role === "tele" ? "tele-la" : "manette-la" });
    return new Response(null, { status: 101, webSocket: client });
  }

  dis(role, m) {
    const texte = typeof m === "string" ? m : JSON.stringify(m);
    for (const w of this.ctx.getWebSockets(role)) {
      try {
        w.send(texte);
      } catch {
        /* en train de se fermer */
      }
    }
  }

  async webSocketMessage(ws, m) {
    if (typeof m !== "string" || m.length > MESSAGE_MAX) return;
    const role = this.ctx.getTags(ws)[0];
    if (role === "manette" && m === '{"type":"quitte"}') return this.finis();
    this.dis(role === "tele" ? "manette" : "tele", m);
  }

  async webSocketClose(ws, code) {
    if (code === FIN.remplace || code === FIN.fini) return;
    const role = this.ctx.getTags(ws)[0];
    if (this.ctx.getWebSockets(role).some((w) => w !== ws && w.readyState === 1)) return;
    this.dis(role === "tele" ? "manette" : "tele", { type: role === "tele" ? "tele-partie" : "manette-partie" });
  }

  alarm() {
    return this.finis();
  }

  async finis() {
    for (const w of this.ctx.getWebSockets()) w.close(FIN.fini, "fini");
    await this.ctx.storage.deleteAll();
  }
}

/**
 * La piece d'un compte : une tele, et tous les appareils connectes a ce compte. Rien n'est garde :
 * l'etat vient de la tele. Chaque message d'une telecommande porte son auteur (`de`), pose ici.
 */
/** Un onglet ouvert = une ligne : trop bas, les onglets d'un ordinateur fermeraient la porte au telephone. */
const MANETTES_MAX = 40;
export class Compte extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  la(role) {
    return this.ctx.getWebSockets(role).filter((w) => w.readyState === 1);
  }

  dis(role, m) {
    const texte = typeof m === "string" ? m : JSON.stringify(m);
    for (const w of this.la(role)) {
      try {
        w.send(texte);
      } catch {
        /* en train de se fermer */
      }
    }
  }

  async fetch(req) {
    const p = new URL(req.url).searchParams;
    const role = p.get("role");
    const moi = p.get("moi");
    if (role === "manette") {
      for (const w of this.la("manette")) if (w.deserializeAttachment()?.moi === moi) w.close(FIN.remplace, "remplace");
      if (this.la("manette").length >= MANETTES_MAX) return refuse(FIN.trop, PROTOCOLE);
    } else for (const w of this.la("tele")) w.close(FIN.remplace, "remplace");
    const [client, serveur] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(serveur, [role]);
    serveur.serializeAttachment({ role, moi, finit: Number(p.get("finit")) });
    if (role === "manette") {
      /* Sans tele, il attend : la ligne dort, et il est prevenu des qu'elle s'allume. */
      serveur.send(JSON.stringify({ type: "bonjour", tele: this.la("tele").length > 0 }));
      this.dis("tele", { type: "manette-la", de: moi });
    } else {
      this.dis("manette", { type: "tele-la" });
      // Une tele qui revient ne sait plus qui la commande.
      for (const w of this.la("manette")) serveur.send(JSON.stringify({ type: "manette-la", de: w.deserializeAttachment().moi }));
    }
    return new Response(null, { status: 101, webSocket: client, headers: PROTOCOLE });
  }

  async webSocketMessage(ws, texte) {
    if (typeof texte !== "string" || texte.length > MESSAGE_MAX) return;
    const { role, moi, finit } = ws.deserializeAttachment();
    if (finit < Date.now()) return ws.close(FIN.interdit, "jeton fini");
    let m;
    try {
      m = JSON.parse(texte);
    } catch {
      return;
    }
    if (!m || typeof m !== "object") return;
    if (role === "manette") return this.dis("tele", { ...m, de: moi });
    this.dis("manette", texte);
  }

  async webSocketClose(ws, code) {
    try {
      ws.close(); // repond a la fermeture : sans ca, l'autre bout l'attend
    } catch {
      /* deja fermee */
    }
    if (code === FIN.remplace || code === FIN.fini) return;
    const { role, moi } = ws.deserializeAttachment();
    if (role === "manette") this.dis("tele", { type: "manette-partie", de: moi });
    else if (!this.la("tele").some((w) => w !== ws)) this.dis("manette", { type: "tele-partie" });
  }
}
