/**
 * LE VRAI CHROMECAST, pilote d'ici (protocole Cast v2) : combien de temps met chaque lecteur, et
 * que voit-on quand on en change ? Coupe le son, refuse une tele occupee, la rend comme elle etait.
 *   npx tsx tools/tele/chrono.mjs <ip> [ansembed,vidmoly,frembed,megaplay,anizone] [tours]
 *   ANI=154587 EP=1 DEPART=0 ; SOURCES=<dossier> garde les reponses du site (une demande par lecteur).
 *   TENUE=4500 : ms de lecture avant le releve ; SAUT=600 : essaie aussi un saut a cette seconde.
 *   MOTEUR=google : l'ancien lecteur, pour comparer ; PETIT=1 : mesure aussi +5 s, -5 s et quatre appuis.
 *   ESSAI='{"progressive":true}' : reglages de hls.js a comparer ; VERS=135,140 ; DIRECT=1 : saut sans passer par Google.
 *   RANGE=1 : ferme une seance de cet outil restee ouverte.
 */
import tls from "node:tls";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { masterUnePiste } from "../../lib/watch/nativeHls.ts";
import { b64 } from "../../lib/tele/adresse.ts";

const [IP, LISTE = "ansembed,vidmoly,frembed,megaplay,ansembed", TOURS = "1"] = process.argv.slice(2);
if (!IP) throw new Error("adresse du Chromecast ?");
const APP = "9CC8F0A0", CANAL = "urn:x-cast:com.aniscroll.tele", SITE = "https://dev.aniscroll.com";
const ANI = process.env.ANI || "154587", EP = Number(process.env.EP || 1), DEPART = Number(process.env.DEPART || 0);
const DOSSIER = process.env.SOURCES || join(tmpdir(), "tele-sources");
mkdirSync(DOSSIER, { recursive: true });
const dors = (ms) => new Promise((r) => setTimeout(r, ms));
const ORIGINE = { Origin: "https://tv.aniscroll.com", Referer: "https://tv.aniscroll.com/" };
const ID = { ansembed: "animesama-ansembed-vo", vidmoly: "voiranime-vidmoly-vo", frembed: "frembed-vo", megaplay: "megaplay", anizone: "anizone-vo" };

/* ── Sources ── */
async function source(nom) {
  const f = join(DOSSIER, `${nom}-${ANI}-${EP}.json`);
  if (!existsSync(f)) {
    const r = await fetch(`${SITE}/api/v2/source?server=${ID[nom]}&aniId=${ANI}&episode=${EP}&sub=sub`);
    if (!r.ok) throw new Error(`source ${nom} : ${r.status}`);
    writeFileSync(f, await r.text());
  }
  const d = JSON.parse(readFileSync(f, "utf8"));
  const base = { aniId: +ANI, malId: null, episode: EP, server: ID[nom], hls: true, audioLang: null, titre: "Essai " + nom, sousTitre: "Épisode " + EP, image: null, pistes: [], incrustes: false };
  if (d.clientExtract) {
    const h = await (await fetch(d.clientExtract.embedUrl, { headers: { ...ORIGINE, "user-agent": "Mozilla/5.0" } })).text();
    const u = /https?:\/\/[^'"\s]+\.m3u8[^'"\s]*/.exec(h)?.[0];
    if (!u) throw new Error(`${nom} : pas de playlist`);
    return { ...base, url: u };
  }
  const s = d.streams[0];
  if (s.native) return { ...base, natif: true, audioLang: "ja", url: `https://tv.aniscroll.com/airplay.m3u8?m=${b64(masterUnePiste(s.native, "ja", true))}` };
  if (nom === "megaplay") return { ...base, url: `https://proxy.aniscroll.com?url=${encodeURIComponent(s.url)}&referer=${encodeURIComponent(s.referer || d.referer || "https://megaplay.buzz/")}` };
  return { ...base, url: s.url, fmp4: nom === "frembed", audioLang: s.audioLang };
}

/* ── Cast v2 ── */
const vi = (n) => { const o = []; while (n > 127) { o.push((n & 127) | 128); n >>>= 7; } return Buffer.from([...o, n]); };
const champ = (f, x) => { const b = Buffer.from(x); return Buffer.concat([Buffer.from([(f << 3) | 2]), vi(b.length), b]); };
const k = tls.connect({ host: IP, port: 8009, rejectUnauthorized: false });
await new Promise((ok, non) => { k.once("secureConnect", ok); k.once("error", non); });
const dis = (ns, m, d = "receiver-0") => {
  const c = Buffer.concat([Buffer.from([8, 0]), champ(2, "chrono"), champ(3, d), champ(4, ns), Buffer.from([40, 0]), champ(6, JSON.stringify(m))]);
  const t = Buffer.alloc(4); t.writeUInt32BE(c.length); k.write(Buffer.concat([t, c]));
};
const oreilles = new Set();
let tampon = Buffer.alloc(0);
k.on("data", (x) => {
  tampon = Buffer.concat([tampon, x]);
  while (tampon.length >= 4 && tampon.length >= 4 + tampon.readUInt32BE(0)) {
    const n = tampon.readUInt32BE(0), c = tampon.subarray(4, 4 + n);
    tampon = tampon.subarray(4 + n);
    const o = {};
    for (let i = 0; i < c.length; ) {
      const e = c[i++], lis = () => { let v = 0, s = 0, b; do { b = c[i++]; v += (b & 127) * 2 ** s; s += 7; } while (b & 128); return v; };
      const v = lis();
      if ((e & 7) === 2) { o[e >> 3] = c.subarray(i, i + v).toString(); i += v; }
    }
    let m; try { m = JSON.parse(o[6]); } catch { continue; }
    if (o[4]?.endsWith("tp.heartbeat")) { if (m.type === "PING") dis(o[4], { type: "PONG" }, o[2]); continue; }
    if (process.env.DEBUG) console.log("<", o[4], JSON.stringify(m).slice(0, 600));
    oreilles.forEach((f) => f(m, o[4]));
  }
});
const attends = (f, ms, quoi) => new Promise((ok, non) => {
  const trop = setTimeout(() => { oreilles.delete(e); non(new Error("delai : " + quoi)); }, ms);
  const e = (m, ns) => { const r = f(m, ns); if (r) { clearTimeout(trop); oreilles.delete(e); ok(r); } };
  oreilles.add(e);
});
const CNX = "urn:x-cast:com.google.cast.tp.connection", REC = "urn:x-cast:com.google.cast.receiver", MED = "urn:x-cast:com.google.cast.media";
let req = 0;
const etatTele = async () => { const p = attends((m) => m.type === "RECEIVER_STATUS" && m.status, 5000, "etat"); dis(REC, { type: "GET_STATUS", requestId: ++req }); return p; };

dis(CNX, { type: "CONNECT", origin: {} });
const avant = await etatTele();
const occupe = (avant.applications || []).find((a) => !a.isIdleScreen);
/* Notre propre essai, coupe net : page AniScroll sans video, et le son coupe. On la ferme. */
if (process.env.RANGE && occupe?.appId === APP && avant.volume.muted) {
  dis(REC, { type: "STOP", sessionId: occupe.sessionId, requestId: ++req });
  dis(REC, { type: "SET_VOLUME", volume: { muted: false }, requestId: ++req });
  await dors(2500);
  console.log("range :", JSON.stringify((await etatTele()).volume));
  process.exit(0);
}
if (occupe) { console.log("La tele est occupee :", occupe.displayName); process.exit(2); }
const son = avant.volume;
const secondes = (t) => ((performance.now() - t) / 1000).toFixed(2);
const listes = LISTE.split(",");
const medias = {};
for (const n of new Set(listes)) medias[n] = await source(n).catch((e) => (console.log(String(e)), null));

const releves = [];
let dest = null, session = null;
async function range() {
  if (session) dis(REC, { type: "STOP", sessionId: session, requestId: ++req });
  await dors(1000);
  // L'un puis l'autre : ensemble, la tele ignore `muted`.
  dis(REC, { type: "SET_VOLUME", volume: { level: son.level }, requestId: ++req });
  dis(REC, { type: "SET_VOLUME", volume: { muted: son.muted }, requestId: ++req });
  await dors(1500);
  k.destroy();
}
for (const s of ["SIGTERM", "SIGINT"]) process.on(s, () => void range().then(() => process.exit(1)));
try {
  dis(REC, { type: "SET_VOLUME", volume: { muted: true }, requestId: ++req });
  let t = performance.now();
  const app = attends((m) => m.type === "RECEIVER_STATUS" && m.status?.applications?.find((a) => a.appId === APP && a.namespaces?.some((n) => n.name === CANAL)), 40_000, "ouverture");
  dis(REC, { type: "LAUNCH", appId: APP, requestId: ++req });
  const a = await app;
  dest = a.transportId; session = a.sessionId;
  console.log("ouverture de la page :", secondes(t), "s");
  dis(CNX, { type: "CONNECT", origin: {} }, dest);
  const sait = attends((m) => m.type === "sait" && m, 6000, "sait").catch(() => null);
  dis(CANAL, { type: "qui" }, dest);
  console.log("la tele dit :", JSON.stringify(await sait));
  for (let tour = 0; tour < +TOURS; tour++) for (const n of listes) {
    const media = medias[n];
    if (!media) continue;
    t = performance.now();
    let id = 0, tampon1 = null, erreur = null;
    const joue = attends((m, ns) => {
      if (ns !== MED) return;
      if (/^(LOAD_FAILED|LOAD_CANCELLED|INVALID_REQUEST|ERROR)$/.test(m.type)) return (erreur = JSON.stringify(m)), true;
      const s = m.status?.find?.((x) => x.media?.contentId === media.url || x.mediaSessionId === id);
      if (!s) return;
      id = s.mediaSessionId;
      if (s.playerState === "BUFFERING") tampon1 ??= secondes(t);
      if (s.playerState === "IDLE" && s.idleReason === "ERROR") return (erreur = "IDLE/ERROR"), true;
      return s.playerState === "PLAYING";
    }, 30_000, n).catch((e) => (erreur = String(e.message)));
    const diag = attends((m) => m.type === "diag" && m, 40_000 + (+process.env.TENUE || 0), "diag").catch(() => null);
    dis(MED, {
      type: "LOAD", requestId: ++req, sessionId: session, autoplay: true, currentTime: DEPART,
      media: {
        contentId: media.url, streamType: "BUFFERED", contentType: media.natif ? "video/mp4" : "application/x-mpegURL",
        ...(!media.natif && { hlsSegmentFormat: media.fmp4 ? "fmp4" : "ts", hlsVideoSegmentFormat: media.fmp4 ? "fmp4" : "mpeg2_ts" }),
        customData: { media, piste: -1, reglages: {}, moteur: process.env.MOTEUR, essai: JSON.parse(process.env.ESSAI || "{}") },
      },
    }, dest);
    await joue;
    const depart = secondes(t);
    await dors(+process.env.TENUE || 4500);
    const st = attends((m, ns) => ns === MED && m.type === "MEDIA_STATUS" && m, 4000, "heure").catch(() => null);
    dis(MED, { type: "GET_STATUS", requestId: ++req }, dest);
    const s = (await st)?.status?.[0];
    dis(CANAL, { type: "diag" }, dest);
    const d = await Promise.race([diag, dors(4000)]);
    /* Du saut a l'image qui avance de nouveau, vu par la page tele (message `heure`). */
    const mesureSaut = async (vers) => {
      const a = performance.now();
      const la = attends((m) => m.type === "heure" && m.avance && m.t > vers - 0.3 && m.t < vers + 6, 20_000, "saut").then(() => secondes(a), () => "RATE");
      const detail = attends((m) => m.type === "saut" && m, 20_000, "detail").catch(() => null);
      if (process.env.DIRECT) dis(CANAL, { type: "va", temps: vers }, dest);
      else dis(MED, { type: "SEEK", requestId: ++req, mediaSessionId: id, currentTime: vers }, dest);
      const r = await la, d = await Promise.race([detail, dors(1500)]);
      return d ? `${r} (${JSON.stringify({ ...d.pas, a: undefined })})` : r;
    };
    const heureLa = async () => { const p = attends((m) => m.type === "heure" && m, 3000, "heure"); return (await p).t; };
    if (process.env.PETIT && !erreur) {
      const l = [];
      for (const d of [5, -5, 10, -10]) { await dors(1200); l.push(`${d > 0 ? "+" : ""}${d} : ${await mesureSaut((await heureLa()) + d)} s`); }
      console.log("  petits sauts", l.join(" · "));
    }
    /* VERS=130,140.01 : des secondes precises, pour comparer images cles et milieux de morceau. */
    for (const x of erreur || !process.env.VERS ? [] : process.env.VERS.split(",")) { await dors(1500); console.log(`  vers ${x} : ${await mesureSaut(+x)}`); }
    if (process.env.SAUT && !erreur) {
      const vers = +process.env.SAUT;
      /* La tele confirme le saut avant d'avoir recharge : seule l'heure qui avance fait foi. */
      console.log(`  saut a ${vers} s : ${await mesureSaut(vers)} s`);
      const apres = attends((m) => m.type === "diag" && m, 2000, "diag").catch(() => null);
      dis(CANAL, { type: "diag" }, dest);
      const { images: _i, modele: _m, shaka: _s, ...x } = (await apres) || {};
      console.log("  ", JSON.stringify(x));
    }
    releves.push({ lecteur: n, depart: erreur ? null : +depart });
    console.log(`${n.padEnd(9)} ${erreur ? "ECHEC " + erreur : depart + " s"} · tampon ${tampon1 ?? "–"} · 4,5 s apres : ${s?.playerState} a ${s?.currentTime?.toFixed(1)} s${s?.videoInfo ? " " + s.videoInfo.width + "x" + s.videoInfo.height : ""}${d ? " · " + JSON.stringify(d) : ""}`);
  }
  for (const n of new Set(listes)) {
    const v = releves.filter((r) => r.lecteur === n && r.depart != null).map((r) => r.depart).sort((x, y) => x - y);
    if (v.length) console.log(`${n} : mediane ${v[Math.floor(v.length / 2)]} s sur ${v.length}`);
  }
} finally {
  await range();
}
process.exit(0);
