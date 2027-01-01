/**
 * LA MEMOIRE DE L'ACCUEIL, DANS L'ONGLET (19/12/2026, Luc : « quand on y revient
 * elle se recharge »).
 *
 * Next ne garde jamais les donnees d'une page a getServerSideProps, et la page
 * est recreee a chaque retour : props, liste AniList et « Ajouts recents »
 * redemandes, heros a la 1re diapo, rangees au debut, et une hauteur fausse au
 * premier rendu (Retour tombait 750 a 990 px trop bas).
 *
 * Ecrite SEULEMENT dans des effets du navigateur : sur le serveur ce module est
 * partage entre visiteurs et doit rester vide. Vide aussi a l'hydratation, donc
 * le premier rendu est celui du serveur.
 */
import { USER_LIST_EVENT } from "@/lib/anilist/userListCache";

/** Au-dela, l'accueil redemande ses donnees au serveur. */
const PROPS_MS = 30 * 60_000;
/** En dessous, une liste ou « Ajouts recents » se relit sans requete. */
export const FRAIS_MS = 5 * 60_000;
/** Cartes gardees par rangee : content.tsx en montre 15, et une case « Voir plus ». */
const CARTES = 16;
/** La rangee « En cours » les montre tous. */
const EN_COURS = 50;
const CLE = "aniscroll.home";

/** `ids` : tout ce qui est dans la liste, pour ne pas le proposer ; `prevus` : ce qui y est « A voir ». */
export type Listes = { nom: string; anime: any[]; recs: any[]; ids?: number[]; prevus?: number[]; at: number };

let props: any = null;
let propsAt = 0;
let listes: Listes | null = null;

/** Diapo du heros, defilement et nombre de cartes visibles de chaque rangee. */
export const vue = {
  diapo: 0,
  rangees: {} as Record<string, number>,
  visibles: {} as Record<string, number>,
  /** L'onglet choisi de chaque bloc (components/home/Bloc.tsx). */
  onglets: {} as Record<string, string>,
};

export function gardeProps(p: any): void {
  if (p === props) return;
  props = p;
  propsAt = Date.now();
}
/** Les props de l'accueil deja vu dans cet onglet, sinon null. */
export function propsAccueil(): any | null {
  return props && Date.now() - propsAt < PROPS_MS ? props : null;
}
/** Faux au serveur et a l'hydratation, vrai quand on revient sur l'accueil. */
export const dejaVenu = (): boolean => props != null;

/** « En cours » mais plus touche depuis : a proposer de reprendre (Luc, 30/12/2026). */
export const LACHE_JOURS = 30;

/** Ce que l'accueil montre de la liste, et rien d'autre : une liste de 2 000
 *  titres ne reste pas en memoire ni dans le stockage du navigateur. */
export function allege(lists: any[]): any[] {
  const enCours = new Set<number>();
  /* « Parce que tu as aime » : ses mieux notes, 8 sur 10 au moins. */
  const aimes = new Set(
    (lists || [])
      .flatMap((l) => (l.status === "COMPLETED" ? l.entries || [] : []))
      .filter((e: any) => e?.media && e.score >= 8)
      .sort((a: any, b: any) => b.score - a.score)
      .slice(0, CARTES),
  );
  const vieux = Date.now() / 1000 - LACHE_JOURS * 86_400;
  return (lists || []).map((l) => {
    let laches = 0;
    const garde = (e: any, i: number): boolean => {
      if (!e?.media) return false;
      const sort = e.media.status === "RELEASING" && (enCours.has(e.media.id) || enCours.size < CARTES);
      if (sort) enCours.add(e.media.id);
      // « A voir » : les plus anciens, ceux qu'on a oublies (« Pour toi »).
      if (sort || aimes.has(e)) return true;
      if (l.status === "PLANNING") return i >= l.entries.length - CARTES;
      // « A reprendre » : en pause, ou sans episode vu depuis un mois. « La suite » : les derniers finis.
      if (l.status === "CURRENT" || l.status === "REPEATING") return i < EN_COURS || (e.updatedAt < vieux && laches++ < CARTES);
      return (l.status === "PAUSED" || l.status === "COMPLETED") && i < CARTES;
    };
    return { status: l.status, name: l.name, entries: (l.entries || []).filter(garde) };
  });
}

/** `timeUntilAiring` date de la requete : une copie plus vieille doit l'avancer. */
function vieillit(l: Listes): Listes {
  const s = Math.round((Date.now() - l.at) / 1000);
  if (s < 60) return l;
  return {
    ...l,
    anime: l.anime.map((li) => ({
      ...li,
      entries: li.entries.map((e: any) => {
        const n = e.media.nextAiringEpisode;
        if (!n) return e;
        const reste = n.timeUntilAiring - s;
        return { ...e, media: { ...e.media, nextAiringEpisode: reste > 0 ? { ...n, timeUntilAiring: reste } : null } };
      }),
    })),
  };
}

/** `depuis` : `modifs()` au DEPART de la requete. Une modification faite pendant
 *  qu'elle etait en vol laisse la copie a relire ; un echec aussi. */
export function gardeListes(nom: string, anime: any[], recs: any[], depuis: number, ids?: number[], prevus?: number[]): void {
  lues = depuis;
  listes = { nom, anime, recs, ids, prevus, at: Date.now() };
  try {
    localStorage.setItem(CLE, JSON.stringify(listes));
  } catch {
    /* stockage plein ou refuse : la memoire de l'onglet suffit */
  }
}

/** Les listes connues de ce compte. `frais` : aucune requete a refaire. */
export function listesConnues(nom: string): (Listes & { frais: boolean }) | null {
  if (typeof window === "undefined" || !nom) return null;
  if (listes?.nom === nom) return { ...vieillit(listes), frais: Date.now() - listes.at < FRAIS_MS && lues === modif };
  try {
    const l = JSON.parse(localStorage.getItem(CLE) || "null");
    // Une copie d'une visite precedente s'affiche, mais se redemande toujours.
    if (l?.nom === nom && Array.isArray(l.anime) && Array.isArray(l.recs) && l.at > 0)
      return { ...vieillit(l), frais: false };
  } catch {
    /* copie illisible : comme une premiere visite */
  }
  return null;
}

/** Deconnexion : rien du compte ne reste sur l'appareil. */
export function oublieListes(): void {
  listes = null;
  try {
    localStorage.removeItem(CLE);
  } catch {}
}

/* Une modification de la liste rend la copie perimee : montree au retour, puis
   redemandee. Une simple relecture de la liste (fiche ouverte) n'y touche pas. */
let modif = 0;
let lues = 0;
export const modifs = () => modif;
if (typeof window !== "undefined") {
  window.addEventListener("aniscroll:localList:change", () => modif++);
  window.addEventListener(USER_LIST_EVENT, (e) => {
    if ((e as CustomEvent).detail?.modif) modif++;
  });
}
