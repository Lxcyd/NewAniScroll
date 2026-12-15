/**
 * BANC DE LECTURE PAR ETAGES (15/12/2026, Luc) — /fr/lab/lecture
 *
 * But : partir d'un lecteur NU (une source, une <video>) et rajouter les couches
 * du site une a une, pour voir laquelle coute. Chaque essai pose des reperes
 * (ms depuis le clic) et les garde dans localStorage pour comparer.
 *
 *   etage 0 — /api/v2/source sur le lecteur choisi, hls.js aux reglages d'usine
 *             (HLS natif pour anizone, extraction navigateur pour vidmoly)
 *   etage 1 — + la carte des lecteurs (/api/v2/availability) : choix du lecteur
 *             (`auto`) et adresse deja connue, comme le site
 *   etage 2 — + les reglages hls.js du site (configHls)
 *   etage 3 — + Vidstack, le moteur du lecteur du site, sans habillage
 *   etage 4 — la VRAIE page de lecture (le site choisit son lecteur et fait
 *             tout lui-meme) ; on n'y pose qu'un observateur
 *
 * Rien ici n'est importe par le site : supprimer ce fichier et pages/en/lab/lecture
 * ne change rien ailleurs.
 */

import { requestSource, sourceRequestUrl } from "@/lib/watch/sourceRequest";
import { chargeDispo, parseDispo, presents, type Dispo } from "@/lib/watch/dispo";
import { audioDeDepart, blobMaster, peutLireHlsNatif, pistesNatives } from "@/lib/watch/nativeHls";
import { playbackUrl } from "@/lib/watch/streamUrl";

export type Repere = { nom: string; t: number };
export type Flux =
  | { kind: "hls"; url: string; direct: boolean; server: string; via: string }
  | { kind: "natif"; url: string; server: string; via: string }
  | { kind: "erreur"; message: string; server: string };

export type Essai = {
  cle: string;
  id: number;
  ep: number;
  lecteur: string;
  etage: number;
  depart: "clic" | "page";
  /** performance.now() du clic (0 sur un lien direct : debut de navigation). */
  t0: number;
  quand: number;
  reperes: Repere[];
  flux: Promise<Flux>;
  /** Le lecteur reellement pris (utile en `auto`). */
  server?: string;
};

/** Lecteurs proposes par la liste, en VO (la couverture la plus large). */
export const LECTEURS = ["anizone-vo", "frembed-vo", "voiranime-vidmoly-vo", "animesama-ansembed-vo", "megaplay"];

const cleDe = (id: number, ep: number, lecteur: string, etage: number) => `${id}:${ep}:${lecteur}:${etage}`;

let courant: Essai | null = null;

export function repere(e: Essai, nom: string): void {
  if (e.reperes.some((r) => r.nom === nom)) return;
  e.reperes.push({ nom, t: Math.round(performance.now() - e.t0) });
  (window as any).__banc = e;
  window.dispatchEvent(new CustomEvent("banc:repere"));
}

/** Demarre la resolution (au clic, ou a l'arrivee sur la page). */
export function lance(id: number, ep: number, lecteur: string, etage: number, depart: "clic" | "page", t0 = performance.now()): Essai {
  const e: Essai = {
    cle: cleDe(id, ep, lecteur, etage),
    id,
    ep,
    lecteur,
    etage,
    depart,
    t0,
    quand: Date.now(),
    reperes: [],
    flux: Promise.resolve({ kind: "erreur", message: "", server: lecteur }),
  };
  courant = e;
  repere(e, depart === "clic" ? "clic" : "page");
  e.flux = resous(e).catch((err) => ({ kind: "erreur", message: String(err?.message || err), server: e.server || lecteur }));
  return e;
}

/** L'essai lance au clic pour cette page, sinon un nouveau (lien direct, rechargement). */
export function reprends(id: number, ep: number, lecteur: string, etage: number): Essai {
  if (courant && courant.cle === cleDe(id, ep, lecteur, etage) && performance.now() - courant.t0 < 30_000) return courant;
  // Lien direct : le chrono part du debut de la navigation.
  return lance(id, ep, lecteur, etage, "page", 0);
}

async function resous(e: Essai): Promise<Flux> {
  let server = e.lecteur;
  let data: any = null;
  let via = "source";

  if (e.etage >= 1) {
    // Meme lecture que `chargeDispo`, sans le cache du navigateur en mode froid.
    const d: Dispo | null = froidActif()
      ? await fetch(`/api/v2/availability?aniId=${e.id}&episode=${e.ep}&sub=sub`, { cache: "no-store" } as RequestInit)
          .then((r) => (r.ok ? r.json() : null))
          .then((j) => (j ? parseDispo({ ...j, ok: j.servers }) : null))
          .catch(() => null)
      : await chargeDispo(e.id, e.ep, "sub");
    repere(e, "carte");
    if (server === "auto") server = presents(d)[0] || "";
    if (server && d?.sources?.[server]) {
      data = d.sources[server];
      via = "carte";
    }
  }
  if (!server) return { kind: "erreur", message: "aucun lecteur connu par la carte", server: "auto" };
  if (server === "auto") return { kind: "erreur", message: "« auto » demande l'etage 1 (la carte)", server };
  e.server = server;

  if (!data) {
    const params = { server, aniId: e.id, episode: e.ep, sub: "sub" as const };
    if (froidActif()) {
      /* Meme adresse que le site, mais sans le cache du navigateur (la copie du
         bord de Vercel, elle, reste : c'est celle qu'a le visiteur suivant). */
      const r = await fetch(sourceRequestUrl(params), { cache: "no-store", priority: "high" } as RequestInit);
      repere(e, "source");
      const corps: any = await r.json().catch(() => null);
      if (!r.ok || !corps || corps.absent || corps.error)
        return { kind: "erreur", message: `/source : ${corps?.absent ? "absent" : corps?.error ? "erreur" : r.status}`, server };
      data = corps;
    } else {
      const out = await requestSource(params, { priority: "high" });
      repere(e, "source");
      if (out.kind !== "ok") return { kind: "erreur", message: `/source : ${out.kind}`, server };
      data = out.data;
    }
  } else {
    repere(e, "source (carte)");
  }

  const ce = data.clientExtract;
  if (ce?.type === "vidmoly" && ce.embedUrl) {
    const { extractVidmolyClient } = await import("@/lib/clientVidmoly");
    const r: any = await extractVidmolyClient(ce.embedUrl);
    repere(e, "extraction vidmoly");
    if (!r?.masterUrl) return { kind: "erreur", message: `vidmoly : ${r?.error || "rien"}`, server };
    return { kind: "hls", url: r.masterUrl, direct: true, server, via };
  }

  const s = data.streams?.[0] || data.sources?.[0];
  if (!s) return { kind: "erreur", message: "reponse sans flux", server };
  if (s.native && peutLireHlsNatif() && !pistesNatives()) {
    return { kind: "natif", url: blobMaster(s.native, audioDeDepart(s.native, s.audioLang)), server, via };
  }
  const url = playbackUrl(s, data.referer);
  if (!url) return { kind: "erreur", message: "flux local (episode en plusieurs parties)", server };
  return { kind: "hls", url, direct: !!s.directUrl, server, via };
}

/* ── La <video> suivie ──────────────────────────────────────────────────── */

/** Pose les reperes de cette video ; `fini` a la 1re image. Rend le nettoyage. */
export function suisVideo(e: Essai, v: HTMLVideoElement, fini: () => void): () => void {
  const evts: [string, () => void][] = [
    ["loadedmetadata", () => repere(e, "métadonnées")],
    ["canplay", () => repere(e, "canplay")],
    ["playing", () => repere(e, "playing")],
  ];
  evts.forEach(([n, f]) => v.addEventListener(n, f));
  let vu = false;
  const surImage = () => {
    if (vu) return;
    vu = true;
    repere(e, "1re image");
    fini();
  };
  const vv: any = v;
  if (typeof vv.requestVideoFrameCallback === "function") vv.requestVideoFrameCallback(surImage);
  else v.addEventListener("loadeddata", surImage, { once: true });
  return () => evts.forEach(([n, f]) => v.removeEventListener(n, f));
}

/** Range l'essai apres un tour (les dernieres entrees reseau arrivent apres l'image). */
export function termineApres(e: Essai, quand: (t: Trace) => void = () => {}): void {
  window.setTimeout(() => quand(enregistre(e)), 300);
}

/**
 * ETAGE 4 : la VRAIE page de lecture. On n'y a pas la main : un observateur pose
 * au clic suit la premiere <video> du lecteur (`.vds-player`) qui commence a
 * charger, les apercus et la video cachee de la fiche exceptes. Il se retire
 * seul a la 1re image, ou au bout de 30 s.
 */
export function suisVraiePage(e: Essai): void {
  /* Toutes les <video> du lecteur : si le premier lecteur echoue, le site bascule
     sur un autre, parfois dans une nouvelle balise (essai Spy x Family du 15/12,
     30 s sans image en ne suivant que la premiere). */
  const suivies = new Map<HTMLVideoElement, () => void>();
  let fait = false;
  const clos = () => {
    if (fait) return;
    fait = true;
    document.removeEventListener("loadstart", surDebut, true);
    window.clearTimeout(abandon);
    suivies.forEach((stop) => stop());
    // Les memes etapes que les etages 0-3, lues apres coup dans le minutage reseau.
    reperesReseau(e);
    termineApres(e);
  };
  const surDebut = (ev: Event) => {
    const v = ev.target as HTMLVideoElement;
    if (fait || v?.tagName !== "VIDEO" || !v.closest(".vds-player") || suivies.has(v)) return;
    repere(e, suivies.size ? `lecteur du site : autre video (${suivies.size + 1})` : "lecteur du site : chargement");
    suivies.set(v, suisVideo(e, v, clos));
  };
  document.addEventListener("loadstart", surDebut, true);
  const abandon = window.setTimeout(() => {
    repere(e, "abandon 30 s");
    clos();
  }, 30_000);
}

/**
 * Etage 4 sans observateur dans le lecteur : les etapes se relisent dans le
 * minutage reseau (fin de chaque reponse), avec les noms des etages 0-3 pour
 * comparer ligne a ligne. Premiere playlist = manifeste, deuxieme = playlist de
 * niveau, premiere requete video qui suit = 1er segment. Les reponses servies
 * avant l'arrivee (cache, script d'avance du <head>) comptent a leur fin.
 */
function reperesReseau(e: Essai): void {
  const rs = (performance.getEntriesByType("resource") as PerformanceResourceTiming[])
    .filter((r) => r.startTime >= e.t0 - 5)
    .sort((a, b) => a.responseEnd - b.responseEnd);
  const pose = (nom: string, r?: PerformanceResourceTiming) => {
    if (r && !e.reperes.some((x) => x.nom === nom)) e.reperes.push({ nom, t: Math.round(r.responseEnd - e.t0) });
  };
  pose("carte", rs.find((r) => r.name.includes("/api/v2/availability")));
  pose("source", rs.find((r) => r.name.includes("/api/v2/source")));
  const listes = rs.filter((r) => /\.m3u8(\?|$)|\/m3u8|playlist/.test(r.name) && !r.name.includes("/api/"));
  pose("manifeste", listes[0]);
  pose("playlist niveau", listes[1]);
  const apres = listes[1] || listes[0];
  if (apres) {
    pose(
      "1er segment",
      rs.find(
        (r) =>
          r.startTime >= apres.startTime &&
          !listes.includes(r) &&
          !r.name.includes("/api/") &&
          /^(fetch|xmlhttprequest|video|other)$/.test(r.initiatorType),
      ),
    );
  }
  e.reperes.sort((a, b) => a.t - b.t);
}

/**
 * L'adresse de la vraie page de lecture (forme de lib/anime/watchCta.ts).
 * Avec un lecteur, `?server=` l'impose pour CE chargement seulement, sans rien
 * epingler (pages/en/anime/watch/[...info].js, point 0 du choix) ; « site » ou
 * « auto » laisse la page choisir comme pour un visiteur.
 */
export const vraiePage = (id: number, ep: number, lecteur: string) => {
  const impose = lecteur !== "auto" && lecteur !== "site";
  return `/en/anime/watch/${id}/banc?id=${impose ? lecteur : "site"}-${id}-${ep}&num=${ep}${impose ? `&server=${lecteur}` : ""}`;
};

/** Un essai d'etage 4 : pas de resolution a nous, le site fait la sienne. */
export function lanceVraiePage(id: number, ep: number, lecteur: string): Essai {
  const e: Essai = {
    cle: cleDe(id, ep, lecteur, 4),
    id,
    ep,
    lecteur,
    etage: 4,
    depart: "clic",
    t0: performance.now(),
    quand: Date.now(),
    reperes: [],
    flux: Promise.resolve({ kind: "erreur", message: "", server: lecteur }),
    server: lecteur === "site" ? undefined : lecteur,
  };
  repere(e, "clic");
  /* Le navigateur ne garde que 250 entrees de minutage : la vraie page (images,
     scripts) les remplit avant la video, et les etapes de reperesReseau manquent. */
  performance.clearResourceTimings();
  performance.setResourceTimingBufferSize(3000);
  suisVraiePage(e);
  return e;
}

/* ── Repartir a froid ───────────────────────────────────────────────────── */

/**
 * Les fichiers des CDN video ne se VIDENT pas depuis la page : Clear-Site-Data
 * ne touche que notre origine (mesure du 15/12, 7 reponses frembed sur 11 encore
 * servies par le disque). On les CONTOURNE : hls.js passe par fetch, en
 * `no-store`. Rien a faire pour le HLS natif (anizone) ni pour la vraie page
 * (etage 4) : profil neuf, fenetre privee ou « Disable cache » des DevTools.
 */
export function reglagesFroids(FetchLoader: any): Record<string, any> {
  return {
    loader: FetchLoader,
    fetchSetup: (ctx: any, init: any) => new Request(ctx.url, { ...init, cache: "no-store" }),
  };
}

/** Le mode froid est-il actif (reglage de la liste, oui par defaut) ? */
export function froidActif(): boolean {
  try {
    return JSON.parse(localStorage.getItem("banc:lecture:reglages") || "{}").froid !== false;
  } catch {
    return true;
  }
}

/** Ce que le site APPREND en lisant (debit, classement, dernier lecteur qui a
    marche, echecs...) : vide a chaque retour sur la liste. Les PREFERENCES
    (langues, lecteur choisi a la main) et la progression restent. */
const MEMOIRES_LOCALES = [
  "aniscroll:hlsBandwidth",
  "srv:frembed",
  "aniscroll:serverPerf",
  "aniscroll:serverPerf:shared",
  "aniscroll:echecsLecture",
  "aniscroll:earlyPick",
  "aniscroll:animeHost",
  "aniscroll:aired-ahead",
];
const MEMOIRES_SESSION = ["aniscroll:image", "aniscroll:natif"];
/** Caches d'API du service worker (next.config.js) ; ceux du code restent. */
const CACHES_SW = ["apis", "apis-static", "others"];

/** Caches d'API du service worker et memoires de lecture. Rend ce qui a ete
    fait, pour l'afficher. PAS de Clear-Site-Data : essaye le 15/12, il bloquait
    la page plusieurs secondes et laissait les fichiers des CDN en place (le
    cache HTTP de Chrome est partitionne par site, il ne vide que notre
    origine). Les fichiers video sont contournes (`reglagesFroids`). */
export async function videTout(): Promise<string[]> {
  const fait: string[] = [];
  try {
    let n = 0;
    for (const nom of CACHES_SW) if (await caches.delete(nom)) n++;
    fait.push(`service worker (${n} cache${n > 1 ? "s" : ""})`);
  } catch {
    /* pas de Cache Storage */
  }
  let n = 0;
  for (const k of MEMOIRES_LOCALES) {
    if (localStorage.getItem(k) != null) n++;
    localStorage.removeItem(k);
  }
  for (const k of MEMOIRES_SESSION) sessionStorage.removeItem(k);
  fait.push(`mémoires de lecture (${n})`);
  return fait;
}

/* ── Historique ─────────────────────────────────────────────────────────── */

export type Trace = Omit<Essai, "flux"> & { requetes: { nom: string; debut: number; duree: number }[] };
const CLE_HISTO = "banc:lecture:v1";

export function historique(): Trace[] {
  try {
    return JSON.parse(localStorage.getItem(CLE_HISTO) || "[]");
  } catch {
    return [];
  }
}

/** Les requetes reseau parties depuis le clic (source, carte, manifestes, segments). */
export function requetesDepuis(t0: number): Trace["requetes"] {
  return (performance.getEntriesByType("resource") as PerformanceResourceTiming[])
    .filter((r) => r.startTime >= t0 - 5 && /\/api\/v2\/|\.m3u8|\.ts(\?|$)|\.m4s|\.mp4|seg-|embed|proxy/.test(r.name))
    .slice(0, 25)
    .map((r) => ({
      nom: r.name.replace(/^https?:\/\//, "").slice(0, 90),
      debut: Math.round(r.startTime - t0),
      duree: Math.round(r.duration),
    }));
}

export function enregistre(e: Essai): Trace {
  const { flux: _f, ...reste } = e;
  const t: Trace = { ...reste, requetes: requetesDepuis(e.t0) };
  try {
    localStorage.setItem(CLE_HISTO, JSON.stringify([t, ...historique()].slice(0, 40)));
  } catch {
    /* plein : tant pis */
  }
  (window as any).__bancFini = t;
  return t;
}

export function videHistorique(): void {
  localStorage.removeItem(CLE_HISTO);
}
