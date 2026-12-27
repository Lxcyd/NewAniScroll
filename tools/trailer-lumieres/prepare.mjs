#!/usr/bin/env node
/**
 * LES COULEURS DES BANDES-ANNONCES, PREPAREES A L'AVANCE (27/12/2026).
 *
 * Au doigt, une seconde video YouTube floutee fermait la page sur iPhone. YouTube publie de petites
 * images de chaque video (sa planche de miniatures, 80×45, environ une par seconde) : on n'en garde
 * qu'une grille de 8×5 couleurs. Servies par public/lumieres/, jouees par LumieresApercu.
 *
 *   node tools/trailer-lumieres/prepare.mjs --n 500      preparer (reprend ou il en etait)
 *   node tools/trailer-lumieres/prepare.mjs --fichiers   ecrire public/lumieres/<id>.bin
 *
 * DEPUIS UN PC, jamais un serveur : YouTube refuse les adresses de datacenter. Un trailer a la fois,
 * avec une pause ; au premier « stop » (429, verification), arret net (code 3).
 */
import { mkdirSync, existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";

const L = 8, H = 5;
/** A 4 s, YouTube a demande une verification au bout de 160 (27/12/2026). */
const PAUSE_MS = 15000;
/** Et pas plus que ca par jour. */
const PAR_JOUR = 100;
const DOSSIER = process.env.LUMIERES_DIR || join(homedir(), ".cache", "aniscroll-lumieres");
mkdirSync(DOSSIER, { recursive: true });
const dors = (ms) => new Promise((r) => setTimeout(r, ms));
const option = (n) => { const i = process.argv.indexOf("--" + n); return i < 0 ? null : process.argv[i + 1] ?? ""; };
const UA = { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36", "accept-language": "en-US,en;q=0.9" };
class Stop extends Error {}

const lis = async (url) => {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20000) });
  if (r.status === 429 || r.status === 403 || /\/sorry\//.test(r.url)) throw new Stop(`HTTP ${r.status}`);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r;
};

/** Les bandes-annonces YouTube des animes les plus populaires, puis ceux de la saison. */
async function cherche(n) {
  const vus = new Map();
  const page = async (page, filtre) => {
    const query = `{ Page(page: ${page}, perPage: 50) { media(type: ANIME, isAdult: false, sort: POPULARITY_DESC${filtre}) { trailer { id site } } } }`;
    const r = await fetch("https://graphql.anilist.co", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query }) });
    if (!r.ok) throw new Error(`AniList HTTP ${r.status}`);
    const l = (await r.json()).data.Page.media;
    for (const m of l) if (m.trailer?.site === "youtube" && /^[\w-]{11}$/.test(m.trailer.id)) vus.set(m.trailer.id, 1);
    await dors(2500);
  };
  for (let p = 1; p <= Math.ceil(n / 50); p++) await page(p, "");
  if (n >= 100) for (let p = 1; p <= 2; p++) await page(p, ", status: RELEASING");
  return [...vus.keys()].slice(0, n >= 100 ? undefined : n);
}

/** Les couleurs d'une video : { pas en ms, n images, data } ou null si YouTube n'a pas de planche. */
export async function couleurs(id) {
  const html = await (await lis(`https://www.youtube.com/watch?v=${id}`)).text();
  const m = /"playerStoryboardSpecRenderer":\{"spec":"([^"]+)"/.exec(html);
  if (!m) {
    if (/"status":"LOGIN_REQUIRED"|confirm you.{0,8}re not a bot/i.test(html)) throw new Stop("verification demandee");
    return null;
  }
  const [base, ...niveaux] = JSON.parse(`"${m[1]}"`).split("|");
  // Le plus petit niveau qui avance dans le temps (le premier n'est qu'un resume de 100 images).
  const i = niveaux.findIndex((x) => +x.split("#")[5] > 0);
  if (i < 0) return null;
  const [l, h, n, cols, rangs, pas, nom, sigh] = niveaux[i].split("#").map((x, k) => (k < 6 ? +x : x));
  const sortie = Buffer.alloc(n * L * H * 2);
  for (let f = 0; f * cols * rangs < n; f++) {
    const url = base.replace("$L", i).replace("$N", nom.replace("$M", f)) + `&sigh=${sigh}`;
    const planche = Buffer.from(await (await lis(url)).arrayBuffer());
    const { width, height } = await sharp(planche).metadata();
    for (let k = f * cols * rangs; k < Math.min(n, (f + 1) * cols * rangs); k++) {
      const c = k - f * cols * rangs, x = (c % cols) * l, y = Math.floor(c / cols) * h;
      if (x + l > width || y + h > height) { sortie.copy(sortie, k * L * H * 2, (k - 1) * L * H * 2, k * L * H * 2); continue; }
      const px = await sharp(planche).extract({ left: x, top: y, width: l, height: h }).resize(L, H, { fit: "fill" }).removeAlpha().raw().toBuffer();
      for (let q = 0; q < L * H; q++) sortie.writeUInt16LE(((px[q * 3] >> 3) << 11) | ((px[q * 3 + 1] >> 2) << 5) | (px[q * 3 + 2] >> 3), (k * L * H + q) * 2);
    }
    await dors(400);
  }
  return { pas, n, data: sortie.toString("base64") };
}

async function prepare(n) {
  const ids = await cherche(n);
  const reste = ids.filter((id) => !existsSync(join(DOSSIER, id + ".json")));
  console.log(`${ids.length} bandes-annonces, ${reste.length} a preparer, ${PAR_JOUR} au plus cette fois`);
  let faits = 0, sans = 0, rates = 0;
  for (const id of reste.slice(0, PAR_JOUR)) {
    try {
      const c = await couleurs(id);
      writeFileSync(join(DOSSIER, id + ".json"), JSON.stringify(c ?? { n: 0 }));
      if (c) faits++; else sans++;
      console.log(id, c ? `${c.n} images, une par ${c.pas} ms, ${Math.round(c.data.length / 1024)} Ko` : "pas de planche");
    } catch (e) {
      if (e instanceof Stop) { console.log(`YouTube dit stop (${e.message}) : arret. Relancer demain.`); process.exitCode = 3; break; }
      rates++; console.log(id, "rate :", String(e.message ?? e).slice(0, 120));
    }
    await dors(PAUSE_MS);
  }
  console.log(`fait ${faits}, sans planche ${sans}, rates ${rates}`);
}

/** Un petit fichier par bande-annonce, servi par le CDN : ni base, ni fonction Vercel.
    Deux octets pour le pas (ms), puis 80 par image. */
function ecrisFichiers() {
  const ou = new URL("../../public/lumieres/", import.meta.url);
  mkdirSync(ou, { recursive: true });
  let n = 0, poids = 0;
  for (const f of readdirSync(DOSSIER).filter((x) => x.endsWith(".json"))) {
    const c = JSON.parse(readFileSync(join(DOSSIER, f), "utf8"));
    if (!c.n) continue;
    const pas = Buffer.alloc(2);
    pas.writeUInt16LE(c.pas);
    const b = Buffer.concat([pas, Buffer.from(c.data, "base64")]);
    writeFileSync(new URL(f.replace(".json", ".bin"), ou), b);
    n++; poids += b.length;
  }
  console.log(`${n} fichiers dans public/lumieres, ${(poids / 1e6).toFixed(1)} Mo`);
}

if (option("id")) { const c = await couleurs(option("id")); writeFileSync(join(DOSSIER, option("id") + ".json"), JSON.stringify(c ?? { n: 0 })); console.log(c && { ...c, data: c.data.slice(0, 40) }); }
else if (process.argv.includes("--fichiers")) ecrisFichiers();
else await prepare(+(option("n") || 20));
