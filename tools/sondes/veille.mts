/**
 * VEILLE DES LECTEURS, v2 (16/12/2026) — remplit `ep_hosts` pour TOUT le
 * catalogue, sur les machines GitHub, sans aucun appel au site.
 *
 *   npx tsx tools/sondes/veille.mts [--tranche=0/4] [--minutes=110] [--max=3000]
 *        [--dry] [--ids=21,154587] [--bilan=fichier.json]
 *
 * POURQUOI. La v1 (tools/veille-lecteurs/veille.mjs) ne reprenait que les
 * episodes deja vus par un visiteur (238 au 16/12) et payait chaque sonde d'une
 * invocation Vercel. La lecture instantanee depend de ce que la base sait : ici
 * on parcourt le catalogue par popularite, et chaque sonde execute la route
 * /api/v2/source DANS ce processus (source-locale.mts) : memes regles que la
 * page, zero CPU Vercel.
 *
 * CE QU'ON NE SONDE PAS (pas de double passage) :
 *   - anizone* : la route ne fait que relire anizone_ep (copie anizone-seed) ;
 *   - un lecteur que nos copies tranchent deja (anime-sama / voir-anime
 *     `vivant` ou `mort`, lu par construisCarte comme la page) et qu'aucun
 *     verdict de la veille n'a encore date : la copie de la nuit le recontrole ;
 *   - un verdict de la veille encore frais (voir `du`).
 *
 * PAS DE FAUX ABSENTS. Un lecteur peut tomber, nous limiter ou nous bloquer
 * quelques minutes. Les `absent` d'un lecteur sont retenus (pas ecrits) jusqu'a
 * ce que son TEMOIN (un episode qu'il sert, Frieren 1) reponde encore ; temoin
 * muet = lecteur en PANNE : les absents retenus sont jetes, le lecteur passe en
 * pause (5 min, 20 min, 1 h, 3 h), les autres continuent. Une reponse ambigue
 * (5xx, delai, provisoire) n'ecrit jamais rien.
 *
 * CE QUI MARCHAIT ET NE MARCHE PLUS (25/12/2026) : jamais ecrit tout de suite. credible.mjs veut
 * un second echec 6 h plus tard, et ne retire rien si trop d'episodes tombent a la fois.
 *
 * LA DUREE AU PASSAGE (19/12/2026, idee de Luc) : le controle d'un lecteur lit
 * deja de quoi la connaitre. frembed : dans la reponse. ansembed / voir-anime :
 * la page d'embed, dont la route ne demandait que l'en-tete (HEAD -> GET).
 * megaplay : UNE lecture de plus, la liste des segments, sur leur CDN. Ecrite
 * dans episode_runtimes. Une duree ratee ne change jamais un verdict.
 *
 * BUDGETS (par machine et par passage) : --max sondes (Turso : 10 M d'ecritures
 * par mois pour tout le compte), --worker appels au Worker (100 000 par jour,
 * partages avec la lecture video de la prod), --minutes de travail.
 */
import { appendFileSync, writeFileSync } from "node:fs";
import { ouvreDoutes } from "./credible.mjs";
import { cleLien, dureeListe, dureePage, premiereVariante, sqlDuree } from "./duree.mjs";

/* ── Le Worker : direct d'abord, compte et plafond ─────────────────────────
   La route passe par proxy.aniscroll.com pour anime-sama, megaplay, voir-anime…
   Mesure du 16/12 : ~1 appel Worker par sonde, dont 2/3 pour megaplay — a
   100 000 sondes par jour, tout le quota du Worker (100 000/jour, partage avec
   la lecture video de la prod). Comme le lot OP/ED (bridge/resolve.mjs,
   OPED_DIRECT) : tout ce qui n'est pas anime-sama est lu EN DIRECT depuis cette
   machine, avec le Referer que le Worker aurait pose ; le Worker ne sert que
   pour anime-sama (refuse les IP de datacenter) ou si le direct est refuse
   (403, 429, panne). Chaque appel reel est compte ; au plafond, l'appel echoue
   (reponse ambigue : rien n'est ecrit) et anime-sama attend le passage suivant. */
const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k, v ?? "1"];
  }),
);
const MAX = Number(args.max || 3000);
const WORKER_MAX = Number(args.worker || 200);
const MINUTES = Number(args.minutes || 110);
const DRY = !!args.dry;
const [K, N] = String(args.tranche || "0/1").split("/").map(Number);
/* MODE LOCAL (19/12/2026, tools/sondes/veille-locale.mjs) : depuis une IP
   residentielle, toute une nuit. Sonde megaplay legere (sa page seule, voir
   megaplayLeger), robinets globaux par lecteur au lieu d'un rythme par titre,
   plusieurs titres a la fois, carte des copies sautee pour megaplay. Sans
   --local, rien ne change pour le cron. */
const LOCAL = !!args.local;
/** `--tour` : un tour du catalogue meme s'il vient d'etre fait ; `--absents` : les absences seules. */
const TOUR = !!args.tour;
const ABSENTS = !!args.absents;
const DIRECT_AS = !!args["direct-as"];
/** Cle du curseur : `--cle=local` pour ne pas toucher aux tranches du cron. */
const CLE = String(args.cle || `${K}/${N}`);
const TITRES_EN_VOL = Number(args.titres || 16);
const FIN = Date.now() + MINUTES * 60_000;
const reste = () => Date.now() < FIN && sondes < MAX;

let appelsWorker = 0;
let lusEnDirect = 0;
const vraiFetch = globalThis.fetch;
const UA_DIRECT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
/** Le Referer que le Worker pose (worker/src/index.js, detectReferer), comme bridge/resolve.mjs. */
const refererPour = (cible: string) => {
  if (/vmwesa\.|vidmoly\./.test(cible)) return "https://vidmoly.net/";
  if (/mewstream\.buzz|lostproject\.club|megaplay\.buzz|nexabloom\./.test(cible)) return "https://megaplay.buzz/";
  return new URL(cible).origin + "/";
};
/* Ce que les controles ont lu et qui porte la duree : pages d'embed et masters,
   par adresse. Les promesses ne rejettent jamais (null = illisible). */
const pagesLues = new Map<string, Promise<number | null>>();
const mastersLus = new Map<string, Promise<string | null>>();
const getSourcesEnVol = new Map<string, Promise<Response>>();
const garde = <T>(m: Map<string, T>, k: string, v: T) => {
  m.set(k, v);
  if (m.size > 500) m.delete(m.keys().next().value!);
};

globalThis.fetch = (async (input: any, init: any = {}) => {
  const href = typeof input === "string" ? input : input?.url || String(input);
  /* La route demande « cette page existe-t-elle ? » (HEAD). On lit la page : meme
     requete, meme statut, et la duree est dedans. La reponse part des les
     en-tetes : une lecture lente ne peut pas changer le verdict. */
  if (init?.method === "HEAD" && /^https?:\/\/(www\.)?(ansembed|voembed|vidmoly)\.[a-z]+\/embed-/i.test(href)) {
    const r = await vraiFetch(input, { ...init, method: "GET" });
    if (r.ok) garde(pagesLues, cleLien(href)!, r.text().then(dureePage).catch(() => null));
    else void r.body?.cancel().catch(() => {});
    return new Response(null, { status: r.status });
  }
  /* La route demande getSources DEUX fois a la fois (Worker et direct). Ici les
     deux partent de la meme machine : une seule suffit. */
  const gs = /megaplay\.buzz(?:\/|%2F)stream(?:\/|%2F)getSources(?:\?|%3F)id(?:=|%3D)(\d+)/i.exec(href)?.[1];
  if (gs) {
    let p = getSourcesEnVol.get(gs);
    if (!p) {
      p = parWorkerOuDirect(
        `https://proxy.aniscroll.com/?url=${encodeURIComponent(`https://megaplay.buzz/stream/getSources?id=${gs}`)}`,
        { signal: AbortSignal.timeout(10_000) },
      );
      getSourcesEnVol.set(gs, p);
      void p.catch(() => {}).finally(() => getSourcesEnVol.delete(gs));
    }
    return (await p).clone();
  }
  const r = await parWorkerOuDirect(input, init);
  const cible = href.startsWith("https://proxy.aniscroll.com") ? new URL(href).searchParams.get("url") : null;
  if (r.ok && cible && /\/master\.m3u8/.test(cible)) garde(mastersLus, cible, r.clone().text().catch(() => null));
  return r;
}) as typeof fetch;

async function parWorkerOuDirect(input: any, init: any = {}): Promise<Response> {
  const href = typeof input === "string" ? input : input?.url || String(input);
  if (!href.startsWith("https://proxy.aniscroll.com")) return vraiFetch(input, init);
  const q = new URL(href).searchParams;
  const cible = q.get("url");
  if (cible && (DIRECT_AS || !/anime-sama\./i.test(cible))) {
    try {
      const r = await vraiFetch(cible, {
        ...init,
        headers: {
          ...(init.headers || {}),
          "User-Agent": UA_DIRECT,
          Referer: q.get("referer") || refererPour(cible),
          Accept: "*/*",
          "Accept-Language": "en-US,en;q=0.9,fr;q=0.8",
          ...(/megaplay\.buzz\/stream\/getSources/.test(cible) ? { "X-Requested-With": "XMLHttpRequest" } : {}),
        },
      });
      // Une reponse 4xx de l'hote est une reponse (le Worker aurait la meme) ;
      // seuls un refus (403, 429) ou une panne valent un essai par le Worker.
      if (r.ok || (r.status >= 400 && r.status < 500 && r.status !== 403 && r.status !== 429)) {
        lusEnDirect++;
        return r;
      }
    } catch {}
  }
  if (appelsWorker >= WORKER_MAX) throw new Error("plafond Worker de la veille atteint");
  appelsWorker++;
  if (process.env.SONDES_TRACE_WORKER) console.error(`[worker] ${(cible || href).slice(0, 110)}`);
  return vraiFetch(input, init);
}

const { createClient } = await import("@libsql/client");
const { source, lis } = await import("./source-locale.mts");
const { construisCarte } = await import("../../lib/db/carteLecteurs");
const { frembedPeutAvoir } = await import("../../lib/db/frembedCatalog");
const { DISPO_VERSION } = await import("../../lib/watch/dispo");
const { serverToHost } = await import("../../lib/hostRegistry.js");
const { ouvreEncMegaplay } = await import("../../lib/extractors.js");
const SERVERS: any[] = (await import("../../lib/servers.js")).default as any;

/* TURSO A SES TROUS (18/12/2026, passage de 19:40) : un 502 sur une simple
   lecture faisait tomber la machine entiere au bout de 70 min, bilan perdu.
   Une erreur passagere (5xx, coupure reseau) est retentee 3 fois (1 s, 4 s,
   10 s) ; les ecritures sont des upserts, les rejouer est sans effet de bord. */
const turso = createClient({ url: process.env.TURSO_DATABASE_URL!, authToken: process.env.TURSO_AUTH_TOKEN! });
const passagere = (e: any) =>
  /\b5\d\d\b|ECONNRESET|ETIMEDOUT|EAI_AGAIN|fetch failed|socket|network|timed? ?out/i.test(
    `${e?.message ?? e} ${e?.cause?.message ?? ""} ${e?.cause?.status ?? ""}`,
  );
async function encore<T>(quoi: string, f: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await f();
    } catch (e: any) {
      if (i >= 3 || !passagere(e)) throw e;
      console.log(`  ↻ Turso (${quoi}) : ${String(e?.message ?? e).slice(0, 80)} — nouvel essai ${i + 1}/3`);
      await new Promise((r) => setTimeout(r, [1000, 4000, 10000][i]));
    }
  }
}
const db = {
  execute: (q: any) => encore("lecture", () => turso.execute(q)),
  batch: (q: any, mode?: any) => encore("ecriture", () => turso.batch(q, mode)),
};
const maintenant = () => Math.floor(Date.now() / 1000);
const JOUR = 86400;

/** Les lecteurs sondes, et leur rythme PAR MACHINE (chaque machine a son IP). */
const RYTHME: Record<string, { conc: number; ecartMs: number }> = {
  megaplay: { conc: 3, ecartMs: 0 },
  /* 19/12/2026 : son temoin tombait muet 6 a 9 fois par passage depuis les
     machines GitHub (repond toujours ok d'ici) : un peu moins vite. */
  frembed: { conc: 1, ecartMs: 600 },
  "frembed-vo": { conc: 1, ecartMs: 600 },
  "voiranime-vidmoly": { conc: 2, ecartMs: 250 },
  "voiranime-vidmoly-vo": { conc: 2, ecartMs: 250 },
  // ansembed rend de faux 404 apres ~150 requetes en quelques minutes par IP.
  "animesama-ansembed": { conc: 1, ecartMs: 2000 },
  "animesama-ansembed-vo": { conc: 1, ecartMs: 2000 },
};
/** `--seuls=megaplay,frembed` : ces lecteurs seulement (mode local : un lecteur
 *  lent ne doit pas retenir les titres dont megaplay a besoin). */
const SEULS = args.seuls ? new Set(String(args.seuls).split(",")) : null;
const SONDES = SERVERS.map((s) => s.id).filter((id) => RYTHME[id] && (!SEULS || SEULS.has(id)));

/* ── Mode local : un robinet par lecteur, partage par tous les titres ─────
   `max` sondes a la fois ; apres chaque sonde, la place reste prise `ecartMs`
   (meme regle que le rythme par titre : ansembed garde 1 sonde / 2 s).
   megaplay limite PAR IP en requetes/s, pas en parallele (mesure du 19/12 depuis
   une IP residentielle : 0 refus jusqu'a 7 req/s, ~8 acceptees/s au-dela, quel
   que soit le parallelisme). Son robinet garde donc 16 places et c'est le
   CADENCEUR de requetes qui s'adapte : depart 6/s, +0,25 toutes les 200
   reponses propres (jusqu'a 7,5), x0,7 et 30 s de calme sur un refus (429/403,
   defi Cloudflare) ou 5 ambigus de suite. */
let mpParSec = Number(args["megaplay-par-s"] || 6);
const MP_PAR_S_MAX = Number(args["megaplay-par-s-max"] || 7.5);
let mpProchain = 0;
const fetchMegaplay = (async (u: any, init?: any) => {
  const t = Math.max(Date.now(), mpProchain);
  mpProchain = t + 1000 / mpParSec;
  if (t > Date.now()) await new Promise((r) => setTimeout(r, t - Date.now()));
  return vraiFetch(u, init);
}) as typeof fetch;
class Robinet {
  actifs = 0;
  file: (() => void)[] = [];
  calmeJusqua = 0;
  propres = 0;
  ambigus = 0;
  constructor(public max: number, public ecartMs: number, public adaptatif = false) {}
  async prends() {
    for (;;) {
      const calme = this.calmeJusqua - Date.now();
      if (calme > 0) await new Promise((r) => setTimeout(r, calme));
      else if (this.actifs >= this.max) await new Promise<void>((r) => this.file.push(r));
      else break;
    }
    this.actifs++;
  }
  /** `vide` : place prise mais rien sonde (budget fini, pause) — pas d'ecart a tenir. */
  rends(vide = false) {
    const libere = () => {
      this.actifs--;
      this.file.shift()?.();
    };
    if (this.ecartMs && !vide) setTimeout(libere, this.ecartMs);
    else libere();
  }
  note(propre: boolean, refus: boolean) {
    if (!this.adaptatif) return;
    if (refus || (!propre && ++this.ambigus >= 5)) {
      // Un refus deja compte pendant le calme ne re-baisse pas le rythme.
      if (Date.now() >= this.calmeJusqua) {
        mpParSec = Math.max(1, Math.round(mpParSec * 0.7 * 100) / 100);
        this.calmeJusqua = Date.now() + 30_000;
        mpProchain = this.calmeJusqua;
        console.log(`  ↓ megaplay : ${refus ? "refus" : "5 ambigus"} — ${mpParSec} req/s, 30 s de calme`);
      }
      this.propres = this.ambigus = 0;
      return;
    }
    if (propre) {
      this.ambigus = 0;
      if (++this.propres >= 200) {
        this.propres = 0;
        if (mpParSec < MP_PAR_S_MAX) mpParSec = Math.min(MP_PAR_S_MAX, mpParSec + 0.25);
      }
    }
  }
}
const robinets = new Map<string, Robinet>(
  SONDES.map((s) => [
    s,
    s === "megaplay"
      ? new Robinet(16, 0, !args["megaplay-fixe"])
      : new Robinet(RYTHME[s].conc, RYTHME[s].ecartMs),
  ]),
);
/* frembed VF et VO frappent le MEME hote : un seul robinet, 1 sonde / 1,5 s (a
   600 ms chacun, la moitie des reponses etaient des 503 ; a 2,5 s, aucune). */
if (robinets.has("frembed") && robinets.has("frembed-vo")) {
  const commun = new Robinet(1, Number(args["frembed-ecart"] || 1500));
  robinets.set("frembed", commun).set("frembed-vo", commun);
}
/* ansembed VF et VO : meme hote aussi, qui bloque apres ~600 sondes en 10 min. */
if (robinets.has("animesama-ansembed") && robinets.has("animesama-ansembed-vo")) {
  const commun = new Robinet(1, 2000);
  robinets.set("animesama-ansembed", commun).set("animesama-ansembed-vo", commun);
}

/* ── megaplay, sonde legere (mode local) ──────────────────────────────────
   La route (pages/api/v2/source/index.js, server === "megaplay") rend « ok »
   des que la page de l'episode est valide — meme quand l'extraction du flux
   echoue (repli iframe, que lis() compte ok). Le verdict ne depend donc que de
   la page : on ne lit qu'elle (1 requete au lieu de 3-4), MAL d'abord puis
   AniList, avec les deux memes marqueurs. PLUS STRICTE que la route pour
   l'absent : seulement sur LEUR page d'erreur (« Error - MegaPlay » + « Error
   Code ») pour toutes les routes ; toute autre page (defi Cloudflare, vide,
   5xx) est ambigue et n'ecrit rien. */
const malDe = new Map<number, number>();
const { megaplayPage } = await import("./megaplay-leger.mts");
const megaplayLeger = (ani: number, ep: number) => megaplayPage(ani, malDe.get(ani) || null, ep, fetchMegaplay);

/** Le verdict d'une sonde, quel que soit le chemin. `duree` : a appeler si « ok ». */
async function verdictDe(
  server: string,
  ani: number,
  ep: number,
): Promise<{ verdict: "ok" | "absent" | null; detail: string; refus?: boolean; duree?: () => Promise<number | null> }> {
  if (LOCAL && server === "megaplay") {
    const v = await megaplayLeger(ani, ep);
    return { ...v, duree: () => dureeMegaplayLeger(v.id) };
  }
  try {
    const r = await source(server, ani, ep, "sub");
    return { ...(lis(r) as any), duree: () => dureeDe(r.body) };
  } catch (x: any) {
    return { verdict: null, detail: x?.message || "erreur" };
  }
}

/* ── La duree de l'episode, avec ce que le controle vient de lire ──────── */
const SANS_DUREE = !!args["sans-duree"];
const MEGAPLAY = { "User-Agent": UA_DIRECT, Referer: "https://megaplay.buzz/" };
const lisTexte = async (u: string, headers: any) => {
  const r = await vraiFetch(u, { headers, signal: AbortSignal.timeout(10_000) });
  return r.ok ? await r.text() : null;
};
/* LE CDN DE MEGAPLAY refuse (429) au-dela de ~2,5 requetes par seconde et par IP
   (mesure du 19/12/2026 : 322 durees ratees sur 553 a pleine vitesse, 0 sur 60 a
   allure calme). D'ou une file a part, a debit fixe, que les verdicts
   n'attendent pas ; pleine, elle laisse la duree au prochain passage. */
const CDN_ECART_MS = 700;
const CDN_FILE_MAX = 40;
let cdnProchain = 0;
const enFile = new Set<Promise<void>>();
async function lisCdn(u: string): Promise<{ status: number; texte: string | null }> {
  const t = Math.max(Date.now(), cdnProchain);
  cdnProchain = t + CDN_ECART_MS;
  if (t > Date.now()) await new Promise((r) => setTimeout(r, t - Date.now()));
  const r = await vraiFetch(u, { headers: MEGAPLAY, signal: AbortSignal.timeout(10_000) });
  if (r.status === 429) cdnProchain = Math.max(cdnProchain, Date.now() + 10_000);
  return { status: r.status, texte: r.ok ? await r.text() : null };
}
/** Duree d'un flux megaplay : la liste d'une variante. Son nom est toujours le
 *  meme ; on ne lit le master que s'il ne l'est pas. */
async function dureeFlux(master: string): Promise<number | null> {
  let t = await mastersLus.get(master);
  if (!t && /\/master\.m3u8/.test(master)) {
    const d = await lisCdn(new URL("index-f1-v1-a1.m3u8", master).href);
    if (d.status === 429) return null;
    const s = dureeListe(d.texte);
    if (s) return s;
  }
  t ??= (await lisCdn(master)).texte;
  if (!t) return null;
  const v = premiereVariante(t, master);
  return dureeListe(v ? (await lisCdn(v)).texte : t);
}
/* Relevee depuis moins de 30 jours : pas de relecture (un fichier peut etre remplace chez eux). */
const dejaMegaplay = new Map<string, Promise<Set<number>>>();
const dejaLa = (mal: number, lang: string) => {
  const k = `${mal}|${lang}`;
  let p = dejaMegaplay.get(k);
  if (!p) {
    p = db
      .execute({
        sql: "SELECT episode FROM episode_runtimes WHERE mal_id = ? AND lang = ? AND host = 'megaplay' AND source = 'veille' AND updated_at > ?",
        args: [mal, lang, maintenant() - 30 * JOUR],
      })
      .then((r: any) => new Set<number>(r.rows.map((x: any) => Number(x.episode))))
      .catch(() => new Set<number>());
    dejaMegaplay.set(k, p!);
  }
  return p!;
};
/** Leur limiteur repond 503 une fois sur quatre en rafale ; la route compte alors
 *  le lecteur present sans avoir lu la page. Une relecture, une seule, plus tard. */
async function dureeEmbed(u: string): Promise<number | null> {
  const lue = pagesLues.get(cleLien(u)!);
  if (lue) return lue;
  await new Promise((r) => setTimeout(r, 4_000));
  return dureePage(await lisTexte(u, { "User-Agent": UA_DIRECT }));
}
async function dureeDe(b: any): Promise<number | null> {
  const x = b?.clientExtract;
  if (x) {
    // Episode en deux parties : la somme, ou rien s'il en manque une.
    const parties: (number | null)[] = [];
    for (const u of x.embedUrls || [x.embedUrl]) parties.push(await dureeEmbed(u));
    return parties.length && parties.every((s) => s) ? parties.reduce((a: number, s: any) => a + s, 0) : null;
  }
  const f = b?.streams?.[0];
  for (const t of Object.values(f?.manifestes || {})) {
    const s = dureeListe(t);
    if (s) return s;
  }
  return b?.referer === MEGAPLAY.Referer && f?.url ? dureeFlux(f.url) : null;
}
/** Mode local : la sonde legere ne lit que la page, il faut getSources en plus. */
async function dureeMegaplayLeger(id?: string): Promise<number | null> {
  if (!id) return null;
  const r = await fetchMegaplay(`https://megaplay.buzz/stream/getSources?id=${id}`, {
    headers: { ...MEGAPLAY, "X-Requested-With": "XMLHttpRequest" },
    signal: AbortSignal.timeout(20_000),
  });
  const u = r.ok ? ouvreEncMegaplay((await r.json())?.enc) : null;
  return u ? dureeFlux(u) : null;
}
const durees: any[] = [];
async function releveDuree(server: string, ani: number, ep: number, releve?: () => Promise<number | null>) {
  const mal = malDe.get(ani);
  const cible = serverToHost(server);
  if (SANS_DUREE || !releve || !mal || !cible) return;
  const b = etats.get(server)!.bilan;
  if (cible.host === "megaplay") {
    if ((await dejaLa(mal, cible.lang)).has(ep)) return;
    // File pleine : on attend une place, c'est leur CDN qui donne le rythme.
    while (enFile.size >= CDN_FILE_MAX && reste()) await Promise.race(enFile);
    if (enFile.size >= CDN_FILE_MAX) return void b.dureesReportees++;
    const p: Promise<void> = noteDuree(server, ani, mal, ep, cible, releve).finally(() => enFile.delete(p));
    enFile.add(p);
    return;
  }
  await noteDuree(server, ani, mal, ep, cible, releve);
}
async function noteDuree(server: string, ani: number, mal: number, ep: number, cible: any, releve: () => Promise<number | null>) {
  const b = etats.get(server)!.bilan;
  const s = await releve().catch(() => null);
  if (!s) return void b.sansDuree++;
  b.durees++;
  durees.push(sqlDuree(mal, ep, cible.lang, cible.host, s));
  if (args["trace-durees"]) appendFileSync(String(args["trace-durees"]), JSON.stringify({ ani, mal, ep, server, s }) + "\n");
}
async function ecrisDurees(force = false) {
  if (!durees.length || (!force && durees.length < 50)) return;
  const lot = durees.splice(0);
  if (DRY) return;
  try {
    await db.batch(lot, "write");
  } catch (e: any) {
    console.log(`  ✗ ${lot.length} duree(s) perdues (${String(e?.message ?? e).slice(0, 80)})`);
  }
}

/* Ce qui n'a pas pu etre tranche (ambigu, ou absent jete par une panne du
   temoin) : ecrit en JSONL pour une reprise lente en fin de nuit. */
const aReprendre: { ani: number; ep: number; server: string; motif: string }[] = [];
const TEMOINS: [number, number][] = [
  [154587, 1], // Frieren 1 : servi par les 10 lecteurs (banc du 16/12/2026)
  [154587, 2],
];

/* ── Quand revoir un verdict ───────────────────────────────────────────────
   Un episode recent change : un lecteur l'ajoute avec un jour ou deux de
   retard, un autre le retire. Intervalle = un quart de son age (entre 6 h et
   30 jours) : J+0, ~J+1, ~J+3, ~J+7, ~J+30… ; un episode ancien, tous les
   20 a 40 jours (present) ou 10 a 18 jours (absent), etales par episode : le
   catalogue rempli en une nuit ne redevient pas du en une nuit (25/12/2026). */
const etale = (ani: number, ep: number, server: string) => ((ani * 7919 + ep * 104729 + server.length * 31) % 1000) / 1000;
function du(ok: boolean, vu: number, sortiLe: number | null, e: number): boolean {
  const age = maintenant() - vu;
  if (sortiLe && maintenant() - sortiLe < 120 * JOUR) {
    const intervalle = Math.min(30 * JOUR, Math.max(6 * 3600, (maintenant() - sortiLe) / 4));
    return age > intervalle;
  }
  return age > (ok ? 20 + 20 * e : 10 + 8 * e) * JOUR;
}

/* ── Disjoncteur et temoins ────────────────────────────────────────────── */
type Sonde = { ani: number; ep: number; marchait?: boolean };
type Etat = {
  pauseJusqua: number;
  pauses: number;
  absentsRetenus: Sonde[];
  /** Ils marchaient, ils ne marchent plus : juges ensemble en fin de passage. */
  tombes: Sonde[];
  ambigusDeSuite: number;
  bilan: { ok: number; absent: number; ambigu: number; jetes: number; pannes: number; temoins: number; durees: number; sansDuree: number; dureesReportees: number };
};
const etats = new Map<string, Etat>(
  SONDES.map((s) => [
    s,
    { pauseJusqua: 0, pauses: 0, absentsRetenus: [], tombes: [], ambigusDeSuite: 0, bilan: { ok: 0, absent: 0, ambigu: 0, jetes: 0, pannes: 0, temoins: 0, durees: 0, sansDuree: 0, dureesReportees: 0 } },
  ]),
);
const PAUSES_MS = [5, 20, 60, 180].map((m) => m * 60_000);
const ecritures: { ani: number; ep: number; server: string; ok: number }[] = [];
let sondes = 0;
let ecrits = 0;
let reportes = 0; // (episode, lecteur) laisses pour le tour suivant : lecteur en pause ou plafond Worker

async function ecrisEnAttente(force = false) {
  if (!ecritures.length || (!force && ecritures.length < 50)) return;
  const lot = ecritures.splice(0);
  if (DRY) return;
  const t = maintenant();
  for (let essai = 0; essai < 3; essai++) {
    try {
      await db.batch(
        lot.map((e) => ({
          sql: `INSERT INTO ep_hosts (ani_id, sub, ep, server, ok, ver, source, checked_at)
                VALUES (?, 'sub', ?, ?, ?, ?, 'veille', ?)
                ON CONFLICT(ani_id, sub, ep, server) DO UPDATE SET
                  ok = excluded.ok, ver = excluded.ver, source = excluded.source, checked_at = excluded.checked_at`,
          args: [e.ani, e.ep, e.server, e.ok, DISPO_VERSION, t],
        })),
        "write",
      );
      ecrits += lot.length;
      return;
    } catch (e: any) {
      console.log(`  ✗ ecriture Turso (${e?.code || e?.message}) — essai ${essai + 1}/3`);
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
  console.log(`  ✗ ${lot.length} verdict(s) perdus (Turso muet)`);
}

/** Le temoin repond-il encore ? Oui = les absents retenus sont vrais.
 *  Deux tours, le second apres 15 s : un refus de quelques secondes (limiteur
 *  de l'hote) ne vaut plus une panne et des absents jetes (19/12/2026). Muet,
 *  la reponse est ecrite au journal : sans elle on ne pouvait pas savoir
 *  pourquoi frembed tombait. */
async function temoinRepond(server: string): Promise<boolean> {
  const e = etats.get(server)!;
  e.bilan.temoins++;
  let vu = "";
  for (let tour = 0; tour < 2; tour++) {
    if (tour) await new Promise((r) => setTimeout(r, 15_000));
    for (const [ani, ep] of TEMOINS) {
      const v = await verdictDe(server, ani, ep);
      if (v.verdict === "ok") return true;
      vu = `${v.verdict}${v.detail ? ` (${String(v.detail).slice(0, 80)})` : ""}`;
    }
  }
  console.log(`  ? ${server} : temoin → ${vu}`);
  return false;
}

/* ── Les doutes (credible.mjs) ─────────────────────────────────────────── */
const doutes = new Map<string, Awaited<ReturnType<typeof ouvreDoutes>>>();
for (const s of SONDES) doutes.set(s, await ouvreDoutes(DRY ? null : db, s));
function note(server: string, a: Sonde, ok: boolean) {
  const cle = `${a.ani}:${a.ep}`;
  if (ok) {
    ecritures.push({ ani: a.ani, ep: a.ep, server, ok: 1 });
    if (a.marchait) doutes.get(server)!.marche(cle);
  } else if (a.marchait) etats.get(server)!.tombes.push(a);
  else ecritures.push({ ani: a.ani, ep: a.ep, server, ok: 0 });
}

/* Plusieurs sondes du meme lecteur tournent a la fois : une seule verification. */
const verifEnCours = new Map<string, Promise<void>>();
function verifie(server: string): Promise<void> {
  if (!verifEnCours.has(server)) verifEnCours.set(server, verifieSeul(server).finally(() => verifEnCours.delete(server)));
  return verifEnCours.get(server)!;
}
/* UN TEMOIN NE SUFFIT PAS POUR ansembed / vidmoly (19/12/2026). Apres ~600
   sondes en 10 min, ansembed rend de faux 404 une minute ou deux ; les absents
   de ce trou etaient retenus, puis le temoin interroge une fois le blocage LEVE
   les validait tous (8 faux sur 9 recontroles). Un absent doit donc etre
   constate DEUX fois, a 90 s d'ecart au moins, la seconde entre deux temoins
   valides. Ce qui repond « ok » est ecrit ok ; le reste n'est pas ecrit. */
const A_CONFIRMER = /ansembed|vidmoly/;
async function confirme(server: string, lot: Sonde[]) {
  const e = etats.get(server)!;
  await new Promise((r) => setTimeout(r, 90_000));
  const encoreAbsents: typeof lot = [];
  let revenus = 0;
  for (const a of lot) {
    const v = await verdictDe(server, a.ani, a.ep);
    if (v.verdict === "absent") encoreAbsents.push(a);
    else if (v.verdict === "ok") {
      note(server, a, true);
      e.bilan.ok++;
      revenus++;
    } else aReprendre.push({ ...a, server, motif: String(v.detail || "ambigu").slice(0, 60) });
    await new Promise((r) => setTimeout(r, Math.max(1000, RYTHME[server].ecartMs)));
  }
  if (revenus) console.log(`  ↻ ${server} : ${revenus} faux absent(s) sur ${lot.length} rattrape(s) a la confirmation`);
  if (!encoreAbsents.length || (await temoinRepond(server))) return encoreAbsents;
  e.bilan.jetes += encoreAbsents.length;
  for (const a of encoreAbsents) aReprendre.push({ ...a, server, motif: "temoin muet a la confirmation" });
  return [];
}
async function verifieSeul(server: string) {
  const e = etats.get(server)!;
  if (await temoinRepond(server)) {
    const lot = e.absentsRetenus.splice(0);
    const surs = A_CONFIRMER.test(server) && lot.length ? await confirme(server, lot) : lot;
    for (const a of surs) note(server, a, false);
    e.bilan.absent += surs.length;
    e.ambigusDeSuite = 0;
    e.pauses = 0;
    return;
  }
  e.bilan.jetes += e.absentsRetenus.length;
  for (const a of e.absentsRetenus) aReprendre.push({ ...a, server, motif: "temoin muet" });
  e.bilan.pannes++;
  const p = PAUSES_MS[Math.min(e.pauses, PAUSES_MS.length - 1)];
  e.pauses++;
  e.pauseJusqua = Date.now() + p;
  console.log(
    `  ⏸ ${server} : temoin muet — ${e.absentsRetenus.length} absent(s) jete(s), pause ${p / 60_000} min`,
  );
  e.absentsRetenus = [];
  e.ambigusDeSuite = 0;
}

async function sonde(server: string, ani: number, ep: number, marchait = false) {
  const e = etats.get(server)!;
  sondes++;
  const v = await verdictDe(server, ani, ep);
  if (args.trace) appendFileSync(String(args.trace), JSON.stringify({ t: Date.now(), server, ani, ep, v: v.verdict, d: v.detail }) + "\n");
  if (LOCAL) {
    const r = robinets.get(server)!;
    r.note(v.verdict !== null, !!v.refus);
    if (v.verdict === null && /^frembed/.test(server)) r.calmeJusqua = Date.now() + 10_000; // 503 = leur limiteur
  }
  if (v.verdict === null) aReprendre.push({ ani, ep, server, motif: String(v.detail || "ambigu").slice(0, 60) });
  if (v.verdict === "ok") {
    note(server, { ani, ep, marchait }, true);
    e.bilan.ok++;
    e.ambigusDeSuite = 0;
    await releveDuree(server, ani, ep, v.duree);
  } else if (v.verdict === "absent") {
    e.absentsRetenus.push({ ani, ep, marchait });
    if (new Set(e.absentsRetenus.map((a) => a.ani)).size >= 5 || e.absentsRetenus.length >= 40) await verifie(server);
  } else {
    e.bilan.ambigu++;
    if (++e.ambigusDeSuite >= 5) await verifie(server);
  }
  await ecrisEnAttente();
  await ecrisDurees();
}

/* ── Les titres, par popularite, une tranche par machine ───────────────── */
type Titre = { id: number; pop: number; status: string; dernier: number; prochainLe: number | null; prochainEp: number | null };

async function curseur(): Promise<{ pop: number; id: number; tour: number; maj?: number }> {
  await db.execute(`CREATE TABLE IF NOT EXISTS sondes_curseur (
    tranche TEXT PRIMARY KEY, popularite INTEGER, ani_id INTEGER, tour INTEGER, maj INTEGER)`);
  const r = await db.execute({ sql: "SELECT popularite, ani_id, tour, maj FROM sondes_curseur WHERE tranche = ?", args: [CLE] });
  const x = r.rows[0];
  return x ? { pop: Number(x.popularite), id: Number(x.ani_id), tour: Number(x.tour), maj: Number(x.maj) } : { pop: 2 ** 31, id: 0, tour: 1 };
}
async function avance(c: { pop: number; id: number; tour: number }) {
  if (DRY) return;
  await db.execute({
    sql: `INSERT INTO sondes_curseur (tranche, popularite, ani_id, tour, maj) VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(tranche) DO UPDATE SET popularite = excluded.popularite, ani_id = excluded.ani_id, tour = excluded.tour, maj = excluded.maj`,
    args: [CLE, c.pop, c.id, c.tour, maintenant()],
  });
}

const COLONNES = `id, popularity, status, json_extract(data, '$.episodes') eps,
  json_extract(data, '$.nextAiringEpisode.episode') prochain, json_extract(data, '$.nextAiringEpisode.airingAt') prochainLe, json_extract(data, '$.idMal') mal`;
const REGARDABLES = `is_adult = 0 AND status IN ('FINISHED', 'RELEASING') AND (type IS NULL OR type = 'ANIME')`;
const titreDe = (x: any): Titre => (Number(x.mal) > 0 && malDe.set(Number(x.id), Number(x.mal)), {
  id: Number(x.id),
  pop: Number(x.popularity) || 0,
  status: String(x.status),
  dernier: x.prochain ? Number(x.prochain) - 1 : Number(x.eps) || 0,
  prochainEp: x.prochain ? Number(x.prochain) : null,
  prochainLe: x.prochainLe ? Number(x.prochainLe) : null,
});

/**
 * Les 200 lignes qui suivent le curseur (ordre popularite puis id,
 * decroissants), filtrees ici : la tranche, les titres regardables. Tous les
 * filtres dans le SQL faisaient lacher l'index idx_anime_popularity : 27 475
 * lignes lues par fenetre de 25 titres (queryCost, 16/12/2026) ; ainsi ~400
 * pour 200. `dernier` = la derniere ligne LUE, gardee ou non : le curseur la
 * depasse une fois la fenetre faite.
 */
async function fenetre(c: { pop: number; id: number }): Promise<{ titres: Titre[]; dernier: { pop: number; id: number } | null }> {
  const COLS = `${COLONNES}, is_adult, type`;
  const memePop = c.id
    ? (await db.execute({ sql: `SELECT ${COLS} FROM anime WHERE popularity = ? AND id < ? ORDER BY id DESC LIMIT 200`, args: [c.pop, c.id] })).rows
    : [];
  const lignes = memePop.length
    ? memePop
    : (await db.execute({ sql: `SELECT ${COLS} FROM anime WHERE popularity < ? ORDER BY popularity DESC, id DESC LIMIT 200`, args: [c.pop] })).rows;
  const der = lignes[lignes.length - 1];
  return {
    titres: lignes
      .filter(
        (x: any) =>
          Number(x.id) % N === K &&
          !Number(x.is_adult) &&
          (x.status === "FINISHED" || x.status === "RELEASING") &&
          (x.type == null || x.type === "ANIME"),
      )
      .map(titreDe),
    dernier: der ? { pop: Number(der.popularity) || 0, id: Number(der.id) } : null,
  };
}

/** Date de sortie approchee d'un episode d'une serie en cours (hebdomadaire). */
const sortiLe = (t: Titre, ep: number) =>
  t.prochainLe && t.prochainEp ? t.prochainLe - (t.prochainEp - ep) * 7 * JOUR : null;

/** [episode, lecteur, marchait au dernier controle]. */
type Tache = [number, string, boolean?];
/** Les lecteurs dont la duree n'est lue qu'ici ; les autres la tiennent de leur copie. */
const DUREE_ICI = /^(megaplay|frembed)/;
/** Le travail d'un titre : ce qui est du, episode 1 et dernier d'abord. */
async function travail(t: Titre, seulement?: number[]): Promise<Tache[]> {
  if (t.dernier < 1) return [];
  const eh = await db.execute({
    sql: "SELECT ep, server, ok, checked_at FROM ep_hosts WHERE ani_id = ? AND sub = 'sub' AND source != 'oped'",
    args: [t.id],
  });
  const vu = new Map(eh.rows.map((x: any) => [`${x.ep}:${x.server}`, { ok: Number(x.ok) === 1, vu: Number(x.checked_at) }]));
  /* anime-sama / voir-anime : seulement si la correspondance est verifiee. Sans
     elle, la route part CHERCHER le titre chez eux (catalogue anime-sama par le
     Worker, pages voir-anime : 503 au Worker) — c'est le metier des copies de
     nuit et de verify-player-map, pas de la veille (mesure du 16/12 : 57 appels
     Worker pour 60 sondes, tous pour ces recherches). */
  /* Par LANGUE : une correspondance VO verifiee ne dit rien de la VF (mesure : le
     lecteur VF de voir-anime partait chercher 64 fois sur des titres VO seuls). */
  const pm = await db.execute({
    sql: "SELECT DISTINCT source, lang FROM player_map WHERE ani_id = ? AND +status = 'verified'",
    args: [t.id],
  });
  const verifies = new Set(pm.rows.map((x: any) => `${x.source}:${x.lang === "vf" ? "vf" : "vo"}`));
  const famille = (s: string) => (/^animesama/.test(s) ? "animesama" : /^voiranime/.test(s) ? "voiranime" : null);
  /* frembed hors de sa liste (liste publique + sondes de nuit) : la route
     repond « absent » sans le demander, et la carte le dit deja (18/12/2026).
     Le sonder ecrivait ~100 000 « absent » par jour, 99,6 % des verdicts frembed. */
  const frembedPossible = await frembedPeutAvoir(t.id);
  const sondables = SONDES.filter((s) => {
    if (/^frembed/.test(s) && !frembedPossible) return false;
    const f = famille(s);
    return !f || verifies.has(`${f}:${/-vo$/.test(s) ? "vo" : "vf"}`);
  });
  const eps =(seulement || [1, t.dernier, ...Array.from({ length: Math.max(0, t.dernier - 2) }, (_, i) => i + 2)]).filter(
    (e, i, a) => e >= 1 && e <= t.dernier && a.indexOf(e) === i,
  );
  /* Un lecteur deja verifie mais dont la duree manque est a refaire (25/12/2026, Luc). Pas avant
     3 jours : une duree illisible ne doit pas revenir a chaque passage. */
  const mal = malDe.get(t.id);
  const avecDuree = new Set<string>();
  const veutDuree = !SANS_DUREE && !!mal && !seulement && sondables.some((s) => DUREE_ICI.test(s));
  if (veutDuree) {
    const r = await db.execute({
      sql: "SELECT host, lang, episode FROM episode_runtimes WHERE mal_id = ? AND lang IN ('vostfr', 'vf') AND host IN ('megaplay', 'frembed')",
      args: [mal],
    });
    for (const x of r.rows as any[]) avecDuree.add(`${x.host}:${x.lang}:${x.episode}`);
  }
  const sansDuree = (server: string, ep: number) => {
    if (!veutDuree || !DUREE_ICI.test(server)) return false;
    const h = serverToHost(server);
    return !!h && !avecDuree.has(`${h.host}:${h.lang}:${ep}`);
  };
  const out: Tache[] = [];
  for (const ep of eps) {
    let carte: Awaited<ReturnType<typeof construisCarte>> | undefined;
    for (const server of sondables) {
      const v = vu.get(`${ep}:${server}`);
      if (v) {
        const d = doutes.get(server)!;
        const cle = `${t.id}:${ep}`;
        const aFaire = ABSENTS
          ? !v.ok
          : d.doutes.has(cle)
            ? d.aRevoir(cle)
            : du(v.ok, v.vu, sortiLe(t, ep), etale(t.id, ep, server)) || (v.ok && maintenant() - v.vu > 3 * JOUR && sansDuree(server, ep));
        if (aFaire) out.push([ep, server, v.ok]);
        continue;
      }
      if (ABSENTS) continue;
      // Jamais sonde par la veille : la copie le tranche-t-elle deja ?
      // (megaplay : aucune copie, la carte ne le tranche jamais — 8 lectures epargnees)
      if (LOCAL && server === "megaplay") {
        out.push([ep, server]);
        continue;
      }
      if (carte === undefined) carte = await construisCarte(t.id, ep, "sub");
      const tranche = carte && (carte.ok.includes(server) || carte.absent.includes(server));
      if (!tranche) out.push([ep, server]);
    }
  }
  return out;
}

/** Sonde un titre, lecteur par lecteur, chacun a son rythme. Rend false si le budget a coupe. */
async function sondeTitre(t: Titre, taches: Tache[]): Promise<boolean> {
  if (LOCAL) return sondeTitreLocal(t, taches);
  const parServeur = new Map<string, number[]>();
  const marchait = new Set(taches.filter((x) => x[2]).map(([ep, s]) => `${ep}:${s}`));
  for (const [ep, s] of taches) parServeur.set(s, [...(parServeur.get(s) || []), ep]);
  let coupe = false;
  await Promise.all(
    Array.from(parServeur, async ([server, eps]) => {
      const { conc, ecartMs } = RYTHME[server];
      const e = etats.get(server)!;
      let i = 0;
      await Promise.all(
        Array.from({ length: conc }, async () => {
          while (i < eps.length) {
            // Seul le budget arrete le titre (le curseur l'attendra). Un lecteur en
            // pause, ou anime-sama au plafond du Worker, ne bloque pas le
            // catalogue : ses episodes restent « dus » et reviennent au tour suivant.
            if (!reste()) return void (coupe = true);
            if (Date.now() < e.pauseJusqua || (/^animesama/.test(server) && appelsWorker >= WORKER_MAX)) {
              reportes += eps.length - i;
              i = eps.length; // les autres fils de ce lecteur s arretent aussi
              return;
            }
            const ep = eps[i++];
            await sonde(server, t.id, ep, marchait.has(`${ep}:${server}`));
            if (ecartMs) await new Promise((r) => setTimeout(r, ecartMs));
          }
        }),
      );
    }),
  );
  return !coupe;
}

/** Mode local : chaque sonde passe par le robinet GLOBAL de son lecteur. */
async function sondeTitreLocal(t: Titre, taches: Tache[]): Promise<boolean> {
  let coupe = false;
  await Promise.all(
    taches.map(async ([ep, server, marchait]) => {
      const r = robinets.get(server)!;
      const e = etats.get(server)!;
      if (!reste()) return void (coupe = true);
      await r.prends();
      let vide = true;
      try {
        if (!reste()) return void (coupe = true);
        /* Une file dediee (--seuls) ATTEND la fin de la pause : sauter ses titres
           ferait defiler le catalogue sans rien sonder, et croire le tour fini. */
        while (SEULS && Date.now() < e.pauseJusqua && reste())
          await new Promise((ok) => setTimeout(ok, Math.min(5000, Math.max(50, e.pauseJusqua - Date.now()))));
        if (!reste()) return void (coupe = true);
        if (Date.now() < e.pauseJusqua || (!DIRECT_AS && /^animesama/.test(server) && appelsWorker >= WORKER_MAX)) return void reportes++;
        vide = false;
        await sonde(server, t.id, ep, marchait);
      } finally {
        r.rends(vide);
      }
    }),
  );
  return !coupe;
}

/* ── Le passage ────────────────────────────────────────────────────────── */
const bilan: any = { tranche: `${K}/${N}`, titres: 0, enCours: 0, catalogue: 0, finTour: false };
const debut = Date.now();

/* Partages entre les machines : sans cela les quatre refaisaient la meme liste (25/12/2026). */
const demandes = String(args.ids || "").split(",").map(Number).filter((n) => n > 0);
const ids = demandes.filter((_, i) => i % N === K);

// 0. Les doutes dont le second controle est du.
if (!demandes.length && !args.liste) {
  const parTitre = new Map<number, Tache[]>();
  for (const [server, d] of doutes)
    for (const cle of d.doutes.keys()) {
      const [ani, ep] = cle.split(":").map(Number);
      if (ani % N === K && d.aRevoir(cle)) parTitre.set(ani, [...(parTitre.get(ani) || []), [ep, server, true]]);
    }
  const l = [...parTitre.keys()];
  for (let i = 0; i < l.length && reste(); i += 100) {
    const lot = l.slice(i, i + 100);
    const r = await db.execute({ sql: `SELECT ${COLONNES} FROM anime WHERE id IN (${lot.map(() => "?").join(",")})`, args: lot });
    for (const t of r.rows.map(titreDe)) if (reste()) await sondeTitre(t, parTitre.get(t.id)!);
  }
  bilan.doutes = l.length;
}

// 1. Les series en cours de la tranche d'abord : leurs derniers episodes.
const enCours = (
  demandes.length ? { rows: [] as any[] } : await db.execute({
    sql: `SELECT ${COLONNES} FROM anime WHERE ${REGARDABLES} AND status = 'RELEASING' AND id % ? = ?
           ORDER BY popularity DESC LIMIT 200`,
    args: [N, K],
  })
).rows.map(titreDe);
const faisEnCours = async (t: Titre) => {
  if (!reste()) return;
  const recents = await travail(t, [t.dernier, t.dernier - 1, t.dernier - 2]);
  if (recents.length) {
    await sondeTitre(t, recents);
    bilan.enCours++;
  }
};
if (args.liste) {
  // reprise d'une liste : rien d'autre
} else if (LOCAL) {
  const file = [...enCours];
  await Promise.all(Array.from({ length: TITRES_EN_VOL }, async () => {
    while (file.length && reste()) await faisEnCours(file.shift()!);
  }));
} else for (const t of enCours) {
  if (!reste()) break;
  await faisEnCours(t);
}

// 2. Le catalogue, a partir du curseur de la tranche.
if (demandes.length) {
  const r = ids.length ? await db.execute({ sql: `SELECT ${COLONNES} FROM anime WHERE id IN (${ids.map(() => "?").join(",")})`, args: ids }) : { rows: [] as any[] };
  for (const t of r.rows.map(titreDe)) if (reste()) await sondeTitre(t, await travail(t)), bilan.titres++;
} else if (args.liste) {
  // Reprise des cas difficiles : (ani, ep, lecteur) d'un fichier JSONL, sans adaptation.
  const { readFileSync } = await import("node:fs");
  const lignes = readFileSync(String(args.liste), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const vus = new Set<string>();
  const parTitre = new Map<number, Tache[]>();
  for (const l of lignes) {
    const k = `${l.ani}:${l.ep}:${l.server}`;
    if (vus.has(k) || !robinets.has(l.server)) continue;
    vus.add(k);
    parTitre.set(l.ani, [...(parTitre.get(l.ani) || []), [l.ep, l.server]]);
  }
  const ids = [...parTitre.keys()];
  for (let i = 0; i < ids.length && reste(); i += 100) {
    const lot = ids.slice(i, i + 100);
    const r = await db.execute({ sql: `SELECT ${COLONNES} FROM anime WHERE id IN (${lot.map(() => "?").join(",")})`, args: lot });
    await Promise.all(r.rows.map(titreDe).map((t) => sondeTitre(t, parTitre.get(t.id)!).then(() => bilan.titres++)));
  }
  bilan.liste = vus.size;
} else if (LOCAL) {
  /* Plusieurs titres en vol ; le curseur ne depasse que la tete des titres
     FINIS dans l'ordre (un titre coupe par le budget sera repris). */
  let c = await curseur();
  bilan.tourDebut = c.tour;
  const enVol = new Set<Promise<void>>();
  const ordre: { t: Titre; fini: boolean }[] = [];
  let lecture: { pop: number; id: number } = { pop: c.pop, id: c.id }; // derniere ligne LUE
  let avances = 0;
  let coupe = false;
  const avanceTete = async () => {
    while (ordre.length && ordre[0].fini) {
      const { t } = ordre.shift()!;
      c = { pop: t.pop, id: t.id, tour: c.tour };
      if (++avances % 25 === 0) await avance(c);
    }
    // Rien en attente : le curseur peut sauter les lignes ecartees deja lues.
    if (!ordre.length && !coupe) c = { ...lecture, tour: c.tour };
  };
  dehors: while (reste() && !coupe) {
    const f = await fenetre(lecture);
    if (!f.dernier) {
      await Promise.all(enVol);
      await avanceTete();
      if (!coupe && !ordre.length) {
        c = { pop: 2 ** 31, id: 0, tour: c.tour + 1 };
        bilan.finTour = true;
      }
      break;
    }
    for (const t of f.titres) {
      while (enVol.size >= TITRES_EN_VOL) await Promise.race(enVol);
      await avanceTete();
      if (!reste() || coupe) break dehors;
      const place = { t, fini: false };
      ordre.push(place);
      const p: Promise<void> = (async () => {
        const taches = await travail(t);
        if (taches.length && !(await sondeTitre(t, taches))) return void (coupe = true);
        place.fini = true;
        bilan.titres++;
        bilan.catalogue++;
      })()
        .catch((e) => {
          console.log(`  ✗ titre ${t.id} : ${String(e?.message ?? e).slice(0, 100)}`);
          coupe = true;
        })
        .finally(() => enVol.delete(p));
      enVol.add(p);
    }
    lecture = f.dernier;
  }
  await Promise.all(enVol);
  await avanceTete();
  await avance(c);
  bilan.curseur = c;
} else {
  let c = await curseur();
  bilan.tourDebut = c.tour;
  /* UN TOUR COMPLET PAR JOUR (25/12/2026) : chacun relit ep_hosts en entier, et douze par jour
     n'y trouvaient plus que quelques episodes dus. Entre deux, seuls les series en cours et
     les doutes. */
  const dejaFait = !TOUR && c.pop === 2 ** 31 && c.tour > 1 && maintenant() - (c.maj || 0) < 20 * 3600;
  bilan.tourSaute = dejaFait;
  dehors: while (reste() && !dejaFait) {
    const f = await fenetre(c);
    if (!f.dernier) {
      // Bout du catalogue : le tour suivant ne reprendra que ce qui est du.
      c = { pop: 2 ** 31, id: 0, tour: c.tour + 1 };
      bilan.finTour = true;
      await avance(c);
      break;
    }
    for (const t of f.titres) {
      const taches = await travail(t);
      if (taches.length && !(await sondeTitre(t, taches))) break dehors; // titre inacheve : on le reprendra
      bilan.titres++;
      bilan.catalogue++;
      // Le curseur avance tous les 10 titres (une ecriture Turso chacun).
      c = { pop: t.pop, id: t.id, tour: c.tour };
      if (bilan.catalogue % 10 === 0) await avance(c);
      if (!reste()) break dehors;
    }
    // Fenetre finie : on depasse aussi les lignes ecartees (autre tranche, adulte…).
    c = { ...f.dernier, tour: c.tour };
    await avance(c);
  }
  if (!dejaFait) await avance(c);
  bilan.curseur = c;
}

// Fin : les absents encore retenus passent par le temoin.
for (const [s, e] of etats) if (e.absentsRetenus.length) await verifie(s);
/* Ce qui est tombe pendant ce passage, juge d'un coup : la vague entiere est comptee avant de
   retirer le premier episode. */
const credibilite: Record<string, any> = {};
for (const [server, d] of doutes) {
  const tombes = etats.get(server)!.tombes;
  const nouveaux = tombes.filter((a) => !d.doutes.has(`${a.ani}:${a.ep}`));
  for (const a of [...nouveaux, ...tombes.filter((a) => !nouveaux.includes(a))])
    if (d.chute(`${a.ani}:${a.ep}`, a.ani)) ecritures.push({ ani: a.ani, ep: a.ep, server, ok: 0 });
  credibilite[server] = { tombes: tombes.length, ...(await d.ferme()) };
}
await ecrisEnAttente(true);
await Promise.all(enFile);
await ecrisDurees(true);

bilan.sondes = sondes;
bilan.ecrits = ecrits;
if (LOCAL) bilan.megaplayParSec = mpParSec;
if (args["reprendre-out"] && aReprendre.length) {
  appendFileSync(String(args["reprendre-out"]), aReprendre.map((x) => JSON.stringify(x)).join("\n") + "\n");
}
bilan.aReprendre = aReprendre.length;
bilan.appelsWorker = appelsWorker;
bilan.lusEnDirect = lusEnDirect;
bilan.reportes = reportes;
bilan.minutes = Math.round((Date.now() - debut) / 60_000);
bilan.lecteurs = Object.fromEntries(
  Array.from(etats, ([s, e]) => [s, { ...e.bilan, credibilite: credibilite[s], enPauseFin: Date.now() < e.pauseJusqua }]),
);
console.log(`\n${JSON.stringify(bilan, null, 1)}${DRY ? "\n(--dry : rien ecrit)" : ""}`);
if (args.bilan) writeFileSync(String(args.bilan), JSON.stringify(bilan));
process.exit(0);
