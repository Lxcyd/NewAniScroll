import { DurableObject } from "cloudflare:workers";
import { assEnVtt } from "./ass.js";

/**
 * Le relais entre une tele (tv.aniscroll.com) et le telephone qui la commande.
 *   POST /api/code                         la tele demande un code → { code, cle, finit }
 *   WS   /ws?code&role=tele&cle            la tele attend
 *   WS   /ws?code&role=manette             le telephone entre le code (une seule fois)
 *   WS   /ws?code&role=manette&cle         le meme telephone revient (veille, rechargement)
 * Le code vaut 10 minutes et un seul telephone ; ensuite seule la cle ouvre le salon.
 */
const LETTRES = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // ni 0/O ni 1/I
const CODE_MS = 10 * 60_000;
const SEANCE_MS = 12 * 3600_000;
const MESSAGE_MAX = 32 * 1024;
const FIN = { inconnu: 4404, pris: 4409, remplace: 4410, fini: 4411, trop: 4429 };

const hasard = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (o) => LETTRES[o % LETTRES.length]).join("");
const duSite = (o) => /^https:\/\/([a-z0-9-]+\.)*aniscroll\.com$/.test(o || "") || /^http:\/\/localhost(:\d+)?$/.test(o || "");

/** Un navigateur ne voit pas le statut d'un WebSocket refuse : on l'accepte, puis on le
    ferme avec un numero qui dit pourquoi. */
function refuse(code) {
  const [client, serveur] = Object.values(new WebSocketPair());
  serveur.accept();
  serveur.close(code, "refuse");
  return new Response(null, { status: 101, webSocket: client });
}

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
