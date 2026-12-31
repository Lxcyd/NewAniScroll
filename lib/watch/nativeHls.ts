import { estGardee, estPrise, gardeVideo } from "./videoGardee";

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
  return (
    typeof HTMLMediaElement !== "undefined" &&
    "audioTracks" in HTMLMediaElement.prototype &&
    /* WEBKIT SEUL (15/12/2026). Un Chrome qui expose aussi `audioTracks`
       (fonctions experimentales activees : le Chrome de Luc) prenait le chemin
       de Safari alors qu'il lit tres bien un master en blob: — et y perdait
       tout le prechauffage d'anizone (aucune video cachee, aucun fichier en
       avance). Seul WebKit refuse le blob: ; sur iOS, Chrome/Edge/Firefox SONT
       WebKit et leur UA ne porte pas « Chrome/ » (CriOS, EdgiOS, FxiOS). Meme
       regle dans le script du <head> (earlySource.ts, NATIF_SCRIPT). */
    !/Chrome\//.test(navigator.userAgent)
  );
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
   lecteur appelle `baisseNatif` et remonte le master complet.
   TOUJOURS LA MEILLEURE depuis le 15/12/2026 (decision de Luc : « prend la
   meilleure qualite »). Le seuil `downlink >= 8` lisait une estimation de
   Chrome grossiere au chargement de la page : sur la meme machine fibree, le
   banc a eu 720p puis 1080p. Seule l'economie de donnees demandee par le
   visiteur garde toutes les variantes ; un calage repete passe par
   `baisseNatif`, comme avant. A changer AVEC le script du <head>
   (lib/watch/earlySource.ts, NATIF_SCRIPT). */
function natifHaut(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as any;
  if (typeof w.__asNatifHaut !== "boolean") {
    const c = (navigator as any).connection;
    w.__asNatifHaut = !c?.saveData;
  }
  return w.__asNatifHaut;
}
/** Rend au lecteur toutes les variantes 720p et plus. Faux si c'etait deja fait. */
export function baisseNatif(): boolean {
  if (choisie) return false; // le visiteur a choisi : on ne change rien dans son dos
  if (!natifHaut()) return false;
  (window as any).__asNatifHaut = false;
  return true;
}
function variantesHd(m: NativeMaster) {
  const hd = m.variants.filter((v) => hauteurInf(v.inf) >= 720);
  return (hd.length ? hd : [...m.variants]).sort((x, y) => debitInf(y.inf) - debitInf(x.inf));
}
/* LA QUALITE CHOISIE dans le menu (30/12/2026), null = automatique. Vaut pour tout l'onglet : le
   prechauffage de l'episode suivant vise ainsi les memes fichiers que le lecteur. */
let choisie: number | null = null;
export const qualiteNative = () => choisie;
export function choisisQualiteNative(h: number | null): void {
  choisie = h;
}
/** Les hauteurs du master, la plus haute d'abord. */
export function qualitesNatives(m: NativeMaster): number[] {
  return [...new Set(m.variants.map((v) => hauteurInf(v.inf)))].filter(Boolean).sort((a, b) => b - a);
}
/** Ce que joue l'automatique, quand il n'y a qu'une reponse. */
export function qualiteAuto(m: NativeMaster): number | null {
  return natifHaut() ? hauteurInf(variantesHd(m)[0]?.inf || "") || null : null;
}
export function variantesGardees(m: NativeMaster) {
  if (choisie) {
    // Cet episode n'a pas cette qualite : la plus proche en dessous, sinon la plus basse.
    const tri = [...m.variants].sort((x, y) => debitInf(y.inf) - debitInf(x.inf));
    const v = tri.find((x) => hauteurInf(x.inf) <= choisie!) || tri[tri.length - 1];
    if (v) return [v];
  }
  const tri = variantesHd(m);
  return natifHaut() ? tri.slice(0, 1) : tri;
}

/* PRECHAUFFAGE D'UN FLUX NATIF (11/12/2026). Le CDN refuse a fetch() la
   lecture de ses reponses (CORS limite a anizone.st), mais pas leur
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

/**
 * LE DEBUT EN PARALLELE (banc de lecture, 15/12/2026 ; site, 19/12/2026). La
 * video cachee charge un a un : playlist video, 00000.ts, playlist son, son
 * 00000.ts, puis 00001.ts des deux — et Chrome attend ce 2e segment avant la 1re
 * image (0,6 s). On met dans le cache HTTP, avant elle, ce qu'elle ne demande
 * pas tout de suite. Jamais ce qu'elle demande d'emblee : deux requetes en vol ne
 * se partagent pas, il serait telecharge deux fois. Sur une REPRISE, Chrome lit
 * quand meme le son 00000 et 00001 avant de sauter (trace du 19/12/2026) : memes
 * fichiers, sauf la video 00001 qu'il ne demande alors jamais.
 */
export function chauffeNatif(
  source: { native?: NativeMaster; audioLang?: string | null } | null | undefined,
  at = 0,
): void {
  const m = source?.native;
  if (!m || typeof window === "undefined" || !peutLireHlsNatif() || pistesNatives()) return;
  if (window.matchMedia?.("(pointer: coarse)").matches) return;
  const vs = variantesGardees(m);
  const video = vs[vs.length - 1]?.uri; // celle que Chrome prend
  const langue = audioDeDepart(m, source?.audioLang);
  const son = (m.audios.find((x) => x.language === langue) || m.audios[0])?.uri;
  const seg = (p: string, n: number) => new URL(`0000${n}.ts`, p).toString();
  const tete: string[] = (window as any).__asNatifPre || [];
  for (const u of [son, son && seg(son, 0), son && seg(son, 1), video && !(at > 0) && seg(video, 1)]) {
    if (!u || dejaChauffe.has(u) || tete.includes(u)) continue;
    dejaChauffe.add(u);
    fetch(u, { mode: "no-cors", credentials: "include", priority: "high" } as RequestInit).catch(() => {
      dejaChauffe.delete(u);
    });
  }
}

/* L'AVANCE QUE CHROME NE PREND PAS (14/12/2026, Luc : les sauts de 5 s). Son
   lecteur natif ne garde que ~10 s d'avance et charge un fichier a la fois (video,
   son, cle) : au troisieme appui sur la fleche on sort du tampon, 0,8 a 1,4 s par
   saut, quand hls.js a 60 s devant lui. Cela ne se regle pas. On range donc les
   segments voisins dans le cache HTTP, comme `prechargeNatif` : 55 a 170 ms.
   La playlist est illisible (CORS), mais PerformanceObserver nomme les segments que
   le lecteur vient de charger ; leurs voisins se numerotent.
   `aniscroll:natifAvance = "0"` coupe. */
const AVANCE = 8; // ~50 s
const AVANCE_PARALLELES = 3;
/** Un segment video (~1 Mo) sous ce temps : la ligne suit, plusieurs a la fois. */
const AVANCE_RAPIDE_MS = 1600;
const AVANCE_REESSAI_MS = 5 * 60_000;
export function suisNatif(m: NativeMaster | null | undefined): () => void {
  const rien = () => {};
  if (!m || typeof PerformanceObserver === "undefined" || !peutLireHlsNatif() || pistesNatives()) return rien;
  const c = (navigator as any).connection;
  if (c?.saveData || /2g/.test(c?.effectiveType || "")) return rien;
  try {
    if (localStorage.getItem("aniscroll:natifAvance") === "0") return rien;
  } catch {}
  // Le dossier de chaque piste de CET episode : la video cachee du suivant n'en est pas.
  const dossiers = new Map<string, "video" | "son">();
  for (const v of m.variants) dossiers.set(new URL(".", v.uri).href, "video");
  for (const a of m.audios) dossiers.set(new URL(".", a.uri).href, "son");
  const pris = new Set<string>();
  const files: Record<"video" | "son", string[]> = { video: [], son: [] };
  /* Rien avant que le lecteur ait deux segments de chaque piste : a 5 Mbit/s, on
     lui prenait sa place au depart (toujours a 0:00 apres 12 s). */
  const charges = { video: new Set<string>(), son: new Set<string>() };
  /* Un seul telechargement d'abord. Trop long : la ligne n'a rien a donner en plus de
     la lecture (a 5 Mbit/s, prendre de l'avance ajoutait des sauts de 5 a 9 s), on
     s'abstient et on reessaie plus tard. Assez rapide : trois a la fois.
     (Ceux du lecteur sortent souvent du cache : ils ne disent rien.) */
  let lent = true;
  let mesure = 0;
  const ac = new AbortController();
  /* La reponse est opaque : `fetch` rend la main aux en-tetes et son corps se lit
     vide. La fin du telechargement, c'est l'observateur qui la donne ; l'horloge
     libere la place s'il se tait. */
  const enCours = new Map<string, number>();
  const ensemble = new Map<string, number>(); // combien a la fois quand il est parti
  const fini = (u: string) => {
    window.clearTimeout(enCours.get(u));
    if (enCours.delete(u)) avance();
  };
  const avance = () => {
    if (charges.video.size < 2 || charges.son.size < 2) return;
    if (lent && mesure && Date.now() - mesure < AVANCE_REESSAI_MS) return;
    while (enCours.size < (lent ? 1 : AVANCE_PARALLELES) && !ac.signal.aborted) {
      // Le plus proche d'abord, le son avant la video : un saut attend les deux.
      const u = (files.son.length >= files.video.length && files.son.shift()) || files.video.shift() || files.son.shift();
      if (!u) return;
      if (pris.has(u)) continue;
      pris.add(u);
      enCours.set(u, window.setTimeout(() => fini(u), 15_000));
      ensemble.set(u, enCours.size);
      fetch(u, { mode: "no-cors", credentials: "include", priority: "low", signal: ac.signal } as RequestInit).catch(() => {
        pris.delete(u);
        fini(u);
      });
    }
  };
  const obs = new PerformanceObserver((l) => {
    for (const e of l.getEntries() as PerformanceResourceTiming[]) {
      const s = e.name.match(/^(.*\/)(\d{5})\.ts$/);
      const piste = s && dossiers.get(s[1]);
      if (e.initiatorType === "fetch") {
        // Sous 50 ms : deja en cache.
        if (piste === "video" && e.duration > 50) {
          lent = e.duration / (ensemble.get(e.name) || 1) > AVANCE_RAPIDE_MS;
          mesure = Date.now();
        }
        fini(e.name); // les notres
        continue;
      }
      if (!s || !piste) continue;
      pris.add(e.name);
      charges[piste].add(e.name);
      const n = Number(s[2]);
      const voisins = Array.from({ length: AVANCE }, (_, i) => n + 1 + i);
      if (n > 0) voisins.splice(1, 0, n - 1); // le precedent, pour un saut arriere apres un clic lointain
      // La file est remplacee : apres un saut, on ne finit pas l'ancien endroit.
      files[piste] = voisins.map((k) => `${s[1]}${String(k).padStart(5, "0")}.ts`);
    }
    avance();
  });
  obs.observe({ type: "resource", buffered: true });
  return () => {
    obs.disconnect();
    files.video = [];
    files.son = [];
    enCours.forEach((h) => window.clearTimeout(h));
    ac.abort();
  };
}

/* LE LECTEUR INVISIBLE (12/12/2026). Sur une reprise, `prechargeNatif` ne peut
   pas savoir quel segment viser (playlist opaque). On laisse donc le navigateur
   faire : un <video> detache et muet, sur le meme master, en pause a la position
   de reprise. Il reste la jusqu'au clic : le lecteur reprend CETTE balise
   (lib/watch/videoGardee). Son propre blob: celui de `blobMaster` sert au
   lecteur visible, le remplacer couperait une lecture en cours. */
export function prechargeVideoNative(
  source: { native?: NativeMaster; audioLang?: string | null } | null | undefined,
  at = 0,
  cle = "",
  /** L'image de `at` decodee (lib/watch/premiereImage) ; rappele tant qu'il rend `false`. */
  surImage?: (v: HTMLVideoElement) => boolean,
): void {
  const m = source?.native;
  if (!m || typeof window === "undefined" || !peutLireHlsNatif() || pistesNatives()) return;
  /* Sur la page de lecture, une video joue deja : un second lecteur pour
     l'episode qu'on va ouvrir, sur ordinateur seulement. */
  if (/\/anime\/watch\//.test(window.location.pathname) && window.matchMedia?.("(pointer: coarse)").matches) {
    prechargeNatif(source, { segments: !(at > 0) });
    return;
  }
  const flux = masterUnePiste(m, audioDeDepart(m, source?.audioLang));
  if (estGardee(cle, at, flux) || estPrise(cle)) return;
  const url = URL.createObjectURL(new Blob([flux], { type: "application/vnd.apple.mpegurl" }));
  const v = document.createElement("video");
  v.muted = true;
  v.preload = "auto";
  /* PAS `buffered` : en natif Chrome y annonce tout l'episode des les
     metadonnees (mesure : [0, 1541]). L'image a la bonne position, elle, dit
     vrai ; a l'arret il charge ensuite deux segments de plus, puis s'arrete. */
  let essais = 0;
  const horloge = window.setInterval(() => {
    // Prise par le lecteur : elle n'est plus a nous.
    if (v.parentNode) return window.clearInterval(horloge);
    if (v.readyState < 2 || v.seeking || Math.abs(v.currentTime - at) > 1) return;
    // Decodable mais pas peinte : le dessin serait vide. 12 s au plus.
    if (surImage && !surImage(v) && ++essais < 120) return;
    window.clearInterval(horloge);
  }, 100);
  gardeVideo({ cle, pos: at, video: v, flux }, () => {
    window.clearInterval(horloge);
    v.removeAttribute("src");
    v.load();
    URL.revokeObjectURL(url);
  });
  if (at > 0) v.addEventListener("loadedmetadata", () => (v.currentTime = at), { once: true });
  v.src = url;
  v.load();
}

/** Le texte d'un master a une seule piste son (`language` = code complet). */
export function masterUnePiste(m: NativeMaster, language: string | null, toutesHd = false): string {
  const a = m.audios.find((x) => x.language === language) || m.audios[0];
  const out = ["#EXTM3U", "#EXT-X-VERSION:3"];
  if (a) {
    out.push(
      `#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="${q(a.name)}",DEFAULT=YES,AUTOSELECT=YES,` +
        `LANGUAGE="${q(a.language)}",CHANNELS="${q(a.channels || "2")}",URI="${a.uri}"`,
    );
  }
  // Sous 720p retire, plus haut debit en tete (cf. variantesGardees).
  for (const v of toutesHd ? variantesHd(m) : variantesGardees(m)) {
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
