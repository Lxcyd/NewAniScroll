import SERVERS from "@/lib/servers";
import { estInterdit, rangChoisi } from "@/lib/prefs/lecteursPref";
import REGISTRE from "@/lib/lecteurs.json";
import { serverToHost } from "@/lib/hostRegistry";
import { requestSource } from "@/lib/watch/sourceRequest";
import { playbackUrl } from "@/lib/watch/streamUrl";
import { audioDeDepart, masterUnePiste, peutLireHlsNatif, type NativeMaster } from "@/lib/watch/nativeHls";
import { b64, BASE_TELE } from "./adresse";
import * as clientVidmoly from "@/lib/clientVidmoly";
import { chargeDispo, presents } from "@/lib/watch/dispo";
import { lisEtat, type Media, type Piste } from "./etat";

/**
 * Trouver un flux que la TELE sait lire. Elle le demande avec l'adresse de sa propre page,
 * et certains lecteurs la refusent : le champ `tele` de lib/lecteurs.json dit lesquels.
 */
export type Cible = "chromecast" | "page";
export type Flux = Pick<Media, "server" | "url" | "hls" | "fmp4" | "natif" | "audioLang" | "audios" | "pistes" | "incrustes">;

type Server = { id: string; lang: "multi" | "vo" | "vf" };
const LISTE = SERVERS as Server[];
const LECTEURS = REGISTRE.lecteurs as Record<string, { site: boolean; tele?: Record<Cible, unknown> }>;
const langue = (id: string) => LISTE.find((s) => s.id === id)?.lang ?? "vf";

export function diffusable(server: string, cible: Cible): boolean {
  const l = LECTEURS[serverToHost(server)?.host ?? ""];
  const oui = l?.site ? l.tele?.[cible] : false;
  return oui === true || (oui === "natif" && lisEtat().natif);
}

/** Seulement si la tele a son propre lecteur HLS (anizone). */
export const demandeNatif = (server: string) => LECTEURS[serverToHost(server)?.host ?? ""]?.tele?.page === "natif";

/** Lisible sur un Chromecast si l'ordinateur lui envoie l'image (ordinateur.ts). */
export function lisibleParOrdi(server: string): boolean {
  const l = LECTEURS[serverToHost(server)?.host ?? ""];
  const page = l?.site ? l.tele?.page : false;
  return page === true || (page === "natif" && peutLireHlsNatif()); // c'est CE Chrome qui lit
}

/** Le lecteur demande d'abord, puis sa langue exacte, puis sa voisine (VO et MULTI vont
    ensemble), les plus surs sur une tele devant. */
export function candidats(server: string, cible: Cible): string[] {
  const l = langue(server);
  const vf = l === "vf";
  const loin = (id: string) => Number(langue(id) !== l);
  // Vidmoly apres : son serveur met parfois 15 s a repondre (26/12/2026).
  const rang = (id: string) => ["ansembed", "frembed", "vidmoly-va", "megaplay"].indexOf(serverToHost(id)?.host ?? "");
  const autres = LISTE.filter((s) => s.id !== server && (s.lang === "vf") === vf)
    .map((s) => s.id)
    .sort((a, b) => Number(estInterdit(a)) - Number(estInterdit(b)) || loin(a) - loin(b) || rangChoisi(a) - rangChoisi(b) || rang(a) - rang(b));
  return [server, ...autres].filter((id) => diffusable(id, cible));
}

export async function trouveFlux(
  aniId: number,
  episode: number,
  server: string,
  cible: Cible,
  signal?: AbortSignal,
  sauf: ReadonlySet<string> = new Set(),
): Promise<Flux | null> {
  /* La carte des lecteurs evite d'attendre ceux qui n'ont pas l'episode ; lente, on s'en passe. */
  const dispo = await Promise.race([
    chargeDispo(aniId, episode, langue(server) === "vf" ? "dub" : "sub").catch(() => null),
    new Promise<null>((r) => setTimeout(r, 1500, null)),
  ]);
  const la = new Set(presents(dispo));
  const absents = new Set(dispo?.absent);
  /* Le lecteur demande reste devant, sauf s'il est absent ; les absents ne partent qu'en dernier. */
  const rang = (id: string) => (estInterdit(id) && id !== server ? 4 : absents.has(id) && !la.has(id) ? 3 : id === server ? 0 : la.has(id) ? 1 : 2);
  for (const id of candidats(server, cible).sort((a, b) => rang(a) - rang(b))) {
    if (signal?.aborted) return null;
    if (sauf.has(id)) continue;
    const flux = await unLecteur(aniId, episode, id, signal).catch(() => null);
    if (signal?.aborted) return null;
    if (flux) return flux;
  }
  return null;
}

/* Megaplay ne donne que le nom de ses pistes (« French ») : sans ca, toutes passaient pour de l'anglais. */
const NOMS: [RegExp, string][] = [[/fran[cç]|french|\bfra?\b/i, "fr"], [/engl|angla|\ben\b/i, "en"], [/span|espa/i, "es"], [/germ|deut|allem/i, "de"], [/ital/i, "it"], [/port/i, "pt"], [/arab/i, "ar"], [/russ/i, "ru"]];
const piste = (p: any): Omit<Piste, "src"> => {
  const label = String(p.label || p.language || "?");
  return { label, language: p.language || NOMS.find(([r]) => r.test(label))?.[1] || "", panneaux: p.forced === true || /forced/i.test(label) || undefined };
};
/** Les panneaux seuls en dernier : jamais pris pour les dialogues. */
const range = (l: Piste[]) => [...l.filter((p) => !p.panneaux), ...l.filter((p) => p.panneaux)];

/** Les langues du son, nommees dans la langue du site. Une seule : rien a choisir. */
function audiosDe(langues: string[]): Flux["audios"] {
  const l = [...new Set(langues.filter(Boolean))];
  if (l.length < 2) return undefined;
  const noms = new Intl.DisplayNames([document.documentElement.lang || "fr"], { type: "language" });
  return l.map((lang) => {
    const n = noms.of(lang) || lang;
    return { lang, nom: n[0].toUpperCase() + n.slice(1) };
  });
}
/** Frembed : francais et japonais dans le meme flux, un lecteur du site pour chacun. */
function audiosDuMaster(texte?: string): Flux["audios"] {
  const l = [...(texte || "").matchAll(/^#EXT-X-MEDIA:.*TYPE=AUDIO.*LANGUAGE="([^"]+)"/gm)].map((m) => ({ fra: "fr", fre: "fr", jpn: "ja" } as Record<string, string>)[m[1]] ?? m[1].slice(0, 2));
  return audiosDe(l.filter((x) => x === "fr" || x === "ja"));
}

/** Flux que seul un lecteur HLS integre peut lire : une playlist a une langue, servie par
    tv.aniscroll.com (une tele refuse souvent un master en blob:). */
function fluxNatif(m: NativeMaster, audioLang: string | null): string {
  return `${BASE_TELE}/airplay.m3u8?m=${b64(masterUnePiste(m, audioDeDepart(m, audioLang), true))}`;
}

export async function unLecteur(aniId: number, episode: number, server: string, signal?: AbortSignal, audio?: string): Promise<Flux | null> {
  const vf = langue(server) === "vf";
  const out = await requestSource({ server, aniId, episode, sub: vf ? "dub" : "sub" }, { signal, priority: "high" });
  if (out.kind !== "ok") return null;
  const data = out.data;
  const base = { server, audioLang: null as string | null, pistes: [] as Piste[], incrustes: langue(server) === "vo" };
  /* Un episode en plusieurs parties est une playlist fabriquee dans CETTE page : la tele ne
     peut pas la lire, on passe au lecteur suivant. */
  if (data?.clientExtract) {
    if (data.clientExtract.type !== "vidmoly") return null;
    const res: any = await clientVidmoly.extractVidmolyClient(data.clientExtract.embedUrl, { signal });
    return res?.masterUrl ? { ...base, url: res.masterUrl, hls: true } : null;
  }
  const s = data?.streams?.find((x: any) => x?.url && !x.localFile);
  if (s?.native) {
    const pistes = range((data.subtitles || []).map((p: any) => ({ ...piste(p), src: new URL(p.file, location.origin).href, ass: true })));
    const son = audio || s.audioLang || null;
    return { ...base, url: fluxNatif(s.native, son), hls: true, natif: true, audioLang: son, audios: audiosDe(s.native.audios.map((a: any) => a.lang)), pistes, incrustes: false };
  }
  const url = s ? playbackUrl(s, data.referer) : null;
  if (!url) return null;
  const pistes = range((data.subtitles || [])
    .filter((p: any) => (p.file || p.url) && !/ass|ssa/i.test(p.type || "") && !/\.(ass|ssa)(\?|$)/i.test(p.file || p.url))
    .map((p: any) => ({
      src: s.directUrl ? p.file || p.url : playbackUrl({ url: p.file || p.url, referer: s.referer }, data.referer)!,
      ...piste(p),
    })));
  return {
    ...base,
    url,
    fmp4: serverToHost(server)?.host === "frembed",
    hls: s.isM3U8 === true || (s.isM3U8 !== false && /\.m3u8/.test(s.url)),
    audioLang: s.audioLang || null,
    audios: audiosDuMaster(s.manifestes?.[s.url]),
    pistes,
    incrustes: !pistes.length && base.incrustes,
  };
}
