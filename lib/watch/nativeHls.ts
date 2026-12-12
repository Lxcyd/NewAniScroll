/* Lecture HLS NATIVE (anizone, 25/11/2026).
 *
 * Certains CDN ne laissent lire leurs fichiers en XHR qu'a leur propre site
 * (CORS) et refusent notre Worker : hls.js n'y peut rien. Le lecteur HLS natif
 * du navigateur, lui, charge en no-cors — comme une <img> — et lit tout
 * directement, sans un octet chez nous. Chrome recent, Edge, Safari et Android
 * l'ont ; Firefox non.
 *
 * Chrome n'expose pas `audioTracks` : impossible de changer de langue dans un
 * master multi-pistes. On remonte donc cote navigateur un master qui ne porte
 * QU'UNE piste son (celle choisie) et toutes les variantes video, en blob:
 * (un data: est refuse par Chrome, mesure). Changer de langue = remonter. */

export type NativeAudio = {
  lang: string;
  language: string;
  name: string;
  channels?: string;
  uri: string;
};
export type NativeMaster = {
  audios: NativeAudio[];
  variants: { inf: string; uri: string }[];
};

let natif: boolean | null = null;
/** Le navigateur lit-il l'HLS sans hls.js ? (false cote serveur) */
export function peutLireHlsNatif(): boolean {
  if (natif !== null) return natif;
  if (typeof document === "undefined") return false;
  try {
    natif = document.createElement("video").canPlayType("application/vnd.apple.mpegurl") !== "";
  } catch {
    natif = false;
  }
  return natif;
}

/**
 * SAFARI ET TOUT iOS (25/11/2026) : leur lecteur natif REFUSE un master HLS en
 * blob: — le chip anizone echouait et la page basculait sur le lecteur suivant
 * (vu sur iPhone, alors que Chrome PC lisait). Mais WebKit expose les pistes
 * son d'un master (`video.audioTracks`), ce que Chrome ne fait pas : on lui
 * donne donc le master D'ORIGINE et on choisit la langue en activant sa piste.
 */
export function pistesNatives(): boolean {
  return typeof HTMLMediaElement !== "undefined" && "audioTracks" in HTMLMediaElement.prototype;
}

/** Active la piste son `language` (code complet du master, puis code court,
 *  puis libelle). Rend false si les pistes ne sont pas encore la. */
export function activePiste(
  v: HTMLMediaElement | null | undefined,
  language: string | null,
  nom?: string | null,
): boolean {
  const pistes = (v as any)?.audioTracks;
  if (!pistes || !pistes.length || !language) return false;
  const court = (l: string) => String(l || "").toLowerCase().split("-")[0];
  const liste: any[] = Array.from({ length: pistes.length }, (_, i) => pistes[i]);
  const cible =
    liste.find((p) => p.language === language && (!nom || p.label === nom)) ||
    liste.find((p) => p.language === language) ||
    liste.find((p) => court(p.language) === court(language)) ||
    (nom ? liste.find((p) => p.label === nom) : null);
  if (!cible) return false;
  for (const p of liste) p.enabled = p === cible;
  return true;
}

/** La piste son de depart : celle de la langue du chip, sinon japonais, sinon la premiere. */
export function audioDeDepart(m: NativeMaster, lang?: string | null): string | null {
  const a =
    (lang && m.audios.find((x) => x.lang === lang)) ||
    m.audios.find((x) => x.lang === "ja") ||
    m.audios[0];
  return a ? a.language : null;
}

const q = (s: string) => String(s).replace(/"/g, "'");

/* Chrome natif DEMARRE sur la plus basse variante, quel que soit l'ordre
   (verifie : 1080p en tete, il part quand meme en 360p) et y restait ~15 s
   — mesure du 25/11/2026. On retire donc ce qui est sous 720p des qu'il
   existe mieux ; plus haut debit en tete. Prix : une connexion sous
   ~2,4 Mbit/s ne peut plus descendre en 360p. */
const debitInf = (inf: string) => Number((inf.match(/BANDWIDTH=(\d+)/) || [])[1]) || 0;
const hauteurInf = (inf: string) => Number((inf.match(/RESOLUTION=\d+x(\d+)/) || [])[1]) || 0;
/* LA MEILLEURE SEULE quand la connexion suit (12/12/2026, Luc : « prechargee
   en haute qualite ») : a 8 Mbit/s annonces ou plus, le master ne garde que la
   plus haute variante, sinon Chrome part en 720p. Decide UNE fois par page
   (`window.__asNatifHaut`, partage avec le script du <head>) : le prechauffage
   et le lecteur doivent viser les memes fichiers. Si la lecture cale, le
   lecteur appelle `baisseNatif` et remonte le master complet. */
function natifHaut(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as any;
  if (typeof w.__asNatifHaut !== "boolean") {
    const c = (navigator as any).connection;
    w.__asNatifHaut = (c?.downlink || 0) >= 8 && !c?.saveData;
  }
  return w.__asNatifHaut;
}
/** Rend au lecteur toutes les variantes 720p et plus. Faux si c'etait deja fait. */
export function baisseNatif(): boolean {
  if (!natifHaut()) return false;
  (window as any).__asNatifHaut = false;
  return true;
}
function variantesGardees(m: NativeMaster) {
  const hd = m.variants.filter((v) => hauteurInf(v.inf) >= 720);
  const tri = (hd.length ? hd : [...m.variants]).sort((x, y) => debitInf(y.inf) - debitInf(x.inf));
  return natifHaut() ? tri.slice(0, 1) : tri;
}

/* PRECHAUFFAGE D'UN FLUX NATIF (11/12/2026). Le CDN refuse a fetch() la
   lecture de ses reponses (CORS limite a anizone.to), mais pas leur
   TELECHARGEMENT : un fetch en `no-cors` rend une reponse opaque que le
   navigateur range quand meme dans son cache HTTP, et le CDN sert tout en
   `max-age=31536000`, a des adresses fixes sans jeton. Mesure (CDP, Chrome
   142) : apres un tel fetch, le <video> natif lit playlist et segment « from
   disk cache » et rend sa premiere image en 57 ms.
   `credentials: "include"` est obligatoire : le <video> sans `crossorigin`
   envoie ses requetes avec identifiants, et Chrome range a part (cle de cache
   distincte) celles qui n'en ont pas.
   La playlist etant opaque, on ne peut pas y lire l'adresse d'un segment : on
   ne vise que le PREMIER (`00000.ts`, nommage du CDN), donc seulement quand la
   lecture part du debut — episode neuf, episode suivant. Sur une reprise, les
   deux playlists seules (deux allers-retours de gagnes).
   Safari/iOS lit le master d'origine et y choisit lui-meme : rien ici. */
const dejaChauffe = new Set<string>();
export function prechargeNatif(
  source: { native?: NativeMaster; audioLang?: string | null } | null | undefined,
  opts: { segments?: boolean } = {},
): void {
  const m = source?.native;
  if (!m || typeof window === "undefined" || !peutLireHlsNatif() || pistesNatives()) return;
  const variantes = variantesGardees(m);
  const video = variantes[variantes.length - 1]?.uri; // la plus basse gardee : celle que Chrome prend
  const langue = audioDeDepart(m, source?.audioLang);
  const son = (m.audios.find((x) => x.language === langue) || m.audios[0])?.uri;
  const urls: string[] = [];
  for (const p of [video, son]) {
    if (!p) continue;
    urls.push(p);
    if (opts.segments && /\/playlist\.m3u8(\?|$)/.test(p)) urls.push(new URL("00000.ts", p).toString());
  }
  // Ce que le script du <head> a deja tire (lib/watch/earlySource.ts).
  const tete: string[] = (window as any).__asNatifPre || [];
  for (const u of urls) {
    if (dejaChauffe.has(u) || tete.includes(u)) continue;
    dejaChauffe.add(u);
    fetch(u, { mode: "no-cors", credentials: "include", priority: "low" } as RequestInit).catch(() => {
      dejaChauffe.delete(u);
    });
  }
}

/* LE LECTEUR INVISIBLE (12/12/2026). Sur une reprise, `prechargeNatif` ne peut
   pas savoir quel segment viser (playlist opaque) : la fiche ne prechargeait
   alors aucune image. On laisse donc le navigateur faire : un <video> detache
   et muet, sur le meme master, place a la position de reprise. Il telecharge
   playlists, cles et segments dans le cache HTTP, que le vrai lecteur relit.
   Libere 1,5 s apres l'image (~15 s de video), au bout de 30 s, ou par `libereVideoNative`
   (clic, depart de la fiche). Son propre blob: celui de `blobMaster` sert au
   lecteur visible, le remplacer couperait une lecture en cours. */
const CHAUFFE_MS = 1500;
let chauffe: { cle: string; fin: () => void } | null = null;
const dejaVideo = new Map<string, number>();

export function libereVideoNative(): void {
  chauffe?.fin();
}

export function prechargeVideoNative(
  source: { native?: NativeMaster; audioLang?: string | null } | null | undefined,
  at = 0,
  /** Appele une fois, l'image de `at` decodee (lib/watch/premiereImage). */
  surImage?: (v: HTMLVideoElement) => void,
): void {
  const m = source?.native;
  if (!m || typeof window === "undefined" || !peutLireHlsNatif() || pistesNatives()) return;
  /* Une lecture est peut-etre en cours : pas de second lecteur a cote d'elle,
     sauf pour preparer l'image d'un autre episode, sur ordinateur (12/12/2026). */
  if (
    /\/anime\/watch\//.test(window.location.pathname) &&
    (!surImage || window.matchMedia?.("(pointer: coarse)").matches)
  ) {
    prechargeNatif(source, { segments: !(at > 0) });
    return;
  }
  const texte = masterUnePiste(m, audioDeDepart(m, source?.audioLang));
  const cle = `${Math.floor(at)}|${texte}`;
  if (chauffe?.cle === cle) return;
  // Fichiers deja en cache : seule une image manquante justifie de recommencer.
  if (!surImage && Date.now() - (dejaVideo.get(cle) || 0) < 10 * 60_000) return;
  libereVideoNative();
  const url = URL.createObjectURL(new Blob([texte], { type: "application/vnd.apple.mpegurl" }));
  const v = document.createElement("video");
  v.muted = true;
  v.preload = "auto";
  /* PAS `buffered` : en natif Chrome y annonce tout l'episode des les
     metadonnees (mesure : [0, 1541]). L'image a la bonne position, elle, dit
     vrai ; a l'arret il charge ensuite deux segments de plus, puis s'arrete. */
  let pret = 0;
  const vu = () => {
    if (v.readyState < 3 || v.seeking || Math.abs(v.currentTime - at) > 1) return;
    if (!pret) {
      pret = Date.now();
      surImage?.(v);
    }
    if (Date.now() - pret < CHAUFFE_MS) return;
    dejaVideo.set(cle, Date.now());
    moi.fin();
  };
  const minuterie = window.setTimeout(() => moi.fin(), 30_000);
  const horloge = window.setInterval(vu, 400);
  const moi = {
    cle,
    fin: () => {
      if (chauffe === moi) chauffe = null;
      window.clearTimeout(minuterie);
      window.clearInterval(horloge);
      v.removeAttribute("src");
      v.load();
      URL.revokeObjectURL(url);
    },
  };
  chauffe = moi;
  if (at > 0) v.addEventListener("loadedmetadata", () => (v.currentTime = at), { once: true });
  v.src = url;
  v.load();
}

/** Le texte d'un master a une seule piste son (`language` = code complet). */
export function masterUnePiste(m: NativeMaster, language: string | null): string {
  const a = m.audios.find((x) => x.language === language) || m.audios[0];
  const out = ["#EXTM3U", "#EXT-X-VERSION:3"];
  if (a) {
    out.push(
      `#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="${q(a.name)}",DEFAULT=YES,AUTOSELECT=YES,` +
        `LANGUAGE="${q(a.language)}",CHANNELS="${q(a.channels || "2")}",URI="${a.uri}"`,
    );
  }
  // Sous 720p retire, plus haut debit en tete (cf. variantesGardees).
  for (const v of variantesGardees(m)) {
    let inf = v.inf;
    if (a) inf = /AUDIO="[^"]*"/.test(inf) ? inf.replace(/AUDIO="[^"]*"/, 'AUDIO="a"') : `${inf},AUDIO="a"`;
    else inf = inf.replace(/,AUDIO="[^"]*"/, "");
    out.push(inf, v.uri);
  }
  return out.join("\n") + "\n";
}

/* Une URL blob par master, gardee tant qu'on la lit : la revoquer pendant la
   lecture couperait le chargement des variantes. On ne garde que la derniere. */
let dernier: { cle: string; url: string } | null = null;
/** Le prochain `blobMaster` rendra une adresse NEUVE : meme texte, mais le
    navigateur rouvre le flux (lecture gelee, cf. UniversalPlayer). */
export function renouvelleMaster(): void {
  if (dernier) dernier = { ...dernier, cle: "" };
}
export function blobMaster(m: NativeMaster, language: string | null): string {
  const texte = masterUnePiste(m, language);
  if (dernier?.cle === texte) return dernier.url;
  const url = URL.createObjectURL(new Blob([texte], { type: "application/vnd.apple.mpegurl" }));
  const ancien = dernier;
  dernier = { cle: texte, url };
  // L'ancien master n'est plus lu une fois le nouveau charge.
  if (ancien) setTimeout(() => URL.revokeObjectURL(ancien.url), 30_000);
  return url;
}
