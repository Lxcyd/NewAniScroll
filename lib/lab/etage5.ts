/**
 * ETAGE 5 du banc de lecture (15/12/2026) — docs/LECTURE-RAPIDE-PLAN.md
 *
 * L'etage 3 (Vidstack) + la preparation DU SITE, lancee au SURVOL du bouton au
 * lieu du clic : rien n'est reecrit ici, on branche ce que la fiche fait deja.
 *
 *   survol 80 ms → carte (chargeDispo) ET `warmChain([lecteur], { plein })`,
 *                  qui fait elle-meme :
 *                    /source en course avec la carte (`ouCarte`),
 *                    extraction vidmoly,
 *                    manifestes en memoire (hlsPreload),
 *                    1er segment + piste son en memoire (segmentPreload),
 *                    <video> cachee decodee + son instance hls.js (hlsGarde) ;
 *                  anizone : sa <video> native cachee (prechargeVideoNative).
 *   clic         → la page reprend la video cachee (BancVidstack en `reprise`),
 *                  comme UniversalPlayer (prendsVideo / donneHls / rejoue).
 *
 * Une seule chauffe a la fois (`gardeVideo` detruit la precedente) ; sortie du
 * bouton sans clic → abandon apres 1,5 s.
 */

import { chargeDispo, presents } from "@/lib/watch/dispo";
import { getPrefetchedSource, sourceKey, warmChain } from "@/lib/watch/sourcePrefetch";
import { lacheVideo } from "@/lib/watch/videoGardee";
import { candidatsDe } from "@/lib/watch/lanceLecture";
import { getAnimeServer } from "@/lib/prefs/animeServerPref";
import { getEffectiveLangOrder } from "@/lib/prefs/langPref";
import { getServerPref } from "@/lib/prefs/serverPref";
import {
  audioDeDepart,
  blobMaster,
  masterUnePiste,
  peutLireHlsNatif,
  pistesNatives,
  prechargeNatif,
  variantesGardees,
} from "@/lib/watch/nativeHls";
import { playbackUrl, preconnectOrigin, preconnecteCdnVus, PROXY_BASE } from "@/lib/watch/streamUrl";
import { getResumeTime } from "@/lib/watch/progress";
import { preloadPlayerCode } from "@/lib/watch/playerCode";
import { enCours, lance, repere, type Essai, type Flux } from "./bancLecture";

export const SURVOL_MS = 80;

/** anizone sur un navigateur sans HLS natif : le site cache ce lecteur (lisibleIci). */
export const ILLISIBLE =
  "anizone : ce navigateur ne lit pas le HLS natif (Firefox, ou Chrome pas encore à jour). Le site cache ce lecteur ici.";
const ABANDON_MS = 1500;

/* Les hotes connus de chaque lecteur : la connexion s'ouvre au survol, avant
   meme la reponse de /source (plan, phase 1, point 2). frembed change de
   domaine : le sien se pose quand la source arrive (preconnectOrigin). */
const HOTES: Record<string, string[]> = {
  anizone: ["https://seiryuu.vid-cdn.xyz"],
  "animesama-ansembed": ["https://ansembed.net"],
  "voiranime-vidmoly": ["https://voembed.net"],
  megaplay: [],
};
function preconnecte(lecteur: string) {
  const famille = Object.keys(HOTES).find((k) => lecteur.startsWith(k));
  const hotes = [...(famille ? HOTES[famille] : []), ...(lecteur === "megaplay" ? [PROXY_BASE] : [])];
  for (const h of hotes) {
    /* Le <video> natif (anizone) charge SANS CORS : une connexion ouverte en
       mode anonyme serait d'un autre lot, Chrome en rouvrirait une. */
    if (famille === "anizone") {
      if (document.querySelector(`link[rel=preconnect][href="${h}"]:not([crossorigin])`)) continue;
      const l = document.createElement("link");
      l.rel = "preconnect";
      l.href = h;
      document.head.appendChild(l);
    } else preconnectOrigin(h);
  }
}

/**
 * anizone (HLS natif). La video cachee charge, un a un : playlist video,
 * 00000.ts video, playlist son, 00000.ts son, puis 00001.ts des deux — Chrome
 * attend ce 2e segment avant la 1re image (mesure du 15/12 : 0,6 s d'attente).
 * On met dans le cache HTTP, EN PARALLELE et avant elle, tout ce qu'elle ne
 * demande pas tout de suite. Pas ce qu'elle demande d'emblee (playlist et 1er
 * segment video) : deux requetes en vol ne se partagent pas, il etait
 * telecharge deux fois. Debut d'episode seulement (playlist opaque : on ne
 * sait nommer que 00000, 00001…).
 */
function chauffeNatif(e: Essai, s: any, pos: number) {
  if (pos > 0) return void prechargeNatif(s, { segments: false });
  const m = s.native;
  const vs = variantesGardees(m);
  const video = vs[vs.length - 1]?.uri; // celle que Chrome prend
  const langue = audioDeDepart(m, s.audioLang);
  const son = (m.audios.find((x: any) => x.language === langue) || m.audios[0])?.uri;
  const seg = (p: string, n: number) => new URL(`0000${n}.ts`, p).toString();
  const urls = [son, son && seg(son, 0), son && seg(son, 1), video && seg(video, 1)].filter(Boolean) as string[];
  for (const u of urls) fetch(u, { mode: "no-cors", credentials: "include", priority: "high" } as RequestInit).catch(() => {});
  repere(e, `anizone : ${urls.length} fichiers en parallèle`);
}

/** Les infos d'un flux, a partir de ce que la chauffe a mis en memoire. */
export type FluxChaud = Exclude<Flux, { kind: "erreur" }> & { cleImage: string; pos: number; natifTexte?: string };

async function resousChaud(e: Essai): Promise<Flux> {
  const sub = "sub" as const;
  // La carte part tout de suite : `ouCarte` la fait courir contre /source.
  const carte = chargeDispo(e.id, e.ep, sub).then((d) => {
    repere(e, "carte");
    return d;
  });
  let server = e.lecteur;
  /* « auto » = le CHOIX DU SITE (15/12, Luc : Frieren partait sur vidmoly 900p,
     JJK ep 8 sur un vidmoly en « Video Processing » sans relais) : les
     candidats de la fiche (`candidatsDe` : epingle, dernier lecteur de la serie,
     ordre de langues, carte), chauffes en CHAINE comme elle le fait — le suivant
     part si le premier est mort ou douteux. */
  let essais = [server];
  const auto = server === "auto" || server === "site";
  if (auto) {
    essais = await candidatsDe({ id: e.id }, e.ep, carte);
    if (!essais.length) essais = presents(await carte).slice(0, 3);
    server = essais[0] || "";
    if (!server) return { kind: "erreur", message: "aucun lecteur connu par la carte", server: "auto" };
    repere(e, `candidats : ${essais.join(", ")}`);
    /* POURQUOI ce premier (Luc, 16/12 : « anizone-multi en auto pour Solo
       Leveling ? ») : les preferences que `candidatsDe` lit, dans son ordre. */
    const serie = getAnimeServer(e.id);
    const global = getServerPref();
    const langues = getEffectiveLangOrder();
    repere(
      e,
      `préférences : ${[
        serie && `mémorisé pour la série ${serie}`,
        global && `lecteur préféré ${global}`,
        `langues ${langues ? langues.join(" > ") : "non choisies"}`,
      ]
        .filter(Boolean)
        .join(" · ")}`,
    );
  }
  e.server = server;
  essais.forEach(preconnecte);

  const params = { aniId: e.id, episode: e.ep, sub };
  const pos = getResumeTime(e.id, e.ep);
  let data: any = null;
  const parServeur = new Map<string, any>();
  /* Repli VF (plan, point 8) : la carte dit la VO absente, on prend la VF du
     meme lecteur plutot que d'echouer. */
  void carte.then((d) => {
    if (server.endsWith("-vo") && d?.absent.includes(server) && !d.absent.includes(server.slice(0, -3))) {
      repere(e, "VO absente → VF");
    }
  });
  let retenu = "";
  /* On part DES QUE la chaine a un lecteur prouve jouable (`onPlanned`), comme la
     page de lecture : attendre la fin de la chaine, c'etait attendre les
     candidats suivants (Luc, 15/12 : ansembed decode a 2,8 s, image a 5,9 s
     derriere megaplay et frembed). */
  let planifie: () => void = () => {};
  const auPremier = new Promise<void>((r) => (planifie = r));
  const chaine = warmChain(essais, params, {
    plein: true,
    max: essais.length,
    /* 1 s au lieu de 2,5 (plan lecture rapide, etape 4, 16/12/2026) : un
       lecteur sain repond en quelques centaines de ms ; frembed muet sur Solo
       Leveling ep. 1 coutait 2,3 s avant que vidmoly parte. Au banc d'abord. */
    douteMs: 1000,
    onStream: (s, d) => {
      parServeur.set(s, d);
      repere(e, `${d?.carte ? "source (carte)" : "source"}${auto ? ` ${s}` : ""}`);
      const s0 = d?.streams?.[0] || d?.sources?.[0];
      // Pas sur le chemin par pistes : le navigateur y choisit sa variante lui-meme.
      if (s0?.native && peutLireHlsNatif() && !pistesNatives()) chauffeNatif(e, s0, pos);
    },
    onPlanned: (s) => {
      if (retenu) return; // le premier prouve ; la page de lecture ne rechange pas en route
      retenu = s;
      if (auto) repere(e, `retenu : ${s}`);
      planifie();
    },
    onFailed: (s) => auto && repere(e, `écarté : ${s}`),
  });
  await Promise.race([chaine, auPremier]);
  /* Le retenu par la chaine (flux prouve jouable) ; a defaut, le premier qui a
     repondu (lecteur impose : sa reponse, meme si son flux a echoue). */
  if (retenu && parServeur.has(retenu)) server = e.server = retenu;
  data = parServeur.get(server) || (auto ? null : parServeur.values().next().value) || null;
  if (!data && auto) {
    const [s, d] = [...parServeur.entries()][0] || [];
    if (s) (server = e.server = s), (data = d);
  }
  if (!data) {
    const d = await carte;
    const vf = server.endsWith("-vo") ? server.slice(0, -3) : "";
    if (vf && d && !d.absent.includes(vf)) {
      server = e.server = vf;
      essais = [vf];
      repere(e, "repli VF");
      await warmChain(essais, params, { plein: true, max: 1, onStream: (_s, x) => ((data = x), repere(e, "source VF")) });
    }
  }
  data = data || getPrefetchedSource(sourceKey(e.id, e.ep, server, sub));
  if (!data) return { kind: "erreur", message: "/source : rien (absent ou lecteur mort)", server };
  // warmChain rend la main quand TOUT est pret (extraction, manifestes, debut de la video).
  repere(e, "chauffe finie");

  const cleImage = sourceKey(e.id, e.ep, server, sub);
  const ce = data.clientExtract;
  if (ce?.type === "vidmoly" && ce.embedUrl) {
    const { peekWarmVidmoly } = await import("@/lib/clientVidmoly");
    const master = await peekWarmVidmoly(ce.embedUrl);
    repere(e, "extraction vidmoly");
    if (!master) return { kind: "erreur", message: "vidmoly : extraction vide", server };
    return { kind: "hls", url: master, direct: true, server, via: "chauffe", cleImage, pos } as FluxChaud;
  }
  const s = data.streams?.[0] || data.sources?.[0];
  if (!s) return { kind: "erreur", message: "reponse sans flux", server };
  /* WebKit (Safari, iOS ; cf. pistesNatives, qui ecarte depuis le 15/12 les Chrome a `audioTracks`) :
     comme UniversalPlayer, le master D'ORIGINE en natif, langue par piste. Il
     partait sur hls.js, que le CDN d'anizone refuse (CORS) : ecran noir. */
  if (s.native && !peutLireHlsNatif()) return { kind: "erreur", message: ILLISIBLE, server };
  if (s.native && peutLireHlsNatif() && pistesNatives()) {
    repere(e, "natif par pistes (audioTracks)");
    return { kind: "natif", url: s.url, server, via: "chauffe", cleImage, pos, natifTexte: s.url, langue: s.audioLang } as FluxChaud;
  }
  if (s.native && peutLireHlsNatif()) {
    const langue = audioDeDepart(s.native, s.audioLang);
    return {
      kind: "natif",
      url: blobMaster(s.native, langue),
      server,
      via: "chauffe",
      cleImage,
      pos,
      natifTexte: masterUnePiste(s.native, langue),
    } as FluxChaud;
  }
  const url = playbackUrl(s, data.referer);
  if (!url) return { kind: "erreur", message: "flux local (episode en plusieurs parties)", server };
  return { kind: "hls", url, direct: !!s.directUrl, server, via: "chauffe", cleImage, pos } as FluxChaud;
}

/**
 * APPROCHE (15/12/2026, amelioration n°1 apres les captures de Luc) : la souris
 * entre sur la LIGNE d'un anime, avant le bouton. On y prend ce qui ne coute
 * presque rien et qui pesait sur le chemin : la carte (210 ms au survol du
 * bouton, Frieren a froid) et les connexions aux hotes des lecteurs (DNS + TLS,
 * compris dans les 365 ms de l'embed voembed). AUCUNE video : un seul episode
 * se telecharge, celui du bouton survole.
 */
export function approche(id: number, eps: number[]): void {
  for (const ep of new Set(eps)) void chargeDispo(id, ep, "sub");
  for (const famille of Object.keys(HOTES)) preconnecte(famille);
  preconnecteCdnVus(); // comme le site (lanceLecture, survol d'un lien)
}

let minuterie = 0;
let abandon = 0;

/** Survol : la chauffe part apres SURVOL_MS, une seule a la fois. */
export function survole(id: number, ep: number, lecteur: string): void {
  window.clearTimeout(abandon);
  window.clearTimeout(minuterie);
  if (enCours(id, ep, lecteur, 5)) return;
  minuterie = window.setTimeout(() => prechauffe(id, ep, lecteur), SURVOL_MS);
}

/** Appui : l'intention est sure, on n'attend plus. */
export function appuie(id: number, ep: number, lecteur: string): Essai {
  window.clearTimeout(minuterie);
  window.clearTimeout(abandon);
  return enCours(id, ep, lecteur, 5) || prechauffe(id, ep, lecteur);
}

/** Sortie du bouton sans clic : la chauffe est jetee passe ABANDON_MS. */
export function quitte(): void {
  window.clearTimeout(minuterie);
  window.clearTimeout(abandon);
  abandon = window.setTimeout(() => lacheVideo(), ABANDON_MS);
}

/** Annule l'abandon programme (le clic est parti). */
export function garde(): void {
  window.clearTimeout(abandon);
}

function prechauffe(id: number, ep: number, lecteur: string): Essai {
  lacheVideo(); // la precedente, d'un autre bouton
  preloadPlayerCode(); // le fournisseur HLS de Vidstack et le chargeur a memoire
  performance.setResourceTimingBufferSize(3000);
  const e = lance(id, ep, lecteur, 5, "clic", performance.now(), "survol", resousChaud);
  ecouteVideoCachee(e);
  return e;
}

/**
 * Le temps ou la video CACHEE a sa 1re image (Luc, 15/12 : « on est cense
 * recuperer la premiere frame pour l'afficher le plus tot possible »). La chauffe
 * du site la cree par `document.createElement("video")` (hlsGarde, nativeHls) :
 * on l'intercepte le temps de la chauffe seulement, puis on rend la main
 * (`prete`, a la reprise, pose sa propre interception).
 */
function ecouteVideoCachee(e: Essai): void {
  const d = document as any;
  const avant = Object.prototype.hasOwnProperty.call(d, "createElement") ? d.createElement : null;
  const natif = avant || Document.prototype.createElement;
  const espion = function (this: Document, tag: string, ...rest: any[]) {
    const el = (natif as any).call(this, tag, ...rest);
    if (String(tag).toLowerCase() === "video") {
      const v = el as HTMLVideoElement;
      v.addEventListener("loadedmetadata", () => repere(e, "vidéo cachée : métadonnées"), { once: true });
      v.addEventListener("loadeddata", () => repere(e, "1re image décodée (cachée)"), { once: true });
    }
    return el;
  };
  d.createElement = espion;
  const rends = () => {
    if (d.createElement !== espion) return; // quelqu'un d'autre a pris la main depuis
    if (avant) d.createElement = avant;
    else delete d.createElement;
  };
  void e.flux.finally(rends);
  window.setTimeout(rends, 10_000);
}
