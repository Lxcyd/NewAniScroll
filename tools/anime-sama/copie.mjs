#!/usr/bin/env node
/**
 * Copie de ce qu'anime-sama sait, pour les SEULS lecteurs valides (ansembed,
 * famille vidmoly — cf. lib/lecteurs.json et la decision de Luc du 30/10/2026).
 *
 * Pour chaque fiche : l'id AniList qu'elle affiche, ses saisons, et pour chaque
 * saison x langue, quels episodes ont un lien vidmoly — en VERIFIANT que le
 * lien est vivant (embed 200 avec un master.m3u8 = vivant ; 404 = mort).
 *
 * Tout passe par le Worker (anime-sama refuse les IP de datacenter) : aucun
 * appel a Vercel, aucune boucle contre aniscroll.com.
 *
 *   node tools/anime-sama/copie.mjs --mesure=10            echantillon : couts et resultats
 *   node tools/anime-sama/copie.mjs --slugs=frieren,…      fiches donnees
 *   node tools/anime-sama/copie.mjs --toutes [--json=F]    tout le catalogue
 *   node tools/anime-sama/copie.mjs --panneaux=slug/saison1/vf,…  ces panneaux-la seulement
 *   options : --sans-vie (ne pas controler les liens), --concurrence=4,
 *             --ecrire (table Turso `as_panneau`, seulement ce qui change)
 *
 * CONTROLES : trois liens temoins par saison x langue chaque nuit, les autres
 * a tour de role (JOURS_VIE jours, budget --budget-vie par nuit), lentement et
 * en direct — cf. le commentaire de `vie`.
 */
import fs from "node:fs";
import { createHash } from "node:crypto";
import { createClient } from "@libsql/client";
import { cleLien, dureePage, ecrisLiens } from "../sondes/duree.mjs";
import { ouvreDoutes } from "../sondes/credible.mjs";
import { sortSiDejaFait } from "../veille-lecteurs/deja-fait.mjs";

const JOURS_VIE = 14;

const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const [k, v] = a.replace(/^--/, "").split("=");
  return [k, v ?? "1"];
}));
if (args.toutes) await sortSiDejaFait("anime-sama-parite.yml");
/* --panneaux : les episodes du jour (tools/veille-lecteurs/retards.mjs). On ne lit
   que ces saisons x langues ; les autres lignes de la fiche ne sont pas touchees. */
const SEULS = args.panneaux ? new Set(args.panneaux.split(",")) : null;
if (SEULS) args.slugs = [...new Set([...SEULS].map((x) => x.split("/")[0]))].join(",");
const WORKER = process.env.PROXY_BASE || "https://proxy.aniscroll.com";
// Domaine tournant (.to -> .tv le 12/12/2026). Reference officielle : https://anime-sama.pw/
// A changer partout d'un coup : git grep "anime-sama\.tv"
const AS = "https://anime-sama.tv";
const CONC = Number(args.concurrence || 12); // fiches en cours a la fois
// Liens hors temoins controles par nuit (le reste attend son tour).
let budgetVie = Number(args["budget-vie"] || 4000);
const LANGUES = ["vostfr", "vf", "vf1", "vf2"];

const compteur = { requetes: 0, erreurs: 0 };
const dors = (ms) => new Promise((r) => setTimeout(r, ms));

/* UN SEUL PLAFOND pour toute la copie : au plus PARALLELES requetes en vol,
   qu'elles lisent une fiche, une saison ou controlent un lien. Les etages
   (fiches, saisons, liens) lancent tout ce qu'ils ont ; c'est ce plafond qui
   regle le debit. Avant, chaque etage avait son propre « 4 a la fois » et une
   longue serie bloquait son paquet entier : 200 fiches en 19 minutes. */
const PARALLELES = Number(args.paralleles || 24);
let enVol = 0;
const attente = [];
async function jeton() {
  if (enVol < PARALLELES) { enVol++; return; }
  await new Promise((r) => attente.push(r));
}
function rendre() {
  const suivant = attente.shift();
  if (suivant) suivant(); else enVol--;
}

/** Une requete par le Worker. `referer` : anime-sama exige d'etre « sur le site ». */
async function viaWorker(url, referer = `${AS}/`) {
  await jeton();
  try { return await viaWorkerLibre(url, referer); } finally { rendre(); }
}
async function viaWorkerLibre(url, referer) {
  compteur.requetes++;
  const u = `${WORKER}/?url=${encodeURIComponent(url)}&referer=${encodeURIComponent(referer)}`;
  for (let essai = 0; essai < 3; essai++) {
    try {
      const r = await fetch(u, { signal: AbortSignal.timeout(20000) });
      if (r.status === 429 || r.status >= 500) { await dors(2000 * (essai + 1)); continue; }
      // Le corps meme en erreur : le Worker y met le code amont (`upstream`).
      return { status: r.status, texte: await r.text().catch(() => "") };
    } catch {
      await dors(2000 * (essai + 1));
    }
  }
  compteur.erreurs++;
  return { status: 0, texte: "" };
}

/** Execute `fn` sur chaque element, `CONC` a la fois. */
async function parLots(items, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: CONC }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); }
  }));
  return out;
}

/** Toutes les fiches anime (hors scans seuls) du catalogue. */
async function catalogue() {
  const slugs = new Map();
  for (let page = 1; page < 200; page++) {
    const { texte } = await viaWorker(`${AS}/catalogue/?page=${page}`);
    const avant = slugs.size;
    for (const m of texte.matchAll(/data-url="\/catalogue\/([a-z0-9-]+)\/"[\s\S]*?<\/a>/g)) {
      const types = [...m[0].matchAll(/as-badge-anime">([^<]+)</g)].map((x) => x[1]);
      // Le drapeau VF de la carte : sans lui, inutile de sonder vf/vf1/vf2.
      if (types.length) slugs.set(m[1], { types, vf: /alt="VF"/.test(m[0]) });
    }
    if (slugs.size === avant) break;
  }
  return slugs;
}

/** Les domaines de la famille vidmoly, d'apres LEUR table (`nom: "Vidmoly"`). */
function domainesVidmoly(html) {
  const m = html.match(/var lecteursInfos = (\{[\s\S]*?\});/);
  const base = ["ansembed.net", "vidmoly.to", "vidmoly.net", "vidmoly.biz"];
  if (!m) return { domaines: base, depuisLeurTable: false };
  try {
    const t = JSON.parse(m[1]);
    const d = Object.keys(t).filter((k) => /vidmoly/i.test(t[k]?.nom || ""));
    return { domaines: d.length ? d : base, depuisLeurTable: true };
  } catch {
    return { domaines: base, depuisLeurTable: false };
  }
}

/**
 * Ancrage d'une fiche SANS lien AniList (~20 sur 1 400) par son titre.
 * Le 31/10/2026, `cyberpunk-edgerunners-2` n'avait pas de lien : la parite
 * l'ignorait, et la VF de la saison 2 (195539) servait la saison 1 sans que
 * personne ne le voie (meme nombre d'episodes, 10).
 *
 * Un id n'est retenu que si UN SEUL anime AniList porte exactement l'un des
 * titres de la fiche (romaji, anglais, natif ou synonyme, normalises) : deux
 * candidats = pas d'ancre (une saison et son film portent souvent le meme nom).
 */
const normTitre = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^\p{L}\p{N}]+/gu, "");
async function ancrerParTitre(titres, dossiers) {
  const voulus = new Set(titres.map(normTitre).filter(Boolean));
  /* Le FORMAT doit coller : une fiche a saisons ne s'ancre pas sur un film
     (`dreamland`, serie de 2 episodes, tombait sur le film DREAMLAND de 2018). */
  const aSaisons = dossiers.some((d) => /^saison/i.test(d));
  const formatOk = (f) => (aSaisons ? f !== "MOVIE" : f === "MOVIE" || f === "OVA" || f === "SPECIAL" || f === "ONA");
  const candidats = new Set();
  for (const t of titres.slice(0, 4)) {
    const q = `query($s:String){Page(perPage:15){media(search:$s,type:ANIME){id format title{romaji english native} synonyms}}}`;
    let j = null;
    for (let essai = 0; essai < 3 && !j; essai++) {
      const r = await fetch("https://graphql.anilist.co", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: q, variables: { s: t } }), signal: AbortSignal.timeout(20000),
      }).catch(() => null);
      if (!r || r.status === 429) { await dors(20000); continue; }
      j = await r.json().catch(() => null);
    }
    for (const m of j?.data?.Page?.media || []) {
      const noms = [m.title?.romaji, m.title?.english, m.title?.native, ...(m.synonyms || [])].map(normTitre);
      if (noms.some((n) => voulus.has(n)) && formatOk(m.format)) candidats.add(m.id);
    }
    await dors(2500); // AniList : 30 a 90 requetes / minute
  }
  return candidats.size === 1 ? [...candidats][0] : null;
}

/** Fiche : id AniList / MAL et saisons (`panneauAnime("Saison 1", "saison1/vostfr")`). */
async function fiche(slug) {
  const { status, texte } = await viaWorker(`${AS}/catalogue/${slug}/`);
  if (status !== 200) return { slug, erreur: `fiche ${status}` };
  const sansCommentaires = texte.replace(/\/\*[\s\S]*?\*\//g, "").replace(/<!--[\s\S]*?-->/g, "");
  const saisons = [...sansCommentaires.matchAll(/panneauAnime\s*\(\s*"([^"]+)"\s*,\s*"([^"]+)"\s*\)/g)]
    .map((m) => ({ libelle: m[1], dossier: m[2].split("/")[0] }))
    .filter((s) => s.libelle !== "nom" && /^(saison|film|oav|special|kai)/i.test(s.dossier));
  const vus = new Set();
  const lienAnilist = Number(texte.match(/anilist\.co\/anime\/(\d+)/)?.[1]) || null;
  // Le titre et ses variantes : l'ancrage de secours quand la fiche n'a pas de lien AniList.
  const decode = (s) => s.replace(/&amp;/g, "&").replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').trim();
  const titres = [
    texte.match(/id="titreOeuvre"[^>]*>([^<]+)/)?.[1],
    ...(texte.match(/id="titreAlter"[^>]*>([^<]+)/)?.[1] || "").split(","),
  ].filter(Boolean).map(decode).filter((t) => t.length >= 3);
  const dossiers = saisons.map((s) => s.dossier);
  return {
    slug,
    anilist: lienAnilist || (titres.length && dossiers.length ? await ancrerParTitre(titres, dossiers) : null),
    ancreParTitre: !lienAnilist,
    mal: Number(texte.match(/myanimelist\.net\/anime\/(\d+)/)?.[1]) || null,
    saisons: saisons.filter((s) => !vus.has(s.dossier) && vus.add(s.dossier)),
  };
}

/* Format du 12/11/2026 : episodes.js repond 404, les listes sont DANS la page
   du panneau, en reperes « lien:<n> » ; epsMeta donne l'hote de chaque repere
   (et un 2e element = video supprimee chez l'hote), epsJeton (24 h) ouvre
   /api/lien.php?j=&l=<n> qui rend l'adresse reelle. Cf. parseAnimeSamaPanel
   dans pages/api/v2/source/index.js.
   Un repere devient la pseudo-adresse STABLE `https://<hote>/aslien/<n>` (sans
   le jeton, qui change chaque jour) : c'est la cle des etats connus, et seule
   une adresse a CONTROLER coute un appel a lien.php (cf. vieUneFois). */
const ASLIEN = /^https:\/\/[^/]+\/aslien\/(\d+)$/;
const aslien = new Map(); // pseudo-adresse -> { jeton, supprimee }
/* L'adresse reelle d'un repere ne change pas : apprise une fois, elle est
   gardee en base (4e element de chaque lien, cf. ecrire) et plus jamais
   redemandee. Et lien.php passe par le WORKER, dont le quota (100 000/jour)
   est celui de la prod : le 13/11/2026, le premier passage (aucune adresse
   connue, ~3 000 controles par machine x 20) l'a vide — 429 « 1027 » pour
   tout le site jusqu'a minuit UTC. D'ou le plafond par machine. */
const reels = new Map(); // pseudo-adresse -> adresse reelle
let budgetLien = Number(args["budget-lien"] || 150);

function listesDe(texte) {
  return [...texte.matchAll(/var\s+(eps\d+)\s*=\s*\[([\s\S]*?)\];/g)].map((m) => ({
    liste: m[1],
    liens: [...m[2].matchAll(/['"]([^'"]*)['"]/g)].map((x) => x[1].trim()),
  }));
}

/** Les listes `epsN` d'un panneau, ou null si le panneau n'existe pas. */
async function panneau(slug, dossier, langue) {
  const ref = `${AS}/catalogue/${slug}/${dossier}/${langue}/`;
  const page = await viaWorker(ref, ref);
  if (page.status === 200 && /var\s+eps\d+/.test(page.texte)) {
    let meta = {};
    try { meta = JSON.parse(page.texte.match(/var\s+epsMeta\s*=\s*(\{[\s\S]*?\})\s*;/)?.[1] || "{}"); } catch { meta = {}; }
    const jeton = page.texte.match(/var\s+epsJeton\s*=\s*"([^"]+)"/)?.[1] || "";
    return listesDe(page.texte).map((l) => ({
      liste: l.liste,
      liens: l.liens.map((u) => {
        if (!u.startsWith("lien:")) return u;
        const n = u.slice(5), m = meta[n];
        if (!Array.isArray(m) || !m[0]) return "";
        const pseudo = `https://${m[0]}/aslien/${n}`;
        aslien.set(pseudo, { jeton, supprimee: Boolean(m[1]) });
        return pseudo;
      }),
    }));
  }
  // Ancien format (ou page sans listes) : episodes.js.
  const { status, texte } = await viaWorker(`${ref}episodes.js`, ref);
  if (status !== 200) return page.status === 200 && /panneauAnime|epsJeton/.test(page.texte) ? [] : null;
  /* 200 sans aucune liste (« // // // ») : le panneau existe mais est VIDE.
     On le distingue d'une erreur : l'alignement a besoin de sa place. */
  if (!/var\s+eps\d+/.test(texte)) return [];
  return listesDe(texte);
}

/** Pseudo-adresse « aslien » -> l'adresse reelle (null = pas de reponse exploitable). */
async function adresseReelle(pseudo) {
  const n = pseudo.match(ASLIEN)?.[1];
  const info = aslien.get(pseudo);
  if (!n || !info?.jeton) return null;
  const { status, texte } = await viaWorker(`${AS}/api/lien.php?j=${info.jeton}&l=${n}`);
  if (status !== 200) return null;
  try { const u = JSON.parse(texte)?.u; return typeof u === "string" && /^https?:\/\//.test(u) ? u : null; } catch { return null; }
}

/** Vivant / mort / inconnu. Un parametre du jour contourne le cache 24 h du Worker. */
/* ── Controle d'un lien : LENT, DIRECT, et « mort » seulement sur un 404 ──────
   Lecon du 30/10/2026 : a 24 controles en parallele par le Worker, ansembed a
   refuse (403 puis 503) — et le Worker rend tout refus 401/403/404/410 en
   « 410 », que la premiere version lisait « mort ». 820 liens vivants sont
   ainsi sortis morts sur un echantillon de 5 fiches. Desormais :
     - au plus VIE_PARALLELES controles a la fois, VIE_ECART_MS entre deux ;
     - en DIRECT d'abord (le visiteur aussi va chercher ansembed en direct) ;
     - « mort » = 404 direct confirme deux fois, ou `upstream: 404` du Worker ;
     - tout refus (403, 429, 5xx, reseau) = « inconnu », recontrole plus tard ;
     - trois refus de suite = pause generale d'une minute. */
const VIE_PARALLELES = Number(args["vie-paralleles"] || 3);
const VIE_ECART_MS = Number(args["vie-ecart"] || 300);
const UA_NAV = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";
let vieEnVol = 0, prochainDepart = 0, refusDeSuite = 0, pauseJusqua = 0;
const vieAttente = [];
async function vieJeton() {
  if (vieEnVol < VIE_PARALLELES) vieEnVol++;
  else await new Promise((r) => vieAttente.push(r));
  // Espacement global des departs, et pause apres des refus en serie.
  const depart = Math.max(Date.now(), prochainDepart, pauseJusqua);
  prochainDepart = depart + VIE_ECART_MS;
  if (depart > Date.now()) await dors(depart - Date.now());
}
function vieRendre() {
  const s = vieAttente.shift();
  if (s) s(); else vieEnVol--;
}
async function direct(url) {
  compteur.requetes++;
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA_NAV, Referer: `${AS}/` }, signal: AbortSignal.timeout(15000) });
    return { status: r.status, texte: r.ok ? await r.text() : "" };
  } catch {
    return { status: 0, texte: "" };
  }
}
const flux = (t) => /master\.m3u8|sources\s*:/.test(t);
/* La page lue pour savoir si le lien vit porte aussi la duree de la video
   (19/12/2026) : relevee au passage, reliee aux episodes par
   tools/sondes/durees-copies.mjs. */
const dureesLues = new Map();
const noteDuree = (url, html) => { const s = dureePage(html); if (s) dureesLues.set(cleLien(url), s); };

/* ── Le TEMOIN : un 404 n'est une mort que si un lien vivant repond encore ──
   Lecon du 30/10/2026 (bis) : apres la rafale, ansembed a BLOQUE l'IP du PC et
   celle du Worker — sans refuser : il rend sa page « This video not found! »
   en 404, octet pour octet celle d'un fichier supprime. Un vrai Chrome depuis
   le PC aussi ; vu d'ailleurs (r.jina.ai), les memes liens jouaient. Toute la
   copie serait sortie morte.
   Donc : un lien temoin connu vivant est recontrole (par le meme chemin) avant
   d'accepter chaque mort. Temoin introuvable lui aussi = BLOQUE : plus aucun
   controle, et l'etat deja connu de chaque lien est garde tel quel. */
const TEMOINS_DEFAUT = ["https://ansembed.net/embed-ejbsz9lxez75.html", "https://ansembed.net/embed-ze0dv8b88jpo.html"]; // Frieren 1, One Piece 1 (vostfr)
let temoin = null, bloque = false;
const temoinCache = { direct: [0, false], worker: [0, false] };
async function temoinVivant(chemin) {
  const [quand, ok] = temoinCache[chemin];
  if (Date.now() - quand < 20000) return ok;
  const r = chemin === "direct" ? await direct(temoin) : await viaWorker(temoin);
  const vivant = r.status === 200 && flux(r.texte);
  temoinCache[chemin] = [Date.now(), vivant];
  return vivant;
}
async function choisirTemoin(candidats) {
  for (const u of candidats) {
    const r = await direct(u);
    if (r.status === 200 && flux(r.texte)) { temoin = u; return true; }
  }
  return false;
}
/* Un blocage d'ansembed dure ~3 minutes (mesure du 30/10). On ATTEND qu'il se
   leve — temoin reteste chaque minute — puis on reprend, au plus ATTENTE_MAX
   minutes cumulees ; au-dela, on arrete les controles (etats connus gardes). */
const ATTENTE_MAX = Number(args["attente-max"] || 45) * 60000;
let attenteTotale = 0, deblocage = null, nbBlocages = 0;
async function attendreDeblocage() {
  if (bloque) return false;
  deblocage ||= (async () => {
    nbBlocages++;
    console.error(`pause : ansembed bloque (blocage ${nbBlocages}), attente du temoin…`);
    while (attenteTotale < ATTENTE_MAX) {
      await dors(60000); attenteTotale += 60000;
      temoinCache.direct = [0, false];
      if (await temoinVivant("direct")) { console.error(`reprise apres ${Math.round(attenteTotale / 60000)} min d'attente cumulee`); return true; }
    }
    console.error(`BLOQUE : ${ATTENTE_MAX / 60000} min d'attente sans deblocage — controles arretes, etats connus gardes`);
    bloque = true;
    return false;
  })().finally(() => { deblocage = null; });
  return deblocage;
}
async function mortConfirmee(chemin) {
  if (await temoinVivant(chemin)) return true;
  // Le Worker seul bloque : ce lien reste inconnu, les controles directs continuent.
  if (chemin === "worker") return false;
  return null; // bloque : a recontroler apres le deblocage
}

async function vie(url) {
  for (;;) {
    if (bloque) return "inconnu:bloque";
    if (deblocage) await deblocage;
    const r = await vieUneFois(url);
    if (r !== "bloque") return r;
    if (!(await attendreDeblocage())) return "inconnu:bloque";
  }
}
async function vieUneFois(pseudoOuUrl) {
  /* Format du 12/11 : anime-sama marque lui-meme la video supprimee chez
     l'hote (son lecteur l'affiche « morte ») ; sinon l'adresse se demande a
     lien.php, une seule fois, et seulement pour un lien a controler. */
  let urlBrut = pseudoOuUrl;
  if (ASLIEN.test(pseudoOuUrl)) {
    if (aslien.get(pseudoOuUrl)?.supprimee) return "mort";
    urlBrut = reels.get(pseudoOuUrl);
    if (!urlBrut) {
      if (budgetLien <= 0) return "inconnu:budget-lien";
      budgetLien--;
      urlBrut = await adresseReelle(pseudoOuUrl);
      if (!urlBrut) return "inconnu:lien";
      reels.set(pseudoOuUrl, urlBrut);
    }
  }
  /* Un embed vidmoly.to/.net/.biz se controle sur le miroir ansembed, meme
     slug : c'est la que le site le rejoue (lib/clientVidmoly.js), et vidmoly.to
     rend une page « Loading... » de verification ou ne repond pas (Mekakucity
     Actors, 30/10). */
  const url = urlBrut.replace(/^https?:\/\/(www\.)?vidmoly\.(to|net|biz)\//, "https://ansembed.net/");
  await vieJeton();
  try {
    if (bloque) return "inconnu:bloque";
    let r = await direct(url);
    if (r.status === 200 && flux(r.texte)) { noteDuree(url, r.texte); return "vivant"; }
    // Encore en cours d'encodage chez eux (Shugo Chara, 30/10) : ni jouable, ni mort.
    if (r.status === 200 && /<title>\s*Video Processing/i.test(r.texte)) return "traitement";
    if (r.status === 404) {
      await dors(2000);
      r = await direct(url);
      if (r.status === 404) return (await mortConfirmee("direct")) ? "mort" : "bloque";
      if (r.status === 200 && flux(r.texte)) { noteDuree(url, r.texte); return "vivant"; }
    }
    /* Toute autre reponse (delai depasse, 403, 429, 5xx) : la mesure du 30/10
       montre qu'ansembed RALENTIT puis se tait apres ~150 requetes par IP en
       quelques minutes. Temoin muet aussi = blocage : pause, puis ce lien est
       recontrole. Temoin vivant = ce lien seul repond mal : inconnu. (Plus de
       repli par le Worker : il se fait bloquer pareil, et c'est le navigateur
       du visiteur, en direct, qui compte.) */
    temoinCache.direct = [0, false];
    if (!(await temoinVivant("direct"))) return "bloque";
    return `inconnu:${r.status}`;
  } finally {
    vieRendre();
  }
}

async function copierFiche(slug, domaines, carte = null, connus = new Map()) {
  const f = await fiche(slug);
  if (f.erreur) return f;
  const estVidmoly = (u) => { try { return domaines.includes(new URL(u).hostname.replace(/^www\./, "")); } catch { return false; } };
  f.panneaux = [];
  const langues = carte && !carte.vf ? ["vostfr"] : LANGUES;
  // Toutes les saisons x langues en parallele (le plafond global regle le debit).
  const combinaisons = f.saisons.flatMap((s) => langues.map((langue) => ({ s, langue })))
    .filter(({ s, langue }) => !SEULS || SEULS.has(`${slug}/${s.dossier}/${langue}`));
  const lus = await Promise.all(combinaisons.map(({ s, langue }) => panneau(slug, s.dossier, langue)));
  const videsParSaison = new Map();
  combinaisons.forEach(({ s, langue }, k) => {
    const listes = lus[k];
    if (!listes) return;
    if (!listes.length) { videsParSaison.set(s.dossier, s); return; }
    const nbEp = Math.max(...listes.map((l) => l.liens.length));
    const episodes = [];
    for (let i = 0; i < nbEp; i++) {
      const liens = listes.map((l) => l.liens[i]).filter((u) => u && estVidmoly(u));
      // Sendvid (rallume le 01/11/2026) : garde A PART, jamais melange aux liens
      // vidmoly que la parite lit. Presence seule, pas de controle de vie.
      const sendvid = listes.map((l) => l.liens[i]).find((u) => u && /sendvid\.com\//.test(u)) || null;
      episodes.push({ ep: i + 1, liens, sendvid });
    }
    f.panneaux.push({ dossier: s.dossier, libelle: s.libelle, langue, nbEp, episodes });
  });
  /* Saison affichee par la fiche mais vide dans TOUTES les langues lues
     (Diabolik Lovers saison1, 31/10/2026) : une ligne a 0 episode, pour que
     l'alignement sache qu'une saison tient cette place. */
  for (const [dossier, s] of videsParSaison) {
    if (SEULS) break; // toutes les langues n'ont pas ete lues : rien a conclure
    if (!f.panneaux.some((p) => p.dossier === dossier)) {
      f.panneaux.push({ dossier, libelle: s.libelle, langue: "vostfr", nbEp: 0, episodes: [] });
    }
  }
  if (!args["sans-vie"]) {
    /* QUOI CONTROLER CETTE NUIT.
       - Trois TEMOINS par saison x langue (premier, milieu, dernier episode
         qui a un lien) : recontroles s'ils ont plus de deux jours. Ils suffisent a
         dire « cette saison a un lien vivant », ce que la parite demande.
       - Les autres liens : a tour de role, s'ils ont plus de JOURS_VIE jours,
         dans la limite du BUDGET de la nuit — tout est revu en ~2 semaines.
       Un lien jamais controle reste « non-controle », jamais « mort ». */
    const maintenant0 = Date.now();
    const aControler = [];
    for (const p of f.panneaux) {
      const avecLien = p.episodes.filter((e) => e.liens.length);
      const temoins = new Set([avecLien[0], avecLien[Math.floor(avecLien.length / 2)], avecLien.at(-1)].filter(Boolean));
      for (const e of avecLien) {
        for (const u of e.liens) {
          const c = connus.get(u);
          const age = c ? maintenant0 - c.vu : Infinity;
          const sur = c && (c.etat === "vivant" || c.etat === "mort");
          const temoin = temoins.has(e) && u === e.liens[0];
          const doute = dLiens?.aRevoir(u);
          const aRevoir = doute || (temoin ? age > 2 * 864e5 || !sur : age > JOURS_VIE * 864e5 || !sur);
          if (aRevoir && (temoin || doute || budgetVie > 0)) {
            if (!temoin && !doute) budgetVie--;
            aControler.push({ e, u });
          } else {
            (e.etats ||= {})[u] = c?.etat || "non-controle";
            (e.vus ||= {})[u] = c?.vu || 0;
          }
        }
      }
    }
    const etats = await Promise.all(aControler.map(({ u }) => vie(u)));
    const maintenant = Date.now();
    aControler.forEach(({ e, u }, k) => {
      /* Pas de reponse exploitable : on garde ce qu'on savait (etat ET date,
         pour qu'il soit recontrole au prochain passage). L'inconnu n'efface rien. */
      const c = connus.get(u);
      if (String(etats[k]).startsWith("inconnu") && c) {
        (e.etats ||= {})[u] = c.etat;
        (e.vus ||= {})[u] = c.vu;
        return;
      }
      /* Il etait vivant : une premiere mort, ou une vague de morts, ne change rien (credible.mjs). */
      if (c?.etat === "vivant" && dLiens) {
        if (etats[k] === "vivant") dLiens.marche(u);
        else if (etats[k] === "mort" && !dLiens.chute(u, slug)) {
          (e.etats ||= {})[u] = c.etat;
          (e.vus ||= {})[u] = c.vu;
          return;
        }
      }
      (e.etats ||= {})[u] = etats[k];
      (e.vus ||= {})[u] = maintenant;
    });
  }
  return f;
}

/* ── Base (Turso) ────────────────────────────────────────────────────────── */
function env(nom) {
  if (process.env[nom]) return process.env[nom];
  try {
    const l = fs.readFileSync(new URL("../../.env", import.meta.url), "utf8").split(/\r?\n/).find((x) => x.startsWith(`${nom}=`));
    return l ? l.slice(nom.length + 1).replace(/^"|"$/g, "") : undefined;
  } catch { return undefined; }
}
const db = args.ecrire ? createClient({ url: env("TURSO_DATABASE_URL"), authToken: env("TURSO_AUTH_TOKEN") }) : null;
const SCHEMA = `CREATE TABLE IF NOT EXISTS as_panneau (
  slug TEXT NOT NULL, dossier TEXT NOT NULL, langue TEXT NOT NULL,
  libelle TEXT, anilist_fiche INTEGER, nb_ep INTEGER NOT NULL,
  nb_vivants INTEGER NOT NULL, nb_morts INTEGER NOT NULL,
  liens TEXT NOT NULL,          -- {"ep":[[url, etat, vu_ms], …]}
  empreinte TEXT NOT NULL, maj_le INTEGER NOT NULL,
  PRIMARY KEY (slug, dossier, langue))`;

/** L'etat connu de chaque lien (url -> {etat, vu}) et l'empreinte de chaque panneau. */
async function lireConnus() {
  const liens = new Map(), empreintes = new Map(), vivantsAvant = new Map();
  if (!db) return { liens, empreintes, vivantsAvant };
  await db.execute(SCHEMA);
  await db.execute("ALTER TABLE as_panneau ADD COLUMN sendvid TEXT").catch(() => {}); // {ep: url}, 01/11/2026
  const r = await db.execute("SELECT slug, dossier, langue, liens, empreinte, nb_vivants FROM as_panneau");
  for (const x of r.rows) {
    empreintes.set(`${x.slug}/${x.dossier}/${x.langue}`, x.empreinte);
    vivantsAvant.set(`${x.slug}/${x.dossier}/${x.langue}`, Number(x.nb_vivants || 0));
    try {
      for (const lst of Object.values(JSON.parse(x.liens))) {
        for (const [u, etat, vu, reel] of lst) {
          liens.set(u, { etat, vu });
          if (reel) reels.set(u, reel);
        }
      }
    } catch { /* ligne illisible : tout sera recontrole */ }
  }
  return { liens, empreintes, vivantsAvant };
}

/* Ce qui a bouge depuis le passage precedent, pour le recap. */
const changements = { nouveaux: [], perdus: [], revenus: [], plus: 0, moins: 0 };
function noterChangement(cle, avant, apres) {
  if (avant === undefined) { if (apres) changements.nouveaux.push(`${cle} (${apres} ep.)`); return; }
  if (avant > 0 && apres === 0) changements.perdus.push(`${cle} (${avant} ep. avant)`);
  else if (avant === 0 && apres > 0) changements.revenus.push(`${cle} (${apres} ep.)`);
  if (apres > avant) changements.plus += apres - avant; else changements.moins += avant - apres;
}

/** Une ligne par panneau ; n'ecrit que si le CONTENU a change (empreinte sans les dates). */
async function ecrire(fiches, empreintes, vivantsAvant) {
  if (!db) return 0;
  await ecrisLiens(db, dureesLues);
  const ops = [];
  for (const f of fiches) {
    for (const p of f.panneaux || []) {
      const liens = {};
      let vivants = 0, morts = 0;
      for (const e of p.episodes) {
        if (!e.liens.length) continue;
        // 4e element : l'adresse reelle d'un repere « aslien », si on la connait.
        liens[e.ep] = e.liens.map((u) => (reels.has(u)
          ? [u, e.etats?.[u] || "inconnu", e.vus?.[u] || 0, reels.get(u)]
          : [u, e.etats?.[u] || "inconnu", e.vus?.[u] || 0]));
        if (e.liens.some((u) => e.etats?.[u] === "vivant")) vivants++;
        else if (e.liens.every((u) => e.etats?.[u] === "mort")) morts++;
      }
      const sendvid = Object.fromEntries(p.episodes.filter((e) => e.sendvid).map((e) => [e.ep, e.sendvid]));
      const aSendvid = Object.keys(sendvid).length > 0;
      // Sendvid n'entre dans l'empreinte que s'il y en a : les panneaux sans lui gardent la leur.
      const contenu = JSON.stringify([f.anilist, p.libelle, p.nbEp, Object.entries(liens).map(([ep, l]) => [ep, l.map((x) => [x[0], x[1]])]), ...(aSendvid ? [sendvid] : [])]);
      const empreinte = createHash("sha1").update(contenu).digest("hex").slice(0, 16);
      const cle = `${f.slug}/${p.dossier}/${p.langue}`;
      /* Une page lue vide, ou amputee de plus de la moitie, ne remplace pas une ligne qui avait
         des lecteurs : c'est leur format ou leur adresse qui change (25/12/2026). */
      const vAvant = vivantsAvant.get(cle) || 0;
      if (vAvant && dPanneaux) {
        if (Object.keys(liens).length * 2 >= vAvant) dPanneaux.marche(cle);
        else if (!dPanneaux.chute(cle, f.slug)) continue;
      }
      /* Meme contenu ET aucun lien recontrole pendant ce passage : rien a
         ecrire. Un lien recontrole doit l'etre, sinon sa date de controle ne
         bougerait jamais et la rotation le reverifierait chaque nuit. */
      if (empreintes.get(cle) === empreinte && !Object.values(liens).flat().some((x) => x[2] >= DEBUT)) continue;
      if (empreintes.get(cle) !== empreinte) noterChangement(cle, vivantsAvant.get(cle), vivants);
      ops.push({
        sql: `INSERT INTO as_panneau (slug, dossier, langue, libelle, anilist_fiche, nb_ep, nb_vivants, nb_morts, liens, empreinte, maj_le, sendvid)
              VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
              ON CONFLICT(slug, dossier, langue) DO UPDATE SET libelle=excluded.libelle, anilist_fiche=excluded.anilist_fiche,
                nb_ep=excluded.nb_ep, nb_vivants=excluded.nb_vivants, nb_morts=excluded.nb_morts, liens=excluded.liens,
                empreinte=excluded.empreinte, maj_le=excluded.maj_le, sendvid=excluded.sendvid`,
        args: [f.slug, p.dossier, p.langue, p.libelle, f.anilist, p.nbEp, vivants, morts, JSON.stringify(liens), empreinte, Date.now(), aSendvid ? JSON.stringify(sendvid) : null],
      });
    }
  }
  for (let i = 0; i < ops.length; i += 100) await db.batch(ops.slice(i, i + 100), "write");
  return ops.length;
}

/* ── Programme ───────────────────────────────────────────────────────────── */
const t0 = Date.now();
const DEBUT = t0;
const connus = await lireConnus();
/* Ce qui marchait et ne marche plus passe par la (tools/sondes/credible.mjs). */
const dLiens = db && (await ouvreDoutes(db, "copie-ansembed"));
const dPanneaux = db && (await ouvreDoutes(db, "pages-anime-sama"));
// La table des lecteurs vit sur les pages d'episodes : on la lit sur une saison connue.
const { texte: pageRef } = await viaWorker(`${AS}/catalogue/frieren/saison1/vostfr/`);
const { domaines, depuisLeurTable } = domainesVidmoly(pageRef);
console.log(`famille vidmoly (${depuisLeurTable ? "leur table" : "liste par defaut"}) : ${domaines.join(", ")}`);

if (!args["sans-vie"] && !args["sendvid-seul"]) {
  // Temoins : des liens que la copie precedente a vus vivants, puis les defauts.
  const vivantsConnus = [...connus.liens].filter(([, c]) => c.etat === "vivant").sort((a, b) => b[1].vu - a[1].vu).slice(0, 4).map(([u]) => u);
  if (await choisirTemoin([...TEMOINS_DEFAUT, ...vivantsConnus])) console.log(`temoin : ${temoin}`);
  else {
    temoin = TEMOINS_DEFAUT[0];
    if (await attendreDeblocage()) console.log(`temoin : ${temoin} (apres attente)`);
    else console.error("BLOQUE : aucun temoin ne repond — copie des liens SANS controle, etats connus gardes");
  }
}

let slugs;
let cat = new Map();
if (args.slugs) slugs = args.slugs.split(",");
else {
  cat = await catalogue();
  console.log(`catalogue : ${cat.size} fiches anime (${compteur.requetes} requetes)`);
  /* Contrat avec leur site : un catalogue presque vide veut dire que la page a
     change de forme, pas qu'anime-sama a tout retire. On s'arrete sans rien
     ecrire, et le code de sortie le signale. */
  if (cat.size < 500) {
    console.error(`CONTRAT ROMPU : ${cat.size} fiches lues (attendu > 1 500) — rien n'est ecrit`);
    process.exit(3);
  }
  slugs = [...cat.keys()];
  /* --tranche=i/N : une machine par tranche, chacune avec SA propre IP (ansembed
     limite le debit par adresse). Decoupe par empreinte du slug, stable d'une
     machine a l'autre : chaque fiche — donc chaque ligne — a un seul ecrivain. */
  if (args.tranche) {
    const [i, n] = args.tranche.split("/").map(Number);
    slugs = slugs.filter((s) => createHash("sha1").update(s).digest().readUInt32BE(0) % n === i);
    console.log(`tranche ${i}/${n} : ${slugs.length} fiches`);
  }
  if (args.mesure) slugs = slugs.sort(() => Math.random() - 0.5).slice(0, Number(args.mesure));
}

/* --sendvid-seul --ecrire : remplit la colonne `sendvid` des panneaux deja
   copies, sans rien controler ni toucher aux liens vidmoly et a leurs etats.
   Pose le 01/11/2026 pour ne pas attendre la copie de la nuit. */
if (args["sendvid-seul"]) {
  let maj = 0, avec = 0;
  await parLots(slugs, async (slug) => {
    const f = await fiche(slug);
    if (f.erreur) return;
    for (const s of f.saisons) for (const langue of (cat.get(slug) && !cat.get(slug).vf ? ["vostfr"] : LANGUES)) {
      const listes = await panneau(slug, s.dossier, langue);
      if (!listes?.length) continue;
      const nbEp = Math.max(...listes.map((l) => l.liens.length));
      const sv = {};
      for (let i = 0; i < nbEp; i++) { const u = listes.map((l) => l.liens[i]).find((x) => x && /sendvid\.com\//.test(x)); if (u) sv[i + 1] = u; }
      if (!Object.keys(sv).length) continue;
      avec++;
      if (db) { await db.execute({ sql: "UPDATE as_panneau SET sendvid = ? WHERE slug = ? AND dossier = ? AND langue = ?", args: [JSON.stringify(sv), slug, s.dossier, langue] }); maj++; }
    }
  });
  console.log(`sendvid : ${avec} panneau(x) avec sendvid, ${maj} ligne(s) mise(s) a jour, ${compteur.requetes} requetes Worker`);
  process.exit(0);
}

const bilan = { fiches: 0, erreurs: 0, nonControles: 0, sansAnilist: 0, panneaux: 0, episodes: 0, avecVidmoly: 0, liens: 0, vivants: 0, morts: 0, traitement: 0, inconnus: 0 };
const toutes = [];
let ecrites = 0, avecId = 0, lisibles = 0;
/* EN CONTINU : CONC fiches en cours a tout moment, chacune ecrite des qu'elle
   est finie. Une longue serie n'arrete plus les autres. */
async function traiter(slug) {
  const f = await copierFiche(slug, domaines, cat.get(slug), connus.liens);
  bilan.fiches++;
  if (f.erreur) { bilan.erreurs++; console.log(`  ${f.slug} : ${f.erreur}`); return; }
  lisibles++;
  if (f.anilist) avecId++; else bilan.sansAnilist++;
  /* Contrat : passe 30 fiches lisibles, une majorite sans id AniList veut
     dire que leur format de fiche a change. On s'arrete. */
  if (lisibles >= 30 && avecId < lisibles / 2) {
    console.error("CONTRAT ROMPU : moins de la moitie des fiches portent un id AniList — arret");
    process.exit(3);
  }
  for (const pn of f.panneaux || []) {
    bilan.panneaux++;
    bilan.episodes += pn.nbEp;
    for (const e of pn.episodes) {
      if (e.liens.length) bilan.avecVidmoly++;
      for (const u of e.liens) {
        bilan.liens++;
        const st = e.etats?.[u];
        if (st === "vivant") bilan.vivants++; else if (st === "mort") bilan.morts++; else if (st === "non-controle") bilan.nonControles++;
        else if (st === "traitement") bilan.traitement++; else if (st) bilan.inconnus++;
      }
    }
  }
  if (slugs.length <= 20) {
    const resume = (f.panneaux || []).map((pn) => {
      const v = pn.episodes.filter((e) => Object.values(e.etats || {}).includes("vivant")).length;
      return `${pn.dossier}/${pn.langue} ${v}/${pn.nbEp}`;
    }).join(" · ");
    console.log(`  ${f.slug} (AniList ${f.anilist ?? "?"}) : ${resume || "aucun panneau"}`);
  }
  // En deux temps : `ecrites += await …` lit `ecrites` AVANT l'attente et perd
  // les ecritures des fiches finies entre-temps (1 487 comptees pour 3 167).
  if (db) { const n = await ecrire([f], connus.empreintes, connus.vivantsAvant); ecrites += n; }
  if (args.json) toutes.push(f);
  if (slugs.length > 20 && bilan.fiches % 50 === 0) {
    const s = Math.round((Date.now() - t0) / 1000);
    const reste = Math.round((s / bilan.fiches) * (slugs.length - bilan.fiches) / 60);
    console.log(`[${bilan.fiches}/${slugs.length}] liens ${bilan.vivants} vivants, ${bilan.morts} morts, ${bilan.inconnus} inconnus · ${ecrites} ligne(s) ecrite(s) · ${Math.round(s / 60)} min, reste ~${reste} min`);
  }
}
await parLots(slugs, traiter);
const doutes = dLiens ? [await dLiens.ferme(), await dPanneaux.ferme()] : [];
const duree = Math.round((Date.now() - t0) / 1000);
console.log(`
bilan ${JSON.stringify(bilan)}`);
console.log(`requetes Worker : ${compteur.requetes} (erreurs ${compteur.erreurs}) en ${duree} s`);
if (args.json) fs.writeFileSync(args.json, JSON.stringify({ le: new Date().toISOString(), domaines, fiches: toutes }, null, 1));
if (db) console.log(`as_panneau : ${ecrites} ligne(s) ecrite(s)`);

/* ── Recap lisible (console, et --md=F : le resume du job GitHub) ─────────── */
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)} %` : "—");
const liste = (titre, l) => (l.length ? [`**${titre} (${l.length})**`, ...l.slice(0, 25).map((x) => `- ${x}`), ...(l.length > 25 ? [`- … et ${l.length - 25} autres`] : []), ""] : []);
const recap = [
  `## Copie anime-sama — ${new Date().toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}`, "",
  ...(bloque ? ["> ⚠️ **Controles suspendus** : ansembed repond « introuvable » meme au lien temoin — notre adresse est bloquee, pas les videos. Les liens sont copies, leur etat d'avant est garde.", ""] : []),
  ...(nbBlocages ? [`Ansembed a bloque ${nbBlocages} fois ; ${Math.round(attenteTotale / 60000)} min d'attente au total.`, ""] : []),
  `Duree ${Math.round(duree / 60)} min${args.tranche ? ` (tranche ${args.tranche})` : ""} · ${bilan.fiches} fiches lues (${bilan.erreurs} en erreur, ${bilan.sansAnilist} sans id AniList) · ${compteur.requetes} requetes Worker`, "",
  "| | |", "| --- | --: |",
  `| Saisons × langue | ${bilan.panneaux} |`,
  `| Episodes avec un lien vidmoly | ${bilan.avecVidmoly} / ${bilan.episodes} |`,
  `| Liens vivants | ${bilan.vivants} (${pct(bilan.vivants, bilan.liens)}) |`,
  `| Liens morts (404 confirme) | ${bilan.morts} (${pct(bilan.morts, bilan.liens)}) |`,
  `| Liens en traitement chez eux (pas encore jouables) | ${bilan.traitement} |`,
  `| Liens inconnus (refus, a revoir) | ${bilan.inconnus} |`,
  `| Liens pas controles cette nuit | ${bilan.nonControles} |`,
  `| Lignes ecrites | ${ecrites} |`,
  ...doutes.map((d, i) => `| ${["Liens", "Panneaux"][i]} en doute, gardes (retires apres un second echec) | ${d.chutes}${d.suspect ? " — SUSPECT, rien retire" : ""} (${d.retires}) |`), "",
  ...(db ? [
    `Depuis le passage precedent : +${changements.plus} episode(s) jouable(s), −${changements.moins}.`, "",
    ...liste("Nouvelles saisons jouables", changements.nouveaux),
    ...liste("Saisons qui n'ont plus aucun lien vivant", changements.perdus),
    ...liste("Saisons revenues", changements.revenus),
  ] : []),
].join("\n");
console.log(`\n${recap}`);
if (args.md) fs.appendFileSync(args.md, `${recap}\n`);
// Code 4 = bloque par ansembed : le job echoue, GitHub previent par courriel.
if (bloque) process.exit(4);
