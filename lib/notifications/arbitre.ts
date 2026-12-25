import { getLang } from "@/lib/i18n/languagePref";
import { genreVoulu, getNotifPrefs } from "@/lib/prefs/notifPrefs";
import { relis, toutes, type Ligne } from "./boite";
import { ouvreSur } from "./cloche";
import { code, trace } from "./diagnostic";
import { mene } from "./mene";
import { notify } from "./noticeStore";
import { idIci } from "./push";
import { cleGroupe, gros, mots } from "./textes";

/**
 * QUELLE ALERTE A-T-ON TOUCHEE ? iPhone et iPad seulement (docs/NOTIFICATIONS.md). Tout passe ici, et
 * une seule reponse sort. App deja lancee, iOS la remet a l'ecran sans dire l'appui (WebKit 268797,
 * 282935). On le retrouve : une alerte envoyee et plus affichee est celle qu'on a touchee.
 *
 *  - Envoyees : le serveur le dit (`pousse`, boite.ts), et ce que la page a vu affiche. PAS les notes du
 *    service worker : la page deja ouverte ne les voit pas avant d'etre rechargee (282935), d'ou
 *    « une fois sur cinq » (25/12/2026, Luc).
 *  - Affichees : `getNotifications()`, par etiquette. L'etiquette est la cle (`corpsDe`, envoi.ts).
 *  - Un signal d'iOS qui vise une alerte deja servie est en retard : celle qui manque passe devant.
 *  - Plusieurs manquent : on ne devine pas, une notice propose la plus recente.
 */
export type Signal = { cle: string; par: "adresse" | "note" | "message"; lien?: string };

/** iOS retire l'alerte touchee avec du retard : on regarde encore jusque la. */
const DUREE_MS = 8000;
const PAS_MS = [0, 300, 700, 1300];
/** Le serveur l'a envoyee, l'iPhone ne l'a peut-etre pas encore recue. */
const LIVRAISON_MS = 4000;
/** Sans reponse du serveur, on decide avec ce qu'on sait. */
const SERVEUR_MS = 2500;
/** Le meme appui, dit par un autre chemin. */
const ECHO_MS = 10_000;
/** L'adresse d'un appui deja servi : on laisse sa chance a celle qui manque. */
const DOUTE_MS = 900;
/** Au-dela, l'app a ete gelee entre-temps : personne ne touche une alerte si vite apres etre sorti. */
const DEPART_MS = 300;
const VIEILLE_MS = 36 * 3_600_000;
/** App a l'ecran : une banniere touchee ne la fait pas dormir. Elle reste cinq secondes, on la touche vite. */
const RONDE_MS = 1000;

/** `depuis` : ce qui est parti avant ne compte pas. `vues` : affichees un jour. `faites` : servies ou
    oubliees le `le`, ouvertes le `t` (0 = jamais). */
type Faite = { cle: string; t: number; le: number };
type Memoire = { depuis: number; vues: string[]; faites: Faite[] };
const CLE = "aniscroll:ici:alertes";
function lis(): Memoire {
  try {
    const m = JSON.parse(localStorage.getItem(CLE) || "null");
    if (m?.depuis) return m;
  } catch {
    /* illisible : on repart de maintenant */
  }
  const m = { depuis: Date.now(), vues: [], faites: [] };
  ecris(m);
  return m;
}
function ecris(m: Memoire) {
  try {
    localStorage.setItem(CLE, JSON.stringify({ ...m, vues: m.vues.slice(-60), faites: m.faites.slice(-120) }));
  } catch {
    /* stockage refuse */
  }
}
/** Renvoyee depuis (une nouvelle demande d'ami garde sa cle) : c'est une autre alerte. */
const faite = (m: Memoire, cle: string): Faite | undefined => {
  const f = m.faites.find((x) => x.cle === cle);
  return f && (toutes().find((l) => l.n.cle === cle)?.pousse ?? 0) > f.le ? undefined : f;
};
const ouverteLe = (cle: string) => faite(lis(), cle)?.t ?? 0;
function range(cles: string[], t = 0) {
  if (!cles.length) return;
  const m = lis();
  ecris({ ...m, vues: m.vues.filter((x) => !cles.includes(x)), faites: [...m.faites.filter((x) => !cles.includes(x.cle)), ...cles.map((cle) => ({ cle, t, le: Date.now() }))] });
}

type Envoyee = { cle: string; pousse: number; l?: Ligne };
/** Ce que le serveur dit avoir envoye a cet appareil. Plus de trois d'un coup : une seule alerte (alerte.ts). */
function envoyees(m: Memoire): Envoyee[] {
  const prefs = getNotifPrefs();
  const lots = new Map<number, Ligne[]>();
  for (const l of toutes()) {
    const p = l.pousse;
    if (!p || p < m.depuis || Date.now() - p > VIEILLE_MS || (l.ici && l.ici <= p)) continue;
    if (!l.n.test && !l.n.rappel && !genreVoulu(l.n.genre, prefs)) continue;
    lots.set(p, [...(lots.get(p) ?? []), l]);
  }
  return [...lots].flatMap(([p, ls]) => (ls.length > 3 ? [{ cle: cleGroupe(p), pousse: p, l: ls[0] }] : ls.map((l) => ({ cle: l.n.cle, pousse: p, l }))));
}

/** Une alerte de groupe ouvre le menu, sur sa premiere carte ; les autres, leur page. */
function ouvre(cle: string, pourquoi: string, lien?: string) {
  trace(`ouvre ${code(cle)} : ${pourquoi}`);
  const e = envoyees(lis()).find((x) => x.cle === cle);
  range([cle], Date.now());
  if (cle.startsWith("groupe:")) ouvreSur(e?.l?.n.cle ?? cle);
  else void mene(cle, lien);
}

async function affichees(): Promise<string[] | null> {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    return reg?.getNotifications ? (await reg.getNotifications()).map((n) => n.tag).filter(Boolean) : null;
  } catch {
    return null;
  }
}

type Vu = { la: string[]; attendues: string[]; manquent: Envoyee[] };
/** Ce qui devrait etre affiche, et ce qui ne l'est plus. `null` = iOS ne le dit pas. */
async function regarde(): Promise<Vu | null> {
  const la = await affichees();
  if (!la) return null;
  const m = lis();
  const neuves = la.filter((x) => !m.vues.includes(x) && !faite(m, x));
  if (neuves.length) ecris({ ...m, vues: [...m.vues, ...neuves] });
  const env = envoyees(m);
  const vues = [...m.vues, ...neuves];
  /* Vue affichee : elle compte, meme lue depuis. Jamais vue : seulement si elle est encore a lire. */
  const l: Envoyee[] = [
    ...vues.map((cle) => env.find((x) => x.cle === cle) ?? { cle, pousse: 0, l: toutes().find((x) => x.n.cle === cle) }),
    ...env.filter((x) => !vues.includes(x.cle) && Date.now() - x.pousse > LIVRAISON_MS && !x.l?.n.luLe && !x.l?.retire),
  ].filter((x) => !faite(m, x.cle));
  return { la, attendues: l.map((x) => x.cle), manquent: l.filter((x) => !la.includes(x.cle)) };
}

/** Plusieurs ont disparu : effacees, ou touchee parmi elles. Un appui suffit pour y aller. */
function propose(l: Envoyee[]) {
  const e = l.filter((x) => x.l && !x.l.n.luLe && !x.l.retire).sort((a, b) => b.pousse - a.pousse)[0];
  if (!e?.l) return;
  const { n } = e.l;
  const langue = getLang() === "fr" ? "fr" : "en";
  trace(`propose ${code(e.cle)}`);
  notify(gros(n, langue), {
    id: "alerte-manquee",
    description: mots(n, langue).phrase,
    duration: 9000,
    action: { label: langue === "fr" ? "Ouvrir" : "Open", onClick: () => ouvre(e.cle, "notice") },
  });
}

let quete = 0;
/** Le signal en cours d'examen : le meme appui, redit par la note, ne le remplace pas. */
let examine: string | null = null;
/** Une recherche tourne : la ronde se tait, sinon elle ouvrirait sous le doigt ce que la recherche a laisse. */
let enCours = 0;
/** `devine` : l'app revient, une alerte manquante a ete touchee. Sans signal ni `devine`, on met a jour. */
export async function cherche(o: { signal?: Signal; devine?: boolean } = {}): Promise<void> {
  let signal = o.signal;
  let devine = !!o.devine;
  if (signal && signal.cle === examine) return;
  if (signal && signal.par !== "adresse" && Date.now() - ouverteLe(signal.cle) < ECHO_MS) {
    trace(`${signal.par} ${code(signal.cle)} : deja ouverte`);
    signal = undefined;
    if (!devine) return;
  }
  if (!signal && !idIci()) return; // aucune alerte ne vient ici
  const moi = ++quete;
  examine = signal?.cle ?? null;
  const mienne = () => moi === quete;
  const t0 = Date.now();
  const age = () => Date.now() - t0;
  const doigt = () => (devine = false);
  document.addEventListener("pointerdown", doigt, { capture: true, once: true });
  enCours++;
  let su = !devine && !signal;
  const demande = () =>
    void relis().then((ok) => {
      su = true;
      trace(`serveur : ${ok ? "lu" : "muet"} en ${age()} ms`);
    });
  try {
    if (signal) {
      const { cle, par, lien } = signal;
      const deja = ouverteLe(cle);
      trace(`${par} ${code(cle)}${deja ? " : deja servie" : ""}`);
      if (!deja) {
        ouvre(cle, par, lien);
        // Le reste de ce qui a disparu date d'avant : il ne doit rien ouvrir ensuite.
        const r = await regarde();
        if (mienne()) range((r?.manquent ?? []).map((x) => x.cle).filter((x) => x !== cle));
        return;
      }
      devine = true; // en retard : une autre manque peut-etre
    }
    if (devine) demande();
    for (let i = 0; mienne() && age() < DUREE_MS; i++) {
      if (su || age() > SERVEUR_MS) {
        const r = await regarde();
        if (!mienne()) return;
        if (r?.manquent.length) {
          trace(`${r.manquent.length} manque(nt) sur ${r.attendues.length}, ${r.la.length} affichee(s), ${age()} ms : ${r.manquent.map((x) => code(x.cle)).join(" ")}`);
          if (devine && r.manquent.length === 1) return ouvre(r.manquent[0].cle, "elle manque");
          range(r.manquent.map((x) => x.cle));
          if (devine) propose(r.manquent);
          devine = false;
        }
        /* Rien ne le contredit : le signal vaut. */
        if (signal && age() > DOUTE_MS) {
          return ouvre(signal.cle, `${signal.par}, rien ne manque`, signal.lien);
        }
        if (!r && !signal) break;
      }
      await new Promise((ok) => setTimeout(ok, PAS_MS[i + 1] ? PAS_MS[i + 1] - PAS_MS[i] : 700));
    }
    if (o.devine && devine) trace(`rien ne manque, ${(await affichees())?.length ?? "?"} affichee(s)`);
  } finally {
    enCours--;
    if (mienne()) examine = null;
    document.removeEventListener("pointerdown", doigt, { capture: true });
  }
}

/** On quitte l'app : ce qui est parti pendant qu'on la regardait ne compte plus. */
export async function quitte(): Promise<void> {
  quete++;
  examine = null;
  const t0 = Date.now();
  const r = await regarde();
  /* iOS gele l'app en plein compte : la reponse arrive au retour, et l'alerte qu'on vient de toucher y
     manque deja. L'oublier ici, c'etait ne rien ouvrir. */
  if (r?.manquent.length && document.hidden && Date.now() - t0 < DEPART_MS) range(r.manquent.map((x) => x.cle));
}

/** App a l'ecran : une banniere qui disparait a ete touchee ; une nouvelle apporte sa carte. Rien ne le
    dit a la page, iOS affiche l'alerte lui-meme. Un appel local, sans reseau. */
export function ronde(): () => void {
  let avant: Set<string> | null = null;
  /* iOS gele la minuterie en veille : au retour, elle comparerait avec l'avant-veille et oublierait ce que
     `cherche` doit trouver. */
  const veille = () => void (avant = null);
  document.addEventListener("visibilitychange", veille);
  const id = window.setInterval(async () => {
    if (document.hidden || enCours || !idIci()) return void (avant = null);
    const la = await affichees();
    if (!la || document.hidden || enCours) return void (avant = null);
    const deja = avant;
    avant = new Set(la);
    if (!deja) return;
    if (la.some((x) => !deja.has(x))) {
      await regarde();
      void relis();
    }
    const parties = [...deja].filter((x) => !la.includes(x) && !faite(lis(), x));
    if (!parties.length) return;
    if (parties.length > 1) return range(parties);
    trace(`banniere ${code(parties[0])} partie, app a l'ecran`);
    quete++;
    ouvre(parties[0], "banniere");
  }, RONDE_MS);
  return () => {
    document.removeEventListener("visibilitychange", veille);
    window.clearInterval(id);
  };
}
