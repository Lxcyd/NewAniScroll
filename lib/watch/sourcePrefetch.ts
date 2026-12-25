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
import { dispoDemandee, ecarteSourceCarte, sourceCarte } from "./dispo";
import { peekWarmVidmoly } from "../clientVidmoly";
import { bandwidthKey, pickStartVariant } from "./hlsBandwidth";
import { playbackUrl, preconnectOrigin } from "./streamUrl";
import { lisManifeste } from "./hlsPreload";
import { getResumeTime } from "./progress";
import { DEBUT_PARTIEL_S, noteDebit, prechargeSegment, prechargeSegmentDebut, reprendsSegments, segmentEnMemoire } from "./segmentPreload";
import { progressifActif } from "./hlsConfig";
import { chauffeNatif, prechargeNatif, prechargeVideoNative } from "./nativeHls";
import { gardeVideoHls, peutGarderHls } from "./hlsGarde";
import { estGardee, estPrise } from "./videoGardee";
import { premiereImage, prepareImage, retiensImage } from "./premiereImage";
import { sleep } from "@/lib/utils/sleep";

type CacheEntry = { data: any; at: number };

const TTL_MS = 5 * 60 * 1000; // 5 minutes — well under typical token lifetimes.
const store = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<any>>();
/** Les appels /source eux-memes, encore en route quand la carte a deja repondu. */
const requetes = new Map<string, Promise<any>>();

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
  if (e && Date.now() - e.at <= TTL_MS) return e.data;
  if (e) store.delete(key);
  /* Sinon celle que la carte des lecteurs donne deja (lib/watch/dispo.ts) :
     une adresse stable, aucun appel au serveur. */
  const [ani, ep, server, sub] = key.split(":");
  return sourceCarte(ani, ep, server, sub);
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

/** Un autre episode se prepare : les verdicts du precedent ne valent plus. */
export function oubliePari(aniId: number | string): void {
  planned.delete(String(aniId));
}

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
 * LA CARTE OU /SOURCE, LE PREMIER DES DEUX (14/12/2026).
 *
 * /source part quand la carte tarde (150 ms), et on attendait ensuite SA reponse
 * jusqu'au bout : 0,8 a 2 s mesurees, alors que la carte, arrivee entre-temps
 * (0,13 a 0,5 s), portait deja l'adresse. Une carte sans adresse ne change
 * rien : /source decide, comme avant. `rend` met l'adresse dans la forme
 * que l'appelant attend.
 */
export function ouCarte<T>(
  requete: Promise<T>,
  cle: { aniId: number | string; episode: number | string; server: string; sub: "sub" | "dub" },
  rend: (data: any) => T,
): Promise<T> {
  const carte = dispoDemandee(cle.aniId, cle.episode, cle.sub);
  if (!carte) return requete;
  return new Promise<T>((resolve, reject) => {
    requete.then(resolve, reject);
    void carte.then(() => {
      const data = sourceCarte(cle.aniId, cle.episode, cle.server, cle.sub);
      if (data) resolve(rend(data));
    });
  });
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
  // La carte avait gagne, son adresse n'a pas joue : /source est deja en route.
  const enRoute = requetes.get(key);
  if (enRoute) return enRoute;

  /* La carte EN VOL d'abord, 150 ms au plus (15/12/2026, diagnostic D) : elle
     porte souvent l'adresse (anizone, vidmoly, frembed), et /source partait
     quand meme — une invocation et un scrape pour rien. lanceLecture le
     faisait deja ; la chaine de prechauffe et la page de lecture non. */
  const carteEnVol = dispoDemandee(params.aniId, params.episode, params.sub);
  if (carteEnVol) {
    const p = Promise.race([carteEnVol, new Promise((r) => setTimeout(r, 150))])
      .then(() => getPrefetchedSource(key) || lanceSource(params, opts, key))
      .finally(() => {
        if (inflight.get(key) === p) inflight.delete(key);
      });
    inflight.set(key, p);
    return p;
  }
  return lanceSource(params, opts, key);
}

function lanceSource(
  params: Parameters<typeof resolveSource>[0],
  opts: Parameters<typeof resolveSource>[1] = {},
  key: string,
): Promise<any | null> {
  const enRoute = requetes.get(key);
  if (enRoute) return enRoute;
  const requete = requestSource(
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
      requetes.delete(key);
    });
  requetes.set(key, requete);

  const p = ouCarte(requete, params, (data) => data).finally(() => {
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
    /** Telecharger le debut ENTIER (~10 s, video et son) du lecteur retenu
        (ordinateur, des la fiche) plutot que 256 Ko de sonde. Un flux
        proxifie (megaplay) aussi : master, variante et UN segment, les trois
        requetes Worker que le lecteur ferait au clic (12/12/2026). */
    plein?: boolean;
    /** Delai avant de lancer le candidat suivant en parallele. */
    douteMs?: number;
  } = {},
): Promise<void> {
  const liste = candidats.filter(Boolean).slice(0, opts.max ?? 3);
  // La ou la lecture reprendra : c'est ce segment-la qu'on chauffe.
  const at = getResumeTime(params.aniId, params.episode);
  let meilleurRang = Infinity;

  const tenter = async (server: string, rang: number, encore = false): Promise<boolean> => {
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
    const retenu = () => rang <= meilleurRang && !opts.signal?.aborted;
    const image = sourceKey(params.aniId, params.episode, server, params.sub);
    const ce = data.clientExtract;
    if (ce?.type === "vidmoly" && ce.embedUrl) {
      /* Sans `onStream` (survol d'un lien), personne n'avait lance l'extraction :
         ansembed passait pour mort et rien n'etait prepare (12/12/2026). */
      (await import("../clientVidmoly")).warmVidmolyClient(ce.embedUrl);
      const master = await peekWarmVidmoly(ce.embedUrl);
      ok = master
        ? await warmStream(
            { streams: [{ url: master, isM3U8: true, directUrl: true }] },
            opts.signal,
            { at, plein: opts.plein, image, serveur: server, retenu },
          )
        : false;
    } else if (ce) {
      // Multipart : on ne prechauffe pas, mais on ne le declare pas mort non plus.
      ok = true;
    } else {
      ok = await warmStream(data, opts.signal, { at, plein: opts.plein, viaProxy: opts.plein, image, serveur: server, retenu });
    }
    if (opts.signal?.aborted) return false;
    /* L'adresse de nos copies ne rend rien : /source, qui la controle, une fois,
       avant de declarer ce lecteur mort. Flux direct compris depuis que la carte
       porte l'adresse frembed (domaine CDN tournant, 15/12/2026). */
    if (!ok && data.carte && !encore) {
      ecarteSourceCarte(params.aniId, params.episode, server, params.sub);
      return tenter(server, rang, true);
    }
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
    /* Un candidat lance « en doute » a pu aboutir pendant qu'on attendait le
       suivant : on n'en lance pas un de plus (15/12/2026, banc : ansembed prouve a
       2,5 s, frembed-vo lance quand meme a 4,9 s, un /source et un segment pour
       rien). */
    if (meilleurRang < Infinity) return;
    const essai = tenter(liste[i], i);
    enCours.push(essai);
    // Mort tout de suite, ou muet passe le delai : on lance le suivant. Un
    // `race` contre une minuterie, pour ne pas attendre un candidat qui ne
    // repondra peut-etre jamais.
    const verdict = await Promise.race([
      essai.then((ok) => (ok ? "ok" : "mort")),
      sleep(opts.douteMs ?? DOUTE_MS).then(() => "doute" as const),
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
  opts: {
    viaProxy?: boolean;
    at?: number;
    plein?: boolean;
    /** Cle sous laquelle garder la premiere image decodee (`sourceKey`), en
        `plein` seulement (cf. lib/watch/premiereImage). */
    image?: string;
    /** Le lecteur : sa configuration hls.js (cf. lib/watch/hlsGarde). */
    serveur?: string;
    /** Faux : un lecteur mieux classe a repondu entre-temps, c'est SA video
        cachee qu'on garde (une seule a la fois). */
    retenu?: () => boolean;
  } = {},
): Promise<boolean> {
  const source = streamData?.sources?.[0] ?? streamData?.streams?.[0];
  if (!source?.url) return false;
  /* LECTURE NATIVE (anizone, 25/11/2026). Le CDN n'accepte un fetch() que
     depuis https://anizone.to : lire le master ici echoue TOUJOURS (CORS), et
     ce `false` faisait basculer de lecteur alors que le <video> natif, lui,
     lit sans CORS. Rien a VERIFIER d'ici : tenu pour sain. Mais on peut
     remplir le cache HTTP : les playlists toujours (`prechargeNatif`), et les
     images par un lecteur invisible en `plein` (`prechargeVideoNative`). */
  if (source.native) {
    const { image, at = 0 } = opts;
    const manque = image && !premiereImage(image, at);
    if (opts.plein && (opts.retenu?.() ?? true)) {
      chauffeNatif(source, at);
      prechargeVideoNative(source, at, image || "", manque ? (v) => retiensImage(image, at, v) : undefined);
    } else prechargeNatif(source);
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
  // La video cachee (ou deja passee au lecteur) a tout : ne rien retelecharger.
  if (opts.plein && opts.image && (estGardee(opts.image, opts.at || 0, depart) || estPrise(opts.image))) return true;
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
  /* ADRESSES DEVINEES (16/12/2026, plan lecture rapide, etape 1) : sur le
     reseau vmpx/vmptp (ansembed, vidmoly), master, playlist de la variante et
     segments partagent le meme dossier et le meme jeton ; on les demandait
     l'un APRES l'autre (master 150-1000 ms, playlist 120-270, segment ensuite).
     La playlist et le debut du 1er segment partent maintenant AVEC le master.
     Deviner faux ne coute qu'une petite requete (et au plus DEVINE_OCTETS) :
     la suite lit le vrai master et ne prend la memoire que si l'adresse
     concorde. */
  const devine = direct && opts.plein ? devineVmpx(depart) : null;
  if (devine) {
    void lisManifeste(devine.variante);
    const { image, serveur } = opts;
    if ((opts.at || 0) < 1 && image && serveur && peutGarderHls() && progressifActif(serveur) && (opts.retenu?.() ?? true))
      void prechargeSegment(devine.segment, commeLeLecteur() as any, DEVINE_OCTETS, image);
  }
  try {
    const text = await lisManifeste(depart);
    if (text === null) return false;
    /* Adresses resolues comme hls.js le fera (relatives a la playlist LUE) : le
       Worker a deja reecrit les siennes, et les memoires sont par adresse. */
    const absolu = (uri: string, base: string) => new URL(uri, base).toString();
    // Master : on descend par la variante qu'hls.js demandera en premier.
    const variante = pickStartVariant(text, bandwidthKey(source.url, direct));
    let playlist = text;
    let baseUrl = depart;
    if (variante) {
      baseUrl = absolu(variante, depart);
      const p = await lisManifeste(baseUrl);
      if (p === null) return false;
      playlist = p;
    }
    /* Le segment qui sera JOUE, pas forcement le premier : sur une reprise ou
       un lien `?t=`, hls.js part du segment qui couvre `at` (`startPosition`). */
    const at = opts.at || 0;
    const video = morceauxDe(playlist, at, direct ? DEBUT_S : 0);
    if (!video.segments.length) return false;
    const premier = absolu(video.segments[0], baseUrl);
    /* LE DEBUT ENTIER (`plein`) : ce que le lecteur demandera en premier, il le
       prendra en memoire (lib/watch/segmentPreload) — la video est prete au
       clic. Verdict des les premiers octets, le reste finit derriere. */
    if (opts.plein && !video.plages) {
      const init = commeLeLecteur();
      const charge = (u: string) => prechargeSegment(u, init as any, 0, opts.image);
      if (video.map) void charge(absolu(video.map, baseUrl));
      /* LE DEBUT SEUL du segment (15/12/2026, Luc) quand la video cachee le
         decode au fil de l'eau (TS progressif, CDN direct) : DEBUT_PARTIEL_S
         secondes a partir de la reprise, au debit annonce par le master ; la
         suite part au clic (segmentPreload, reprendsSegments). Sinon entier. */
      const { image, serveur } = opts;
      const cachee = !!(image && serveur && direct && peutGarderHls() && (opts.retenu?.() ?? true));
      const debit = variante ? debitDe(text, variante) : 0;
      if (cachee) noteDebit(debit);
      const partiel =
        cachee && progressifActif(serveur) && debit > 0
          ? Math.max(512 * 1024, Math.round((debit / 8) * (Math.max(0, at - video.debut) + DEBUT_PARTIEL_S)))
          : 0;
      const verdict = prechargeSegmentDebut(premier, init as any, partiel, image);
      /* Frembed met le son dans une piste A PART : sans elle, l'image attendait
         le son au clic (12/12/2026). */
      const son = variante ? pisteSon(text, variante, source.audioLang) : null;
      const sonPret = son
        ? lisManifeste(absolu(son, depart)).then((p) => {
            if (!p) return;
            const sonUrl = absolu(son, depart);
            const audio = morceauxDe(p, at, direct ? DEBUT_S : 0);
            if (audio.plages) return;
            for (const s of [audio.map, ...audio.segments]) if (s) void charge(absolu(s, sonUrl));
          })
        : null;
      // Les suivants apres le premier : il garde toute la bande passante.
      void (async () => {
        /* La video cachee que le lecteur reprendra : elle prend elle-meme la
           suite (12/12/2026). Apres le son, qu'elle trouve alors en vol. */
        if (image && serveur && peutGarderHls() && (opts.retenu?.() ?? true)) {
          await sonPret?.catch(() => {});
          const manque = !premiereImage(image, at);
          const garde = await gardeVideoHls({
            cle: image,
            url: depart,
            at,
            serveur,
            direct,
            audioLang: source.audioLang,
            surImage: manque ? (v) => retiensImage(image, at, v) : undefined,
          }).catch(() => false);
          if (garde) return;
        }
        // Pas de video cachee pour lire le debut : le segment entier, comme avant.
        if (partiel) reprendsSegments(premier);
        await charge(premier);
        // Pris entre-temps par le lecteur : plus rien a decoder d'avance.
        if (image && segmentEnMemoire(premier)) void prepareImage(image, baseUrl, at);
        for (const s of video.segments.slice(1)) {
          if (signal?.aborted) return;
          await charge(absolu(s, baseUrl));
        }
      })();
      return verdict;
    }
    /* Sinon 256 Ko, et on JUGE cette reponse : un hote dont le manifeste repond
       et dont les SEGMENTS sont refuses (403 du CDN) passait pour sain — la
       panne frembed du 20/09. */
    const seg = await fetch(premier, commeLeLecteur({ headers: { Range: "bytes=0-262143" } }) as any);
    return seg.ok || seg.status === 206;
  } catch {
    // Annulation (depart de la page) comprise : rien a conclure sur l'hote,
    // mais rien a chauffer non plus.
    return false;
  }
}

/**
 * Le debit REEL d'un autre lecteur, la ou l'on en est de l'episode (25/12/2026,
 * lib/watch/serveurLent) : le segment HD a jouer, lu MESURE_MS au plus. `besoin`
 * est la pointe annoncee par le master, donc une marge. `null` : pas mesurable
 * (flux du Worker, natif, MP4, moins de 720p) ou en panne.
 */
export async function mesureDebit(data: any, at: number): Promise<{ bps: number; besoin: number } | null> {
  const MESURE_MS = 2500;
  const OCTETS = 4e6;
  const ac = new AbortController();
  const coupe = setTimeout(() => ac.abort(), 5000);
  try {
    let master = "";
    if (data?.clientExtract?.type === "vidmoly") {
      const { warmVidmolyClient, peekWarmVidmoly } = await import("../clientVidmoly");
      warmVidmolyClient(data.clientExtract.embedUrl);
      master = (await peekWarmVidmoly(data.clientExtract.embedUrl)) || "";
    } else if (!data?.clientExtract) {
      const s = data?.sources?.[0] ?? data?.streams?.[0];
      if (s?.directUrl && !s.native && /\.m3u8(\?|$)/i.test(s.url || "")) master = playbackUrl(s, data?.referer) || "";
    }
    const texte = master && (await lisManifeste(master));
    const variante = texte && pickStartVariant(texte, "");
    if (!texte || !variante) return null;
    const lignes = texte.split("\n").map((l) => l.trim());
    const info = lignes.slice(0, lignes.indexOf(variante)).reverse().find((l) => l.startsWith("#EXT-X-STREAM-INF")) || "";
    if (Number(/RESOLUTION=\d+x(\d+)/.exec(info)?.[1] || 0) < 720) return null;
    const base = new URL(variante, master).toString();
    const playlist = await lisManifeste(base);
    const seg = playlist && morceauxDe(playlist, at, 0).segments[0];
    if (!seg) return null;
    const r = await fetch(new URL(seg, base), { signal: ac.signal, referrerPolicy: "no-referrer" });
    if (!r.ok || !r.body) return null;
    const lecteur = r.body.getReader();
    const debut = performance.now();
    let recu = 0;
    let ms = 0;
    // La montee en regime du debut ne compte pas, si la suite suffit a juger.
    let lance: { recu: number; ms: number } | null = null;
    for (;;) {
      const { done, value } = await lecteur.read();
      recu += value?.byteLength || 0;
      ms = performance.now() - debut;
      if (!lance && ms > 400) lance = { recu, ms };
      if (done || recu > OCTETS || ms > MESURE_MS) break;
    }
    if (lance && ms - lance.ms > 600) (recu -= lance.recu), (ms -= lance.ms);
    ac.abort();
    return { bps: (recu * 8000) / Math.max(ms, 50), besoin: debitDe(texte, variante) };
  } catch {
    return null;
  } finally {
    clearTimeout(coupe);
  }
}

/** Le debut du 1er segment devine, avant de connaitre le debit du master :
    ~2-4 s de 900p-1080p vmpx (le debit connu, ~3 s, en demande autant). */
const DEVINE_OCTETS = 1024 * 1024;

/** Playlist et 1er segment de la meilleure variante d'un master du reseau de
    voir-anime/anime-sama (nginx-vod : vmpx, vmptp, vmbox), devines sur son
    adresse. Liste de qualites `<prefixe>,<q1>,<q2>,.urlset/master.m3u8?Q` →
    `<prefixe><q1>/index-v1-a1.m3u8?Q` et `<prefixe><q1>/seg-1-v1-a1.ts?Q` ;
    une seule qualite `<dossier>/master.m3u8?Q` → `<dossier>/index-v1-a1.m3u8?Q`.
    La 1re de la liste est la plus haute (verifie le 16/12/2026 : vmpx `_,n,l,`
    n = 900p/1080p, l = 480p ; vmbox `…,z…,r…,` le lecteur prend z). */
export function devineVmpx(master: string): { variante: string; segment: string } | null {
  const hote = /^https:\/\/[^/]+\.(vmp[a-z]*\.online|vmbox\.space)\//i;
  if (!hote.test(master)) return null;
  const liste = /^(https:\/\/[^?]+\/)([^/,]*),([^,/]+),[^/]*\.urlset\/master\.m3u8(\?.*)?$/i.exec(master);
  const seule = liste ? null : /^(https:\/\/[^?]+\/)([^/,]+)\/master\.m3u8(\?.*)?$/i.exec(master);
  const dossier = liste ? `${liste[1]}${liste[2]}${liste[3]}/` : seule ? `${seule[1]}${seule[2]}/` : null;
  if (!dossier) return null;
  const q = (liste ? liste[4] : seule![3]) || "";
  return { variante: `${dossier}index-v1-a1.m3u8${q}`, segment: `${dossier}seg-1-v1-a1.ts${q}` };
}

/** Ce qu'on precharge d'une lecture : de quoi tenir pendant que le lecteur va
    chercher la suite. */
const DEBUT_S = 10;

/** Le debit annonce (bits/s) d'une variante du master, 0 si inconnu. */
function debitDe(master: string, variante: string): number {
  const lignes = master.split("\n").map((l) => l.trim());
  const i = lignes.indexOf(variante);
  const inf = lignes.slice(0, Math.max(0, i)).reverse().find((l) => l.startsWith("#EXT-X-STREAM-INF"));
  return Number(/[:,]BANDWIDTH=(\d+)/.exec(inf || "")?.[1]) || 0;
}

/** Les segments d'une playlist qui couvrent [at, at + duree] (un au moins), et
    son segment d'initialisation (fMP4). `plages` : segments decoupes dans un
    seul fichier (BYTERANGE), qu'on ne sait pas garder en memoire. */
function morceauxDe(playlist: string, at: number, duree: number) {
  const segments: string[] = [];
  let map: string | null = null;
  let dernier: string | null = null;
  let cumul = 0;
  let d = 0;
  /** L'heure de debut du premier segment retenu (la reprise peut tomber dedans). */
  let debut = 0;
  for (const l of playlist.split("\n").map((x) => x.trim())) {
    if (l.startsWith("#EXT-X-MAP:") && !map) map = /URI="([^"]+)"/.exec(l)?.[1] ?? null;
    if (l.startsWith("#EXTINF:")) d = parseFloat(l.slice(8)) || 0;
    if (!l || l.startsWith("#")) continue;
    dernier = l;
    cumul += d;
    if (cumul <= at) {
      d = 0;
      continue;
    }
    if (!segments.length) debut = cumul - d;
    d = 0;
    segments.push(l);
    if (cumul >= at + duree) break;
  }
  if (!segments.length && dernier) segments.push(dernier);
  return { map, segments, debut, plages: /#EXT-X-BYTERANGE|#EXT-X-MAP:[^\n]*BYTERANGE/.test(playlist) };
}

/** La playlist son (EXT-X-MEDIA) que le lecteur prendra avec cette variante :
    la langue du chip, sinon celle par defaut. `null` : son dans la video. */
function pisteSon(master: string, variante: string, lang?: string | null): string | null {
  const lignes = master.split("\n").map((l) => l.trim());
  const i = lignes.indexOf(variante);
  const groupe = /AUDIO="([^"]+)"/.exec(lignes.slice(0, i).reverse().find((l) => l.startsWith("#EXT-X-STREAM-INF")) || "")?.[1];
  if (!groupe) return null;
  const pistes = lignes.filter((l) => /^#EXT-X-MEDIA:.*TYPE=AUDIO/.test(l) && l.includes(`GROUP-ID="${groupe}"`));
  const langue = (l: string) => (/LANGUAGE="([^"]+)"/.exec(l)?.[1] || "").toLowerCase().slice(0, 2).replace("jp", "ja");
  const p =
    (lang && pistes.find((l) => langue(l) === lang.toLowerCase().slice(0, 2))) ||
    pistes.find((l) => /DEFAULT=YES/.test(l)) ||
    pistes[0];
  return (p && /URI="([^"]+)"/.exec(p)?.[1]) || null;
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
  /** Sans lui : celui que la fiche a retenu (aucun apres un rechargement). */
  lecteur?: string,
): Promise<void> {
  const server = lecteur || getPlannedServer(aniId);
  if (!server) return;
  const data = getPrefetchedSource(sourceKey(aniId, episode, server, sub));
  if (!data) return;
  const at = getResumeTime(aniId, episode);
  const image = sourceKey(aniId, episode, server, sub);
  const ce = data.clientExtract;
  if (ce?.type === "vidmoly" && ce.embedUrl) {
    const { warmVidmolyClient } = await import("../clientVidmoly");
    warmVidmolyClient(ce.embedUrl, { maxAgeMs: 40_000 });
    const master = await peekWarmVidmoly(ce.embedUrl);
    if (master) await warmStream({ streams: [{ url: master, isM3U8: true, directUrl: true }] }, undefined, { at, plein: true, image, serveur: server });
    return;
  }
  if (!ce) await warmStream(data, undefined, { at, plein: true, viaProxy: true, image, serveur: server });
}
