import { notify } from "@/lib/notifications/noticeStore";
import { getServer } from "@/lib/servers";
import { getTitlePref, pickTitle } from "@/lib/prefs/titlePref";
import { getPlayerPrefs } from "@/lib/prefs/playerPrefs";
import { getHideSpoilers, getPorteeSpoilers } from "@/lib/prefs/spoilerPrefs";
import { peekLocalEntry } from "@/lib/list/localList";
import { fixApostrophes } from "@/lib/text/apostrophes";
import { getResumeTime, saveProgress } from "@/lib/watch/progress";
import { decoupe, getOutroStart, nettoieSkips } from "@/lib/watch/chapitres";
import { numeroAffiche } from "@/lib/anilist/saisonsFusionnees";
import { prefetchSkips, type Skip } from "@/lib/skip/prefetchSkips";
import { prechargeSuivant, suisEpisode } from "./suivi";
import { connecte, donneCompte, parChromecast, prepare, quitte, relis } from "./chromecast";
import { adopteCompte as prendsPiece, connecteCode, donneCompteCode, lacheCompte, parCode, reprendsCode, codeEnCours, type Refus } from "./code";
import { airplayDispo, ouvreAirplay, parAirplay } from "./airplay";
import { suites } from "./transport";
import { ecoute, enConnexion, lisEtat, pose, type Demande, type Media } from "./etat";
import { chargeInfos, voisin, type InfosAnime } from "./infos";
import { candidats, demandeNatif, diffusable, lisibleParOrdi, trouveFlux, unLecteur, type Cible, type Flux } from "./source";
import { chargeDispo, presents } from "@/lib/watch/dispo";
import { previens } from "./compte";
import { fermeOrdi, ordiDispo, ouvreOrdi, suisOrdi } from "./ordinateur";

/** LA DIFFUSION, vue par le site : lancer un episode, passer au suivant, s'arreter. */
const TRANSPORTS = { chromecast: parChromecast, code: parCode, compte: parCode, airplay: parAirplay };
const tele = () => TRANSPORTS[lisEtat().via ?? "chromecast"];
export const cible = () => tele().cible;
export const cibleChromecast = parChromecast.cible;

type T = (cle: string, o?: Record<string, unknown>) => string;
let t: T = (c) => c;
/** La langue du site, donnee par la telecommande et le lecteur. */
export const poseTraduction = (f: T) => {
  t = f;
};

export { prepare };

let envoi: AbortController | null = null;
/** Lecteurs que la tele a refuses pour l'episode en cours. */
let refuses = new Set<string>();

export const estVF = (server: string) => getServer(server)?.lang === "vf";
export const nomLecteur = (id: string) => getServer(id)?.name.split(" ").pop() ?? id;
const erreur = (cle: string) => notify.error(t(cle), { id: "tele", duration: 8000 });

/** « Diffuser » : vers la tele deja connectee, sinon la fenetre de choix (ChoixTele). */
export function demandeDiffusion(demande: Demande, temps: number): void {
  if (enConnexion(lisEtat())) return;
  const e = lisEtat();
  // Deja sur la tele : son heure fait foi, pas celle de la video en pause dans la page.
  if (e.via && e.media?.aniId === demande.aniId && e.media.episode === demande.episode && e.temps > 0) temps = e.temps;
  if (e.via) void envoie(demande, temps);
  else pose({ choix: { demande, temps } });
}
export const fermeChoix = () => pose({ choix: null });

/* ── La source, cherchee pendant que le visiteur choisit sa tele ── */
const PRET_MS = 2 * 60_000;
let pret: { cle: string; a: number; flux: Promise<Flux | null> } | null = null;
const clePret = (d: Demande, c: Cible) => `${d.aniId}:${d.episode}:${d.server}:${c}:${lisEtat().natif}`;
export function prepareFlux(d: Demande, c: Cible): Promise<Flux | null> {
  const cle = clePret(d, c);
  if (pret?.cle === cle && Date.now() - pret.a < PRET_MS) return pret.flux;
  const flux = trouveFlux(d.aniId, d.episode, d.server, c).catch(() => null);
  pret = { cle, a: Date.now(), flux };
  return flux;
}
/** Une seule fois : un envoi suivant redemande, les adresses expirent. */
function reprendsFlux(d: Demande): Promise<Flux | null> | null {
  const p = pret;
  if (!p || p.cle !== clePret(d, cible()) || Date.now() - p.a > PRET_MS) return null;
  pret = null;
  return p.flux;
}

/** Un lecteur survole dans le panneau : sa source est deja la quand on clique. Seulement au
    survol, pas tous a l'ouverture : chaque recherche compte dans le quota Vercel. */
let survol: { cle: string; a: number; flux: Promise<Flux | null> } | null = null;
export function prepareLecteur(server: string): void {
  const m = lisEtat().media;
  if (!m || m.server === server) return;
  const cle = `${m.aniId}:${m.episode}:${server}`;
  if (survol?.cle === cle && Date.now() - survol.a < PRET_MS) return;
  survol = { cle, a: Date.now(), flux: unLecteur(m.aniId, m.episode, server).catch(() => null) };
}
async function duSurvol(d: Demande): Promise<Flux | null> {
  const s = survol;
  survol = null;
  return s?.cle === `${d.aniId}:${d.episode}:${d.server}` && Date.now() - s.a < PRET_MS ? s.flux : null;
}

/** Le code lu sur la tele, puis l'episode. */
export async function diffuseParCode(code: string): Promise<true | Refus> {
  const { choix } = lisEtat();
  const r = await connecteCode(code);
  if (r !== true) return r;
  aPrevenir = true;
  fermeChoix();
  if (choix) void envoie(choix.demande, choix.temps);
  return true;
}

/** Ce lecteur n'arrive sur un Chromecast que par cet ordinateur (ordinateur.ts). */
export const parOrdinateur = (server: string) => ordiDispo() && !diffusable(server, cibleChromecast) && lisibleParOrdi(server);

/** Aucun lecteur de cette langue ne part en direct vers un Chromecast. */
export async function sansDirect(d: Demande): Promise<boolean> {
  if (!parOrdinateur(d.server)) return false;
  const dispo = await chargeDispo(d.aniId, d.episode, estVF(d.server) ? "dub" : "sub").catch(() => null);
  const la = new Set(presents(dispo));
  return la.size > 0 && !candidats(d.server, cibleChromecast).some((id) => la.has(id));
}

/** Depuis un clic : Chrome ouvre sa liste d'appareils, puis on envoie l'episode. En direct
    d'abord, avec un lecteur de la meme langue s'il le faut : l'image de l'ordinateur est
    recompressee en temps reel, et saccade (Luc, 25/12/2026). */
export async function diffuseChromecast(ordi = false): Promise<boolean> {
  const { choix } = lisEtat();
  if (choix && ordi) return diffuseOrdi(choix.demande, choix.temps);
  try {
    if (!(await connecte(!!choix && demandeNatif(choix.demande.server)))) return false;
  } catch {
    erreur("tele.errConnect");
    return false;
  }
  aPrevenir = true;
  fermeChoix();
  if (choix) void envoie(choix.demande, choix.temps);
  return true;
}

/** Le Chromecast recoit l'image de cet ordinateur. Une diffusion directe en cours ne s'arrete
    qu'une fois l'ordinateur relie : refermer la liste ne coupe rien. */
async function diffuseOrdi(demande: Demande, temps: number, avant?: Demande): Promise<boolean> {
  try {
    const code = await ouvreOrdi();
    if (!code) return false;
    if ((await connecteCode(code)) !== true) throw new Error("relais");
  } catch {
    fermeOrdi();
    erreur("tele.errComputer");
    if (avant && !lisEtat().via) pose({ choix: { demande: avant, temps } });
    return false;
  }
  if (avant) quitte();
  else aPrevenir = true;
  pose({ parOrdi: true, prete: false, mesure: null, appareil: "Chromecast" });
  suisOrdi(() => {
    if (retour) retour.coupe = true;
    else arrete();
  });
  fermeChoix();
  void envoie(demande, temps);
  return true;
}

/** Retour en direct en cours : le Chromecast quitte notre page avant que la seance de Google
    soit la, et ce n'est pas un arret. */
let retour: { coupe: boolean } | null = null;
async function repasseDirect(demande: Demande, temps: number): Promise<boolean> {
  if (retour) return false;
  const moi = (retour = { coupe: false });
  let ok = false;
  try {
    ok = await connecte(demandeNatif(demande.server));
  } catch {
    erreur("tele.errConnect");
  }
  if (ok) {
    parCode.arrete(); // `via` est deja « chromecast » : seule la page tele s'en va
    pose({ parOrdi: false, prete: false, mesure: null });
  }
  retour = null;
  if (ok) return envoie(demande, temps);
  if (moi.coupe) arrete();
  return false;
}

export { airplayDispo };
/** Depuis un clic : Safari ouvre sa liste, l'episode part quand une tele est choisie. */
export function diffuseAirplay(): void {
  const { choix } = lisEtat();
  ouvreAirplay(() => {
    fermeChoix();
    if (choix) void envoie(choix.demande, choix.temps);
  });
}

/** Apres un rechargement : la tele joue peut-etre encore. */
export function reprends(): void {
  installe();
  if (codeEnCours()) reprendsCode();
  else void prepare();
}

/** Une tele lancee par un autre appareil du compte (compte.ts). */
export function adopteCompte(...args: Parameters<typeof prendsPiece>): boolean {
  if (!prendsPiece(...args)) return false;
  installe();
  return true;
}
/** Deconnexion ou changement de compte : la tele d'ici change de piece, celle d'un autre est lachee. */
export function changeCompte(): void {
  lacheCompte();
  void donneCompte();
  void donneCompteCode();
}

/** L'episode sans ce que le lecteur y a ajoute. */
const seul = ({ aniId, malId, episode, server, titre, sousTitre, image, audio }: Media): Demande => ({ aniId, malId, episode, server, titre, sousTitre, image, audio });

type Options = {
  /** Meme episode : les refus de la tele restent connus. */
  garde?: boolean;
  /** Lecteur choisi a la main : lui seul, et en cas d'echec retour a celui-ci. */
  retour?: Demande;
};
/** Le dernier lecteur remplacant annonce : une fois suffit. */
let annonce = "";
/** Une diffusion vient d'etre lancee d'ici : au premier episode qui joue, on previent les autres appareils. */
let aPrevenir = false;

export async function envoie(d: Demande, temps: number, { garde, retour }: Options = {}): Promise<boolean> {
  envoi?.abort();
  clearTimeout(sautEnAttente);
  const ac = (envoi = new AbortController());
  if (!garde) refuses = new Set();
  /* Autre lecteur, meme episode : la barre reste comme elle est (remise a zero, elle paraissait finie). */
  const avant = lisEtat();
  const memeEpisode = avant.media?.aniId === d.aniId && avant.media.episode === d.episode;
  let cover: string | null = (avant.media?.aniId === d.aniId && avant.media.cover) || null;
  const affiche = chargeInfos(d.aniId, estVF(d.server)).then((i) => (cover = i?.info?.coverImage?.extraLarge || i?.info?.coverImage?.large || cover));
  pose({
    charge: true,
    temps,
    reel: null,
    ...(!memeEpisode && { duree: 0, segments: [] }),
    lecture: false,
    media: { ...d, cover, url: "", hls: true, audioLang: null, pistes: [], incrustes: false },
  });
  const revient = () => {
    notify(t("tele.backTo", { name: nomLecteur(d.server), back: nomLecteur(retour!.server) }), { id: "tele", duration: 8000 });
    return envoie(retour!, temps);
  };
  let silences = 0;
  let essais = 0;
  const liaison = lisEtat().prete ? null : lisEtat().chrono?.liaison ?? null;
  for (;;) {
    const debut = performance.now();
    const deja = retour ? await duSurvol(d) : !refuses.size ? await reprendsFlux(d) : null;
    const flux = deja ?? (retour
      ? await unLecteur(d.aniId, d.episode, d.server, ac.signal, d.audio).catch(() => null)
      : silences > 1 ? null : await trouveFlux(d.aniId, d.episode, d.server, cible(), ac.signal, refuses));
    const trouve = performance.now();
    essais++;
    if (ac.signal.aborted) return false;
    if (!flux) {
      if (retour) return revient();
      const { prete } = lisEtat();
      pose({ charge: false });
      erreur(silences ? "tele.errSilence" : "tele.errSource");
      const enDirect = lisEtat().via === "chromecast";
      if (!prete) arrete(); // elle n'a jamais rien lu : la page reprend la main
      if (!prete && enDirect && !silences && parOrdinateur(d.server)) pose({ choix: { demande: d, temps, ordi: true } });
      return false;
    }
    const autre = flux.server !== d.server;
    const media: Media = { ...d, cover, ...flux, ...(autre && !refuses.has(d.server) && { voulu: d.server }) };
    const piste = pisteDeDepart(flux);
    pose({ media, piste });
    try {
      await tele().charge(media, temps, piste);
    } catch (e: any) {
      if (ac.signal.aborted) return false;
      if (e?.message === "delai") silences++;
      if (!lisEtat().via) return false; // la tele est partie
      if (retour) return revient();
      refuses.add(flux.server);
      continue;
    }
    if (ac.signal.aborted) return false;
    const paire = autre ? `${d.server}>${flux.server}` : "";
    if (autre && paire !== annonce) notify(t(lisEtat().via === "chromecast" && parOrdinateur(d.server) ? "tele.directServer" : "tele.otherServer", { name: nomLecteur(flux.server) }), { id: "tele" });
    annonce = paire;
    const chrono = { liaison, source: (trouve - debut) / 1000, tele: (performance.now() - trouve) / 1000, essais };
    pose({ charge: false, prete: true, vitesse: 1, chrono });
    if (aPrevenir) previens();
    aPrevenir = false;
    if (lisEtat().via === "chromecast") relis();
    void prendsSegments(media);
    if (!media.cover) void affiche.then((c) => c && lisEtat().media === media && tele().message?.({ type: "infos", aniId: d.aniId, cover: c }));
    return true;
  }
}

/** Meme episode, meme seconde, avec le lecteur choisi dans le panneau. Depuis un clic. */
export function choisisLecteur(server: string): Promise<boolean> {
  const { media, temps } = lisEtat();
  if (!media || media.server === server) return Promise.resolve(false);
  memorise();
  const avant = { ...seul(media), audio: undefined };
  if (lisEtat().via === "chromecast" && parOrdinateur(server)) return diffuseOrdi({ ...avant, server }, temps, avant);
  if (lisEtat().parOrdi && diffusable(server, cibleChromecast)) return repasseDirect({ ...avant, server }, temps);
  return envoie({ ...avant, server }, temps, media.url ? { retour: avant } : {});
}

/** La langue entendue. */
export const audioActuel = (m: Media) => m.audioLang ?? (estVF(m.server) ? "fr" : "ja");
/** Meme lecteur, meme seconde, autre langue. Frembed en a un par langue ; anizone, une piste. */
export function choisisAudio(lang: string): Promise<boolean> {
  const { media, temps } = lisEtat();
  if (!media) return Promise.resolve(false);
  const jumeau = /^frembed/.test(media.server) ? (lang === "fr" ? "frembed" : "frembed-vo") : null;
  if (jumeau) return choisisLecteur(jumeau);
  memorise();
  const avant = seul(media);
  return envoie({ ...avant, audio: lang }, temps, { retour: avant });
}

/* Le choix de sous-titres vaut jusqu'a la fin de la diffusion, page rechargee comprise. */
type ChoixPiste = { vf: boolean; langue: string; panneaux: boolean };
const CHOIX = "aniscroll.tele.piste";
function retiens(c: ChoixPiste | null) {
  try {
    if (c) sessionStorage.setItem(CHOIX, JSON.stringify(c));
    else sessionStorage.removeItem(CHOIX);
  } catch {
    /* stockage refuse : le francais revient a l'episode suivant */
  }
}
function choixPiste(): ChoixPiste | null {
  try {
    return JSON.parse(sessionStorage.getItem(CHOIX) || "null");
  } catch {
    return null;
  }
}

/** Francais d'office (Luc, 26/12/2026), sinon la langue du site, sinon l'anglais. Une VF part sans
    sous-titres, comme sur le site ; les « panneaux seulement » ne partent jamais d'office. */
export function pisteDeDepart(f: Pick<Flux, "server" | "pistes">): number {
  const vf = estVF(f.server);
  const c = choixPiste();
  const cherche = (langue: string, panneaux = false) => f.pistes.findIndex((p) => p.language.slice(0, 2).toLowerCase() === langue && !!p.panneaux === panneaux);
  if (c && c.vf === vf) {
    if (!c.langue) return -1;
    const i = cherche(c.langue, c.panneaux);
    if (i >= 0) return i;
  }
  if (vf) return -1;
  for (const l of ["fr", (document.documentElement.lang || "fr").slice(0, 2), "en"]) {
    const i = cherche(l);
    if (i >= 0) return i;
  }
  return f.pistes.findIndex((p) => !p.panneaux);
}

/* ── Reperes d'intro et d'outro ── */
let bruts: { cle: string; skips: Skip[] } | null = null;
const cleDe = (m: Media) => `${m.aniId}:${m.episode}:${m.server}`;
async function prendsSegments(m: Media) {
  bruts = null;
  const skips = await prefetchSkips(m.malId, m.episode, m.server).catch(() => []);
  const la = lisEtat().media;
  if (!la || cleDe(la) !== cleDe(m)) return;
  bruts = { cle: cleDe(m), skips };
  posesSegments();
}
function posesSegments() {
  const { media, duree } = lisEtat();
  if (!bruts || !media || bruts.cle !== cleDe(media) || !(duree > 0)) return;
  const segments = nettoieSkips(bruts.skips, duree);
  pose({ segments });
  tele().message?.({ type: "segments", episode: media.episode, server: media.server, segments: decoupe(segments, duree) ?? [] });
}

/* ── Changer d'episode ── */
export function demandeDe(infos: InfosAnime, item: any, server: string): Demande {
  const n = Number(item.number);
  const fiche = infos.carte?.find((e: any) => Number(e.number) === n);
  const cache = getHideSpoilers() && !(getPorteeSpoilers() === "nonvus" && (peekLocalEntry(Number(infos.info.id))?.progress ?? 0) >= n);
  const nom = !cache && (fiche?.title || item.title);
  return {
    aniId: Number(infos.info.id),
    malId: infos.info.idMal || null,
    episode: n,
    server,
    titre: pickTitle(infos.info.title, getTitlePref()),
    sousTitre: `${t("common.episode")} ${numeroAffiche(infos.info.id, n)}${nom ? ` · ${fixApostrophes(nom)}` : ""}`,
    image: (!cache && (fiche?.imgHd || fiche?.img || fiche?.image)) || infos.info.coverImage?.extraLarge || infos.info.coverImage?.large || null,
  };
}

export function choisis(infos: InfosAnime, item: any): Promise<boolean> {
  const m = lisEtat().media;
  const d = demandeDe(infos, item, m?.voulu ?? m?.server ?? "animesama-ansembed-vo");
  memorise();
  return envoie(d, getResumeTime(d.aniId, d.episode) ?? 0);
}

export async function va(ecart: 1 | -1): Promise<boolean> {
  const m = lisEtat().media;
  if (!m) return false;
  const ici = await chargeInfos(m.aniId, estVF(m.server));
  const item = voisin(ici, m.episode, ecart);
  const infos = item?.reel ? await chargeInfos(item.reel.id, estVF(m.server)) : ici;
  if (!infos || !item) return false;
  memorise();
  return envoie(demandeDe(infos, item, m.voulu ?? m.server), 0);
}

const memorise = () => {
  const { media, temps, duree } = lisEtat();
  if (media && duree > 0) saveProgress(media.aniId, media.episode, temps, duree);
};

/* ── Commandes ── */
export const bascule = () => tele().bascule();
export const saute = (s: number) => {
  const { temps, duree } = lisEtat();
  cherche(Math.min(duree || Infinity, Math.max(0, temps + s)), SAUT_MS);
};
/** Des appuis qui se suivent font un seul saut : chaque saut bloque le decodeur d'une vieille cle 2 s. */
const SAUT_MS = 220;
let sautEnAttente: ReturnType<typeof setTimeout> | undefined;
/** L'apercu va plus vite que des appuis groupes : son image attend que le saut parte. */
let imagePrete: string | null = null;
export const cherche = (s: number, attends = 0) => {
  pose({ temps: s, ...(lisEtat().reel && { reel: { t: s, a: performance.now(), avance: false } }) });
  clearTimeout(sautEnAttente);
  imagePrete = null;
  const part = () => {
    sautEnAttente = undefined;
    tele().va(s);
    if (imagePrete) montreImage(s, imagePrete);
  };
  if (attends) sautEnAttente = setTimeout(part, attends);
  else part();
};
/** Faux : trop lourde. Le SDK de Google refuse un message de plus de 32 Ko (mesure le 27/12/2026). */
export const montreImage = (temps: number, image: string): boolean => {
  if (image.length > 31_000) return false;
  if (sautEnAttente) imagePrete = image;
  else if (lisEtat().via === "chromecast" || lisEtat().via === "compte") tele().message?.({ type: "image", temps, image });
  return true;
};
export const volume = (v: number) => {
  pose({ volume: v });
  tele().volume(v);
};
export const muet = () => tele().muet();
export async function vitesse(v: number) {
  const avant = lisEtat().vitesse;
  pose({ vitesse: v });
  await tele().vitesse(v).catch(() => {
    pose({ vitesse: avant });
    erreur("tele.errSpeed");
  });
}
export function choisisPiste(i: number) {
  const p = lisEtat().media?.pistes[i];
  retiens({ vf: estVF(lisEtat().media?.server ?? ""), langue: p ? p.language.slice(0, 2).toLowerCase() : "", panneaux: !!p?.panneaux });
  pose({ piste: i });
  void appliqueSousTitres();
}
export const appliqueSousTitres = () =>
  tele().sousTitres(lisEtat().piste).catch(() => erreur("tele.errSubs"));
export function arrete() {
  memorise();
  envoi?.abort();
  tele().arrete();
}
export const agrandis = (oui: boolean) => pose({ agrandie: oui });

/** La tele joue cet episode : elle seule tient sa position a jour. La video de la page, en pause a
    l'ancien endroit, l'ecrasait en se fermant (Luc, 26/12/2026). */
export const surLaTele = (aniId: unknown, episode: unknown) => {
  const { via, media } = lisEtat();
  return via != null && media?.aniId === Number(aniId) && media.episode === Number(episode);
};

/** Ou en etait la tele quand elle s'est arretee : le lecteur de la page y reprend. */
let derniere: { aniId: number; episode: number; temps: number } | null = null;
export const prendsDerniere = (aniId: number, episode: number): number | null => {
  const d = derniere;
  if (!d || d.aniId !== aniId || d.episode !== episode) return null;
  derniere = null;
  return d.temps;
};

/* ── Ce qui se passe tout seul ── */
let branchee = false;
/** Une fois par page : progression, fin d'episode, enchainement. */
export function installe() {
  if (branchee) return;
  branchee = true;
  Object.assign(suites, {
    echec: (m: Media) => {
      if (!lisEtat().pilote) return;
      refuses.add(m.server);
      void envoie({ ...seul(m), server: m.voulu ?? m.server }, lisEtat().temps, { garde: true });
    },
    bloque: () => notify(t("tele.blocked"), { id: "tele", duration: 12_000 }),
    fini: (m: Media) => {
      if (!lisEtat().pilote) return pose({ lecture: false });
      suisEpisode(m, lisEtat().duree, lisEtat().duree, true);
      if (getPlayerPrefs().autoNextEpisode) void va(1);
      else pose({ lecture: false });
    },
    coupe: (m: Media | null, temps: number) => {
      envoi?.abort();
      retiens(null);
      if (m) derniere = { aniId: m.aniId, episode: m.episode, temps };
    },
  });
  let saute: string | null = null;
  let duree = 0;
  let nSegments: unknown = null;
  ecoute(() => {
    const e = lisEtat();
    if (e.duree !== duree) {
      duree = e.duree;
      posesSegments();
    }
    if (!e.media || e.charge || !e.lecture) return;
    if (!bruts && nSegments !== e.media && e.via !== "compte") {
      nSegments = e.media; // page rechargee : les reperes sont a redemander
      void prendsSegments(e.media);
    }
    if (!e.pilote) return;
    suisEpisode(e.media, e.temps, e.duree, false, getOutroStart(e.segments, e.duree));
    prechargeSuivant(e.media, e.temps, e.duree, tele().cible);
    const prefs = getPlayerPrefs();
    const seg = e.segments.find((s) => e.temps >= s.start && e.temps < s.end - 1);
    const cle = seg && `${cleDe(e.media)}:${seg.start}`;
    if (cle && cle !== saute && ((seg!.type === "op" && prefs.autoSkipIntro) || (seg!.type === "ed" && prefs.autoSkipOutro))) {
      saute = cle;
      cherche(seg!.end >= e.duree ? Math.max(0, e.duree - 1) : seg!.end);
    }
  });
}

