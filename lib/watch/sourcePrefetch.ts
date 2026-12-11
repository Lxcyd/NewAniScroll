/**
 * Shared client-side cache for prefetched episode sources.
 *
 * The anime info page warms the source for the "Watch" target (megaplay,
 * resume episode) in the background. When the user then opens the watch page,
 * it reads the already-resolved source from here instead of re-issuing the
 * /api/v2/source request + waiting on extraction — so playback starts almost
 * immediately.
 *
 * Keyed by `${aniId}:${episode}:${server}:${sub|dub}`. Entries are short-lived
 * (source URLs carry rotating tokens) — we expire them after a few minutes so
 * a stale token never reaches the player.
 */

import { requestSource } from "./sourceRequest";
import { peekWarmVidmoly } from "../clientVidmoly";
import { bandwidthKey, pickStartVariant } from "./hlsBandwidth";
import { playbackUrl, preconnectOrigin, proxied } from "./streamUrl";
import { manifesteEnMemoire } from "./hlsPreload";
import { getResumeTime } from "./progress";
import { prechargeSegment } from "./segmentPreload";
import { prechargeNatif } from "./nativeHls";
import { sleep } from "@/lib/utils/sleep";

type CacheEntry = { data: any; at: number };

const TTL_MS = 5 * 60 * 1000; // 5 minutes — well under typical token lifetimes.
const store = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<any>>();

export function sourceKey(
  aniId: number | string,
  episode: number | string,
  server: string,
  sub: "sub" | "dub",
): string {
  return `${aniId}:${episode}:${server}:${sub}`;
}

/** Read a fresh prefetched source, or null if absent/expired. */
export function getPrefetchedSource(key: string): any | null {
  const e = store.get(key);
  if (!e) return null;
  if (Date.now() - e.at > TTL_MS) {
    store.delete(key);
    return null;
  }
  return e.data;
}

export function setPrefetchedSource(key: string, data: any) {
  store.set(key, { data, at: Date.now() });
}

/**
 * Drop every cached source for an anime. Called when the user leaves the info
 * page that warmed them — we don't want a watch page reached later (with a
 * possibly rotated token) reading a stale entry, and there's no reason to keep
 * the memory around once the page that prefetched them is gone.
 *
 * Keys are `${aniId}:${episode}:${server}:${sub}`, so a prefix match on
 * `${aniId}:` covers every episode/server/sub combo we warmed for it.
 */
export function clearPrefetchedSourcesFor(aniId: number | string): void {
  const prefix = `${aniId}:`;
  Array.from(store.keys()).forEach((key) => {
    if (key.startsWith(prefix)) store.delete(key);
  });
  planned.delete(String(aniId));
}

/**
 * Le serveur que la page info a decide de prechauffer pour cet anime.
 *
 * Les deux pages resolvent le meme serveur avec les memes fonctions, sauf que la
 * page info affine son choix avec l'instantane de disponibilite — un GET qu'on
 * ne veut PAS mettre devant le premier chargement de la page de lecture. Sans ce
 * relais, les deux pages pouvaient donc choisir deux hotes differents de la meme
 * langue, et le prechauffage (lourd) etait perdu : la page de lecture attendait
 * une extraction a froid alors qu'une source resolue dormait a cote.
 *
 * En memoire, meme onglet, meme duree de vie que les sources prechauffees
 * (purge en quittant la page info sans aller regarder).
 */
/* Ce relais porte un VERDICT, pas un pari.
 *
 * Il ne transportait qu'un nom de serveur, ecrit AVANT le moindre test — la
 * page de lecture l'ouvrait donc sur parole. Cas signale le 20/09/2026 : dix
 * secondes passees sur la page info, clic, frembed demarre, echoue, vidmoly
 * prend le relais. On avait tout le temps de savoir, et on le savait peut-etre
 * deja : l'information etait simplement jetee.
 *
 * Trois champs, donc :
 *   planned  — le candidat ;
 *   verifie  — a-t-il ete PROUVE jouable (manifeste ET segment) ;
 *   recales  — ceux que la chaine a prouves morts, pour que la page de lecture
 *              ne les ouvre pas a son tour.
 * Un candidat non verifie reste un indice utile (clic en deux secondes), il
 * cesse seulement d'etre presente comme une certitude.
 */
type Pari = { planned: string; verifie: boolean; recales: Set<string> };

const planned = new Map<string, Pari>();

function pari(aniId: number | string): Pari {
  const k = String(aniId);
  let p = planned.get(k);
  if (!p) {
    p = { planned: "", verifie: false, recales: new Set() };
    planned.set(k, p);
  }
  return p;
}

/** Le candidat sur lequel on mise, sans preuve encore. */
export function setPlannedServer(aniId: number | string, server: string): void {
  if (!server) return;
  const p = pari(aniId);
  // Un candidat VERIFIE ne se fait pas deloger par un simple pari.
  if (p.verifie) return;
  p.planned = server;
}

/** Ce lecteur a rendu un flux reellement jouable pour cet anime. */
export function setVerifiedServer(aniId: number | string, server: string): void {
  if (!server) return;
  const p = pari(aniId);
  p.planned = server;
  p.verifie = true;
  p.recales.delete(server);
}

/** Ce lecteur a ete prouve mort : la page de lecture ne doit pas l'ouvrir. */
export function markPlannedFailed(aniId: number | string, server: string): void {
  if (!server) return;
  const p = pari(aniId);
  p.recales.add(server);
  if (p.planned === server && !p.verifie) p.planned = "";
}

export function getPlannedServer(aniId: number | string | null | undefined): string {
  if (aniId == null) return "";
  return planned.get(String(aniId))?.planned || "";
}

/** `true` seulement si le serveur annonce a ete prouve jouable. */
export function isPlannedVerified(aniId: number | string | null | undefined): boolean {
  if (aniId == null) return false;
  return planned.get(String(aniId))?.verifie === true;
}

/** Les lecteurs que la page info a prouves morts pour cet anime. */
export function getPlannedFailures(
  aniId: number | string | null | undefined,
): string[] {
  if (aniId == null) return [];
  return Array.from(planned.get(String(aniId))?.recales || []);
}

/** La resolution deja en vol pour cette cle (survol d'un lien de lecture,
    prechauffage de la fiche), ou null : la page de lecture la rejoint au lieu
    d'en lancer une seconde, identique (11/12/2026). */
export function sourceEnVol(key: string): Promise<any | null> | null {
  return inflight.get(key) ?? null;
}

/**
 * Resolve a source via /api/v2/source and cache it. Deduplicates concurrent
 * calls for the same key (the prefetch + the watch page can race). Returns the
 * source payload, or null on failure (caller falls back to its own fetch).
 *
 * `priority: "low"` keeps the prefetch from competing with the info page's own
 * above-the-fold requests (images, metadata) for the connection pool.
 */
export async function resolveSource(
  params: {
    aniId: number;
    episode: number;
    server: string;
    sub: "sub" | "dub";
    title?: string;
    mediaMeta?: any;
  },
  opts: { priority?: "high" | "low" | "auto"; signal?: AbortSignal } = {},
): Promise<any | null> {
  const key = sourceKey(params.aniId, params.episode, params.server, params.sub);
  const cached = getPrefetchedSource(key);
  if (cached) return cached;
  const existing = inflight.get(key);
  if (existing) return existing;

  const p = requestSource(
    {
      server: params.server,
      aniId: params.aniId,
      episode: params.episode,
      sub: params.sub,
      title: params.title,
      malId: params.mediaMeta?.idMal ?? null,
    },
    { signal: opts.signal, priority: opts.priority || "auto" },
  )
    .then((out) => {
      if (out.kind !== "ok") return null;
      setPrefetchedSource(key, out.data);
      return out.data;
    })
    .catch(() => null)
    .finally(() => {
      inflight.delete(key);
    });

  inflight.set(key, p);
  return p;
}

/**
 * Chauffe le lecteur qu'on va ouvrir — et seulement lui, tant qu'il tient.
 *
 * La page info n'en prechauffait qu'UN : s'il ne repondait pas, personne ne
 * prenait le relais et la page de lecture repartait a froid, sur le lecteur le
 * plus lent du lot. Prechauffer les huit, a l'inverse, c'etait huit scrapes
 * (le poste le plus cher du site) par visite d'une page que la plupart des
 * gens quittent sans rien regarder.
 *
 * Entre les deux : une chaine. Le candidat n°1 part seul ; le n°2 ne part que
 * si le n°1 est MORT (absence, hote a terre, flux injouable) ou DOUTEUX (rien
 * au bout de DOUTE_MS) — et dans ce dernier cas les deux courent ensemble,
 * parce qu'un candidat lent n'est pas forcement perdu.
 *
 * `onPlanned` recoit le meilleur candidat SAIN connu a cet instant, et peut
 * donc etre appele deux fois : le n°2 s'annonce, puis le n°1 finit par
 * repondre et reprend la main — il etait mieux classe, c'est lui qu'on veut.
 */
const DOUTE_MS = 2500;

export async function warmChain(
  candidats: string[],
  params: { aniId: number; episode: number; sub: "sub" | "dub"; title?: string; mediaMeta?: any },
  opts: {
    signal?: AbortSignal;
    onPlanned?: (server: string) => void;
    onFailed?: (server: string) => void;
    onStream?: (server: string, data: any) => void;
    max?: number;
    /** Telecharger le segment ENTIER du lecteur retenu (ordinateur, des la
        fiche) plutot que 256 Ko de sonde. */
    plein?: boolean;
  } = {},
): Promise<void> {
  const liste = candidats.filter(Boolean).slice(0, opts.max ?? 3);
  // La ou la lecture reprendra : c'est ce segment-la qu'on chauffe.
  const at = getResumeTime(params.aniId, params.episode);
  let meilleurRang = Infinity;

  const tenter = async (server: string, rang: number): Promise<boolean> => {
    /* SANS le signal (10/12/2026). L'effet de la fiche se relance quand
       progression et statut arrivent ; il annulait alors la resolution en vol,
       la relance retombait sur cette promesse annulee (`inflight`), lisait
       `null`, et declarait le lecteur MORT — ansembed ecarte a tort, mesure
       au CDP sur dev. Annuler cote client n'epargne rien au serveur ; laisser
       finir permet a la relance de reprendre la meme requete. */
    const data = await resolveSource({ ...params, server }, { priority: "high" });
    if (opts.signal?.aborted) return false;
    if (!data) {
      opts.onFailed?.(server);
      return false;
    }
    // Le flux lui-meme, pas seulement sa resolution : une source qui pointe sur
    // un manifeste mort est un lecteur mort, et on a de quoi le savoir ici.
    opts.onStream?.(server, data);
    /* Y COMPRIS pour l'extraction navigateur, qu'on tenait pour saine sans rien
       verifier : on attend son master (l'extraction est deja lancee par
       `onStream`, on ne fait que lire son resultat) puis on le traite comme
       n'importe quel flux direct. Sans ca, le seul lecteur qu'on ne validait
       pas etait celui par defaut. */
    let ok: boolean;
    const ce = data.clientExtract;
    if (ce?.type === "vidmoly" && ce.embedUrl) {
      const master = await peekWarmVidmoly(ce.embedUrl);
      ok = master
        ? await warmStream(
            { streams: [{ url: master, isM3U8: true, directUrl: true }] },
            opts.signal,
            { at, plein: opts.plein },
          )
        : false;
    } else if (ce) {
      // Multipart : on ne prechauffe pas, mais on ne le declare pas mort non plus.
      ok = true;
    } else {
      ok = await warmStream(data, opts.signal, { at, plein: opts.plein });
    }
    if (opts.signal?.aborted) return false;
    if (!ok) {
      opts.onFailed?.(server);
      return false;
    }
    if (rang < meilleurRang) {
      meilleurRang = rang;
      opts.onPlanned?.(server);
    }
    return true;
  };

  const enCours: Promise<boolean>[] = [];
  for (let i = 0; i < liste.length; i++) {
    const essai = tenter(liste[i], i);
    enCours.push(essai);
    // Mort tout de suite, ou muet passe le delai : on lance le suivant. Un
    // `race` contre une minuterie, pour ne pas attendre un candidat qui ne
    // repondra peut-etre jamais.
    const verdict = await Promise.race([
      essai.then((ok) => (ok ? "ok" : "mort")),
      sleep(DOUTE_MS).then(() => "doute" as const),
    ]);
    if (verdict === "ok" || opts.signal?.aborted) return;
  }
  await Promise.allSettled(enCours);
}

/**
 * Chauffe un flux ET dit s'il est SAIN. Deux usages, un seul aller-retour : on
 * lisait deja le manifeste, il suffisait d'en retenir le verdict.
 *
 * `true`  — manifeste lu (et, si c'est un master, sa variante de depart).
 * `false` — l'hote a refuse ou n'a rien rendu d'exploitable : l'appelant passe
 *           au lecteur suivant SANS attendre que le lecteur monte et echoue.
 *
 * Deux corrections par rapport a la version d'origine :
 *   - la premiere URI d'un MASTER est une playlist de VARIANTE, pas un
 *     segment : on descendait donc « les 256 Ko du premier segment » sur un
 *     fichier texte de 300 octets, et rien n'etait chauffe. On descend
 *     maintenant jusqu'au vrai segment, par la variante qu'hls.js demandera
 *     (cf. pickStartVariant) ;
 *   - un flux proxifie se chauffe par le Worker quand on le demande
 *     explicitement (`viaProxy`), puisque c'est le seul chemin que la lecture
 *     lit. Par defaut on s'en abstient : 256 Ko de video tires par le Worker
 *     sur une page info que le visiteur peut ne jamais quitter, ce serait un
 *     cout pour rien. Au moment du doute, en revanche, la personne regarde
 *     deja — et la bascule doit etre instantanee.
 */
export async function warmStream(
  streamData: any,
  signal?: AbortSignal,
  opts: { viaProxy?: boolean; at?: number; plein?: boolean } = {},
): Promise<boolean> {
  const source = streamData?.sources?.[0] ?? streamData?.streams?.[0];
  if (!source?.url) return false;
  /* LECTURE NATIVE (anizone, 25/11/2026). Le CDN n'accepte un fetch() que
     depuis https://anizone.to : lire le master ici echoue TOUJOURS (CORS), et
     ce `false` faisait basculer de lecteur alors que le <video> natif, lui,
     lit sans CORS. Rien a VERIFIER d'ici : tenu pour sain. Mais on peut
     remplir le cache HTTP en no-cors (cf. prechargeNatif, 11/12/2026) : les
     playlists toujours, le premier segment quand le clic est proche (`plein`)
     et que la lecture part du debut. */
  if (source.native) {
    prechargeNatif(source, { segments: !!opts.plein && !(opts.at && opts.at > 0) });
    return true;
  }
  const direct = source.directUrl === true;
  /* Flux proxifie, sans `viaProxy` : rien a chauffer (on ne paie pas le Worker
     pour une fiche qu'on quittera peut-etre), mais rien a conclure non plus —
     la source a ete RESOLUE. Rendre `false` le declarait mort et faisait
     basculer de lecteur sans raison (10/12/2026). */
  if (!direct && !opts.viaProxy) return true;
  const depart = playbackUrl(source, streamData?.referer);
  if (!depart) return false;
  // On ouvre la connexion tout de suite : elle servira a la lecture elle-meme.
  preconnectOrigin(depart);
  /* Dans les MEMES conditions que la lecture. Le lecteur pose
     `referrerPolicy = "no-referrer"` sur le <video> d'un flux direct
     (cf. `directPlaybackRef` dans UniversalPlayer) parce que plusieurs CDN
     refusent un Referer ; valider avec le notre reviendrait a prouver un
     chemin que personne n'emprunte. */
  const commeLeLecteur = (extra: any = {}) => ({
    priority: "low",
    signal,
    ...(direct ? { referrerPolicy: "no-referrer" as const } : null),
    ...extra,
  });
  if (!/\.m3u8(\?|$)/i.test(source.url)) {
    // MP4 progressif (sibnet) : un bout du fichier suffit a dire s'il repond.
    try {
      const res = await fetch(
        depart,
        commeLeLecteur({ headers: { Range: "bytes=0-262143" } }) as any,
      );
      return res.ok || res.status === 206;
    } catch {
      return false;
    }
  }
  /* Le manifeste est peut-etre deja en memoire : `prechargeManifeste` le tire
     des que l'extraction rend l'adresse du master, master ET variantes
     (lib/watch/hlsPreload.ts). On le relisait quand meme par le reseau — deux
     allers-retours CDN, sur la page info, pour des octets qu'on tenait deja.
     La cle est l'URL exacte, et elle ne coincide que sur un flux DIRECT : c'est
     precisement le cas ou cette fonction travaille par defaut (`!direct &&
     !viaProxy` sort plus haut). Un flux proxifie repasse donc par le reseau,
     comme avant. */
  const litManifeste = async (url: string): Promise<string | null> => {
    const memoire = manifesteEnMemoire(url);
    if (memoire) return memoire;
    const r = await fetch(url, commeLeLecteur() as any);
    return r.ok ? await r.text() : null;
  };
  try {
    const text = await litManifeste(depart);
    if (text === null) return false;
    if (!/^#EXTM3U/.test(text.trimStart())) return false;
    const absolu = (uri: string) =>
      uri.startsWith("http") ? uri : new URL(uri, source.url).toString();
    // Master : on descend par la variante qu'hls.js demandera en premier.
    const variante = pickStartVariant(text, bandwidthKey(source.url, direct));
    let playlist = text;
    let baseUrl = source.url;
    if (variante) {
      const url = absolu(variante);
      baseUrl = url;
      const p = await litManifeste(
        direct ? url : proxied(url, source.referer || streamData?.referer),
      );
      if (p === null) return false;
      playlist = p;
    }
    /* Le segment qui sera JOUE, pas forcement le premier : sur une reprise ou
       un lien `?t=`, hls.js part du segment qui couvre `at` (`startPosition`).
       Chauffer le premier, c'etait tirer 256 Ko que le lecteur ne demandera
       pas. On cumule les `#EXTINF` jusqu'a depasser la cible. */
    let premier: string | undefined;
    let dernier: string | undefined;
    let cumul = 0;
    let duree = 0;
    for (const l of playlist.split("\n").map((x) => x.trim())) {
      if (l.startsWith("#EXTINF:")) duree = parseFloat(l.slice(8)) || 0;
      if (!l || l.startsWith("#")) continue;
      dernier = l;
      cumul += duree;
      duree = 0;
      if (cumul > (opts.at || 0)) {
        premier = l;
        break;
      }
    }
    premier = premier || dernier;
    if (!premier) return false;
    const segUrl = premier.startsWith("http")
      ? premier
      : new URL(premier, baseUrl).toString();
    /* 256 Ko : de quoi amorcer le cache d'edge sur l'ouverture de la lecture,
       sans tirer le segment entier. Et on JUGE cette reponse : elle etait
       avalee par un `.catch(() => {})` suivi d'un `return true`, si bien qu'un
       hote dont le manifeste repond et dont les SEGMENTS sont refuses (403 du
       CDN) passait pour sain. C'est exactement la panne frembed du 20/09 : la
       page info donnait son feu vert a un lecteur qui ne pouvait pas jouer. */
    /* LE SEGMENT ENTIER (10/12/2026, `plein`) : c'est celui que le lecteur
       demandera en premier, il le prendra en memoire (lib/watch/segmentPreload)
       — la video est prete au clic. Flux direct seulement : jamais 10 Mo par
       le Worker. Meme verdict que la sonde : le CDN sert ses segments. */
    if (opts.plein && direct) {
      return prechargeSegment(segUrl, commeLeLecteur() as any);
    }
    try {
      const seg = await fetch(
        direct ? segUrl : proxied(segUrl, source.referer || streamData?.referer),
        commeLeLecteur({ headers: { Range: "bytes=0-262143" } }) as any,
      );
      return seg.ok || seg.status === 206;
    } catch {
      return false;
    }
  } catch {
    // Annulation (depart de la page) comprise : rien a conclure sur l'hote,
    // mais rien a chauffer non plus.
    return false;
  }
}

/**
 * L'INTENTION DE REGARDER (survol, doigt sur « Regarder ») : tout ce qu'il faut
 * pour que la video soit prete au clic, sur le lecteur que la fiche a retenu
 * (10/12/2026). L'extraction navigateur et les manifestes ne valent qu'une
 * minute : ils sont refaits s'il le faut (l'appelant ne repasse pas avant 40 s),
 * et le segment ENTIER est telecharge — sur mobile, c'est ici qu'il part
 * (decision de Luc : ordinateur des la fiche, mobile a l'intention).
 */
export async function chaufferPourClic(
  aniId: number,
  episode: number,
  sub: "sub" | "dub" = "sub",
): Promise<void> {
  const server = getPlannedServer(aniId);
  if (!server) return;
  const data = getPrefetchedSource(sourceKey(aniId, episode, server, sub));
  if (!data) return;
  const at = getResumeTime(aniId, episode);
  const ce = data.clientExtract;
  if (ce?.type === "vidmoly" && ce.embedUrl) {
    const { warmVidmolyClient } = await import("../clientVidmoly");
    warmVidmolyClient(ce.embedUrl, { maxAgeMs: 40_000 });
    const master = await peekWarmVidmoly(ce.embedUrl);
    if (master) await warmStream({ streams: [{ url: master, isM3U8: true, directUrl: true }] }, undefined, { at, plein: true });
    return;
  }
  if (!ce) await warmStream(data, undefined, { at, plein: true });
}
