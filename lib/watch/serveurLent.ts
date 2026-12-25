/**
 * SERVEUR VIDEO VRAIMENT TROP LENT (25/12/2026, Heavy Knight 8 en VF : 0,8 Mbit/s
 * chez `prx-de-w-3` pour un 1080p qui en demande 3 a 6, la ou un autre episode du
 * meme lecteur arrive a 50).
 *
 * « Qualite d'abord » (lib/watch/hlsBandwidth) interdit de descendre sous 720p :
 * l'image n'arrivait jamais. La regle tient partout ailleurs. Ici seulement, quand
 * le debit MESURE ne peut pas suivre et que la reserve s'epuise :
 *   1. la page cherche un autre lecteur de la meme langue, HD et rapide (`cherche`) ;
 *   2. sinon la qualite baisse (`allege`), et remonte des que le debit le permet.
 *
 * Flux DIRECTS seulement : megaplay, par le Worker, livre parfois un premier segment
 * a froid en 15 s puis tout le reste d'un coup ; ce n'est pas un serveur lent.
 */
import { notify } from "@/lib/notifications/noticeStore";
import { diag } from "@/lib/diag";

/** Octets observes avant de juger, en temps de telechargement effectif. */
const PREUVE_MS = 4000;
/** Sous cette part du debit necessaire, aucune reserve ne tient. */
const TROP_LENT = 0.7;
/** Au-dela de cette reserve, rien ne presse. */
const RESERVE_S = 12;
/** On remonte quand trois segments de suite laissent cette marge. */
const MARGE_RETOUR = 1.5;
/** La page a ce temps pour trouver mieux avant que l'image baisse. */
const RECHERCHE_MS = 5000;

type Niveau = { bitrate?: number; maxBitrate?: number; averageBitrate?: number; height?: number };

/** Le debit moyen d'un niveau : `BANDWIDTH` est une pointe, ~1,6 fois la moyenne. */
export const debitMoyen = (l?: Niveau): number => l?.averageBitrate || (l?.maxBitrate || l?.bitrate || 0) * 0.6;

/** Le niveau a prendre a ce debit : le plus haut qui tienne, sinon le plus bas. */
export function niveauTenable(niveaux: Niveau[], bps: number): number {
  const rangs = niveaux.map((l, i) => ({ i, d: debitMoyen(l) })).sort((a, b) => a.d - b.d);
  if (!rangs.length) return -1;
  return (rangs.filter((r) => r.d <= bps * 0.85).pop() || rangs[0]).i;
}

/** Vrai si, a ce debit, la reserve sera vide avant la fin du segment en cours. */
export function tropLent(o: { bps: number; besoin: number; reserve: number; restantOctets: number }): boolean {
  if (!(o.bps > 0) || !(o.besoin > 0) || o.reserve >= RESERVE_S) return false;
  return o.bps < o.besoin * TROP_LENT && (o.restantOctets * 8) / o.bps > o.reserve;
}

/**
 * Surveille une instance hls.js. `cherche` rend vrai si la page change de lecteur ;
 * il n'est appele qu'une fois. Rend l'arret.
 */
export function surveilleLenteur(
  hls: any,
  o: { cherche: (m: { bps: number; at: number }) => Promise<boolean>; message: (hauteur: number) => string },
): () => void {
  let frag: any = null;
  let octets = 0; // segments finis depuis le debut de la mesure
  let vus = 0; // du segment en cours
  let echantillons: { ms: number; o: number }[] = [];
  let ms = 0;
  let avant = Date.now();
  let cherche = false;
  let occupe = false;
  let fini = false;
  /** Niveau pose par nous ; -1 : l'ABR d'hls.js decide. */
  let baisse = -1;
  let bons: number[] = [];
  let retours = 0;

  const aZero = () => ((echantillons = []), (ms = 0), (octets = 0), (vus = 0));
  const charge = (_e: unknown, d: any) => {
    if (d?.frag?.type !== "main") return;
    // Un nouveau segment garde l'histoire : le serveur est le meme.
    frag = d.frag;
    vus = 0;
  };
  const chargee = (_e: unknown, d: any) => {
    if (d?.frag?.type !== "main") return;
    const s = d.frag.stats;
    octets += s?.loaded || 0;
    vus = 0;
    frag = null;
    if (baisse < 0) return;
    // Un reglage pris dans le menu pendant ce temps l'emporte : on se retire.
    if (hls.autoLevelEnabled || hls.manualLevel !== baisse) return void (baisse = -1);
    const duree = s?.loading ? s.loading.end - s.loading.first : 0;
    if (duree > 20 && s.loaded > 100_000) bons = [...bons.slice(-2), (s.loaded * 8000) / duree];
    const hd = Math.min(...hls.levels.filter((l: Niveau) => (l.height || 0) >= 720).map(debitMoyen));
    // Chaque rechute demande plus de marge : pas de va-et-vient.
    if (bons.length === 3 && Number.isFinite(hd) && Math.min(...bons) > hd * MARGE_RETOUR * (1 + retours)) {
      diag("serveur-lent", { retour: true, bps: Math.round(Math.min(...bons)) });
      retours++;
      baisse = -1;
      bons = [];
      aZero();
      hls.loadLevel = -1; // le plancher 720p (`minAutoBitrate`) est toujours pose
    }
  };

  const position = () => {
    const v = hls.media as HTMLVideoElement | null;
    return v && (v.currentTime > 0 || v.readyState > 0) ? v.currentTime : Math.max(0, hls.startPosition || 0);
  };
  const reserve = () => {
    const v = hls.media as HTMLVideoElement | null;
    if (!v) return 0;
    for (let i = 0; i < v.buffered.length; i++)
      if (v.buffered.start(i) <= v.currentTime + 0.5 && v.buffered.end(i) > v.currentTime) return v.buffered.end(i) - v.currentTime;
    return 0;
  };

  const allege = (bps: number, actuel: number) => {
    // Qualite choisie a la main ou « toujours au maximum » : jamais touchee.
    if (!hls.autoLevelEnabled) return;
    const n = niveauTenable(hls.levels || [], bps);
    if (n < 0 || n === actuel || debitMoyen(hls.levels[n]) >= debitMoyen(hls.levels[actuel])) return;
    const at = position();
    baisse = n;
    bons = [];
    diag("serveur-lent", { bps: Math.round(bps), hauteur: hls.levels[n]?.height });
    hls.stopLoad(); // le segment HD en cours prendrait encore une minute
    hls.loadLevel = n;
    hls.startLoad(at);
    if (!retours) notify(o.message(hls.levels[n]?.height || 480), { id: "serveur-lent", type: "message", duration: 6000 });
  };

  const tour = async () => {
    const passe = Date.now() - avant;
    avant = Date.now();
    if (occupe || fini || baisse >= 0 || !frag || document.hidden || navigator.onLine === false) return;
    const recu = Number(frag.stats?.loaded) || 0;
    if (!recu) return; // rien d'arrive : une panne, pas une lenteur (cf. la veille de la 1re image)
    if (!vus && !echantillons.length) echantillons.push({ ms: 0, o: octets + recu });
    vus = recu;
    ms += passe;
    echantillons.push({ ms, o: octets + recu });
    echantillons = echantillons.filter((e) => ms - e.ms <= PREUVE_MS * 2);
    const [a, b] = [echantillons[0], echantillons[echantillons.length - 1]];
    if (b.ms - a.ms < PREUVE_MS) return;
    const bps = ((b.o - a.o) * 8000) / (b.ms - a.ms);
    const niveau = hls.levels?.[frag.level];
    const total = Number(frag.stats?.total) || 0;
    const besoin = total > recu && frag.duration ? (total * 8) / frag.duration : debitMoyen(niveau);
    // Un niveau HD moins lourd tiendrait : l'ABR d'hls.js y descend tout seul.
    const hd = (hls.levels || []).filter((l: Niveau) => (l.height || 0) >= 720).map(debitMoyen);
    if (hd.length > 1 && bps >= Math.min(...hd) * TROP_LENT) return;
    const restantOctets = Math.max(0, (besoin * (frag.duration || 0)) / 8 - recu);
    if (!tropLent({ bps, besoin, reserve: reserve(), restantOctets })) return;
    const actuel = frag.level;
    diag("serveur-lent", { bps: Math.round(bps), besoin: Math.round(besoin), reserve: Math.round(reserve()) });
    occupe = true;
    try {
      if (!cherche) {
        cherche = true;
        const p = o.cherche({ bps, at: position() }).catch(() => false);
        if (await Promise.race([p, new Promise<boolean>((r) => setTimeout(() => r(false), RECHERCHE_MS))])) return;
      }
      // Le segment a pu finir pendant la recherche.
      if (!fini && hls.media !== undefined && reserve() < RESERVE_S) allege(bps, actuel);
    } finally {
      occupe = false;
      aZero();
      avant = Date.now();
    }
  };

  const id = setInterval(() => void tour(), 500);
  const arret = () => {
    if (fini) return;
    fini = true;
    clearInterval(id);
    try {
      hls.off("hlsFragLoading", charge);
      hls.off("hlsFragLoaded", chargee);
      hls.off("hlsDestroying", arret);
    } catch {}
  };
  hls.on("hlsFragLoading", charge);
  hls.on("hlsFragLoaded", chargee);
  hls.on("hlsDestroying", arret);
  return arret;
}
