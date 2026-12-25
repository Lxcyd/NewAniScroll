import { ouvreSur } from "./cloche";
import { code, trace } from "./diagnostic";

/**
 * QUELLE ALERTE A-T-ON TOUCHEE ? iPhone et iPad seulement (docs/NOTIFICATIONS.md). Tout passe ici, et
 * une seule reponse sort. Quand l'app dort, iOS ne dit pas l'appui (WebKit 268797), ou le dit a la
 * reouverture SUIVANTE : le menu s'ouvrait alors sur la notification d'avant (25/12/2026, Luc : « une
 * page de retard »). Le service worker note chaque alerte affichee (`/__affichees`) ; celle qui manque
 * est celle qu'on a touchee.
 *
 *  - Un signal qui vise une alerte encore suivie est le bon.
 *  - Sinon il est en retard : l'alerte qui vient de partir passe devant.
 *  - Plusieurs parties d'un coup : on les a effacees, rien ne s'ouvre.
 */
type Affichee = { cle: string; tag: string; t: number };
export type Signal = { cle: string; /** L'adresse recharge la page : le menu est a rouvrir. */ par: "adresse" | "note" | "message" };

/** iOS retire l'alerte touchee avec du retard : on regarde encore jusque la. */
const DUREE_MS = 8000;
const PAS_MS = [0, 300, 700, 1300];
/** Affichee a l'instant : la liste d'iOS peut ne pas la connaitre encore. */
const JEUNE_MS = 1500;
/** Le meme appui, dit par un autre chemin. */
const ECHO_MS = 10_000;
/** L'adresse d'un appui deja servi : on laisse sa chance a celle qui manque. */
const DOUTE_MS = 900;

/** Au-dela, l'app a ete gelee entre-temps : personne ne touche une alerte si vite apres etre sorti. */
const DEPART_MS = 300;

const FAITES = "aniscroll:ici:ouvertes";
const faites = (): { cle: string; t: number }[] => {
  try {
    return JSON.parse(localStorage.getItem(FAITES) || "[]");
  } catch {
    return [];
  }
};
const faiteLe = (cle: string) => faites().find((x) => x.cle === cle)?.t ?? 0;

function ouvre(cle: string, pourquoi: string) {
  trace(`ouvre ${code(cle)} : ${pourquoi}`);
  try {
    localStorage.setItem(FAITES, JSON.stringify([...faites().filter((x) => x.cle !== cle), { cle, t: Date.now() }].slice(-30)));
  } catch {
    /* stockage refuse */
  }
  ouvreSur(cle);
}

/** Les alertes suivies, et celles qui ne sont plus affichees. `null` = iOS ne le dit pas. */
async function regarde(): Promise<{ l: Affichee[]; parties: Affichee[] } | null> {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (!reg?.getNotifications || !("caches" in window)) return null;
    const l: Affichee[] = (await (await (await caches.open("aniscroll-appui")).match("/__affichees"))?.json()) ?? [];
    if (!l.length) return { l, parties: [] };
    const la = new Set((await reg.getNotifications()).map((n) => n.tag));
    return { l, parties: l.filter((x) => !la.has(x.tag) && Date.now() - x.t > JEUNE_MS) };
  } catch {
    return null;
  }
}
/** Elles ne compteront plus pour l'appui suivant. */
async function oublie(cles: string[]) {
  if (!cles.length) return;
  try {
    const c = await caches.open("aniscroll-appui");
    const l: Affichee[] = (await (await c.match("/__affichees"))?.json()) ?? [];
    await c.put("/__affichees", new Response(JSON.stringify(l.filter((x) => !cles.includes(x.cle)))));
  } catch {
    /* rien de note */
  }
}

let quete = 0;
/** Le signal en cours d'examen : le meme appui, redit par la note, ne le remplace pas. */
let examine: string | null = null;
/** `devine` : l'app revient, une alerte manquante a ete touchee. Sans signal ni `devine`, on met a jour.
    `libre` : l'alerte est arrivee app ouverte ; toucher la page n'annule pas. */
export async function cherche(o: { signal?: Signal; devine?: boolean; libre?: boolean; duree?: number } = {}): Promise<void> {
  let signal = o.signal;
  let devine = !!o.devine;
  if (signal && signal.cle === examine) return;
  if (signal && signal.par !== "adresse" && Date.now() - faiteLe(signal.cle) < ECHO_MS) {
    trace(`${signal.par} ${code(signal.cle)} : deja ouverte`);
    signal = undefined;
    if (!devine) return;
  }
  const moi = ++quete;
  examine = signal?.cle ?? null;
  const mienne = () => moi === quete;
  const t0 = Date.now();
  const age = () => Date.now() - t0;
  const doigt = () => (devine = false);
  if (!o.libre) document.addEventListener("pointerdown", doigt, { capture: true, once: true });
  try {
    if (signal) {
      const r = await regarde();
      if (!mienne()) return;
      const { cle, par } = signal;
      const suivie = !!r?.l.some((x) => x.cle === cle);
      trace(`${par} ${code(cle)} : ${suivie ? "suivie" : faiteLe(cle) ? "deja servie" : "inconnue"}, ${r ? `${r.parties.length} partie(s) sur ${r.l.length}` : "liste illisible"}`);
      if (suivie || !r) {
        ouvre(cle, par);
        await oublie([cle, ...(r?.parties ?? []).map((x) => x.cle)]);
        devine = false;
        signal = undefined;
        examine = null;
      } else devine = true; // en retard, ou jamais notee : une autre manque peut-etre
    }
    for (let i = 0; mienne() && age() < (o.duree ?? DUREE_MS); i++) {
      const r = await regarde();
      if (!mienne()) return;
      if (r?.parties.length) {
        const [une, deux] = r.parties;
        trace(`${r.parties.length} partie(s) sur ${r.l.length} apres ${age()} ms : ${r.parties.map((x) => code(x.cle)).join(" ")}`);
        await oublie(r.parties.map((x) => x.cle));
        if (devine && !deux) {
          ouvre(une.cle, "elle manque");
          signal = undefined;
          examine = null;
        }
        devine = false;
      }
      /* Rien ne le contredit : le signal vaut. */
      if (signal && (!faiteLe(signal.cle) || (signal.par === "adresse" && age() > DOUTE_MS))) {
        ouvre(signal.cle, `${signal.par}, rien ne manque`);
        signal = undefined;
        examine = null;
      }
      await new Promise((ok) => setTimeout(ok, PAS_MS[i + 1] ? PAS_MS[i + 1] - PAS_MS[i] : 700));
    }
    if (o.devine && devine) trace("aucune alerte partie");
  } finally {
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
  if (r?.parties.length && document.hidden && Date.now() - t0 < DEPART_MS) await oublie(r.parties.map((x) => x.cle));
}
