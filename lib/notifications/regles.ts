import type { Notif, Oeuvre } from "./types";

/**
 * QUOI SIGNALER (docs/NOTIFICATIONS.md). Module pur : ni navigateur, ni base, ni heure cachee.
 * La cloche s'en sert ; l'envoi automatique s'en servira tel quel.
 * Verifie par tools/checks/check-notifs.ts.
 *
 * Une notification = un fait nouveau, sur un anime qui concerne la personne, avec quelque
 * chose a faire. Rien n'est signale avant d'etre SORTI, sauf « suite annoncee », eteinte
 * d'office.
 */
const JOUR = 86_400_000;
/** Une sortie est une nouvelle pendant 60 jours, une fin de saison pendant 14. */
export const SORTIE_JOURS = 60;
export const FIN_JOURS = 14;
/** Au-dela, on n'annonce plus chaque sortie : une seule carte pour la serie. */
export const RETARD_MAX = 3;
/** « A reprendre » : rien vu depuis un mois ; un autre tous les 3 jours. */
const REPRISE_JOURS = 30;
const TOUR_JOURS = 3;

export type Reglages = {
  newEpisode: boolean; nextSeason: boolean; planned: boolean; complete: boolean;
  announced: boolean; oldSequel: boolean; resume: boolean; recentDays: number;
  /** « Langue qui me previent », pour les nouveaux episodes ; absente = VOSTFR. */
  langue?: LangueAlerte;
};
export type LangueAlerte = "vostfr" | "vf" | "deux";
export type Entree = {
  statut: string | null;
  vus: number;
  /** Dernier episode VU (ms), pas la derniere synchro ; null = inconnu. */
  activite: number | null;
  oeuvre: Oeuvre;
};
/** « Ajouter un rappel » : CET episode, sans condition, puis il s'eteint. `sortLe` = son heure
    chez AniList ; null = pas de date. */
export type Suivi = { ep: number; sortLe: number | null; oeuvre: Oeuvre };
export type Fiche = {
  statut: string | null;
  episodes: number | null;
  /** Dernier episode diffuse ; null = inconnu. */
  sortis: number | null;
  debut: number | null;
  fin?: number | null;
};
export type Suite = { oeuvre: Oeuvre; fiche: Fiche };

export type Donnees = {
  entrees: Entree[];
  suivis: Suivi[];
  /** Par anime : ceux de la liste en cours de diffusion, ou finis depuis peu. */
  fiches: Map<number, Fiche>;
  /** Par anime TERMINE dans la liste : sa suite. */
  suites: Map<number, Suite | null>;
  /** Par anime : le dernier episode arrive en VF depuis qu'on le suit (`suisVf`). */
  vf?: Map<number, number>;
  /** Les animes dont la toute premiere VF vient d'arriver (`vfNees`). */
  vfNees?: Set<number>;
  reglages: Reglages;
  maintenant: number;
};

const sorti = (f: Fiche, now: number) => (f.statut === "RELEASING" || f.statut === "FINISHED") && !(f.debut != null && f.debut > now);
const recent = (ms: number | null | undefined, jours: number, now: number) => ms != null && now - ms <= jours * JOUR && ms <= now;
/** Un au hasard, mais le meme pendant 3 jours. */
const duTour = <T,>(l: T[], now: number): T[] => (l.length ? [l[Math.floor(now / (TOUR_JOURS * JOUR)) % l.length]] : []);

export const veutVf = (r: Reglages) => r.newEpisode && (r.langue === "vf" || r.langue === "deux");
/** Les animes dont on guette la VF : les memes que pour un nouvel episode. */
export const enCoursVf = (entrees: Entree[], r: Reglages, now: number) =>
  entrees.filter((e) => e.statut === "CURRENT" && (r.recentDays === 0 || recent(e.activite, r.recentDays, now))).map((e) => e.oeuvre.id);

/** « A voir » : on guette seulement leur PREMIERE VF, une carte par anime (27/12/2026, Luc). */
export const aVoirVf = (entrees: Entree[]) => entrees.filter((e) => e.statut === "PLANNING").map((e) => e.oeuvre.id);
const VF_MS = 3 * 3_600_000;
/** Ceux a relire maintenant, `max` au plus : « En cours » d'abord (3 h), puis « A voir » (24 h), les plus
    anciens en tete. */
export function vfDues(enCours: number[], aVoir: number[], s: SuiviVf, now: number, max: number): number[] {
  const lu = (id: number) => s[id]?.[2] ?? 0;
  const dus = (l: number[], ms: number) => l.filter((id) => now - lu(id) >= ms).sort((a, b) => lu(a) - lu(b));
  return [...new Set([...dus(enCours, VF_MS), ...dus(aVoir, 8 * VF_MS)])].slice(0, max);
}

/** Par anime : le dernier episode VF connu, quand il est arrive (0 = deja la au premier regard), quand on a regarde,
    et quand la toute premiere VF est arrivee si on l'a vue arriver. */
export type SuiviVf = Record<string, [ep: number, arrive: number, lu: number, nee?: number]>;
const VF_NEUVE = 14 * JOUR;
/** Range ce qu'on vient de lire (0 = aucune VF ; absent = pas de reponse, rien ne change). Le premier
    regard ne signale rien : ces episodes etaient la avant. */
export function suisVf(avant: SuiviVf, lus: Map<number, number>, now: number): SuiviVf {
  const out = { ...avant };
  for (const [id, ep] of Array.from(lus)) {
    const a = avant[id];
    out[id] = !a ? [ep, 0, now] : ep > a[0] ? [ep, now, now] : [a[0], a[1], now];
    const nee = a && !a[0] && ep ? now : a?.[3];
    if (nee) out[id][3] = nee;
  }
  return out;
}
export const vfNeuves = (s: SuiviVf, now: number) => new Map(Object.entries(s).filter(([, x]) => x[1] && now - x[1] < VF_NEUVE).map(([id, x]) => [Number(id), x[0]]));
export const vfNees = (s: SuiviVf, now: number) => new Set(Object.entries(s).filter(([, x]) => x[3] && now - x[3] < VF_NEUVE).map(([id]) => Number(id)));

export const cleEpisode = (id: number, ep: number | "retard") => `episode:${id}:${ep}`;

export function faits({ entrees, suivis, fiches, suites, vf, vfNees: nees, reglages: r, maintenant: now }: Donnees): Notif[] {
  const out: Notif[] = [];
  const pose = (genre: Notif["genre"], cle: string, x: Partial<Notif>) => out.push({ cle, genre, creeLe: now, luLe: null, ...x });
  const dansLaListe = new Map(entrees.map((e) => [e.oeuvre.id, e]));

  /* Les rappels, meme si « Nouvel episode » est eteint. Meme cle que l'alerte automatique et que
     la tache GitHub (tools/notifs/rappels.ts) : une seule notification. */
  const rappeles = new Set<number>();
  for (const s of suivis) {
    if (s.sortLe == null || s.sortLe > now) continue;
    rappeles.add(s.oeuvre.id);
    pose("episode", cleEpisode(s.oeuvre.id, s.ep), { oeuvre: s.oeuvre, ep: s.ep, n: 1, rappel: true });
  }

  /* Nouvel episode */
  if (r.newEpisode && r.langue !== "vf")
    for (const e of entrees) {
      if (e.statut !== "CURRENT" || rappeles.has(e.oeuvre.id) || !(r.recentDays === 0 || recent(e.activite, r.recentDays, now))) continue;
      const f = fiches.get(e.oeuvre.id);
      if (f?.statut !== "RELEASING" || f.sortis == null) continue;
      const n = f.sortis - e.vus;
      if (n > 0) pose("episode", cleEpisode(e.oeuvre.id, n > RETARD_MAX ? "retard" : f.sortis), { oeuvre: e.oeuvre, ep: f.sortis, n });
    }

  /* Le meme, en VF : il arrive chez un lecteur, sans heure annoncee. */
  if (veutVf(r))
    for (const id of enCoursVf(entrees, r, now)) {
      const e = dansLaListe.get(id)!;
      const ep = vf?.get(id);
      const n = (ep ?? 0) - e.vus;
      if (ep && n > 0) pose("episode-vf", `vf:${id}:${n > RETARD_MAX ? "retard" : ep}`, { oeuvre: e.oeuvre, ep, n, langue: "vf" });
    }

  /* « A voir » : sa VF vient d'arriver. Sans limite de jours : on ne l'a pas commence. */
  if (veutVf(r) && nees)
    for (const e of entrees)
      if (e.statut === "PLANNING" && nees.has(e.oeuvre.id)) pose("vf-arrive", `vf-arrive:${e.oeuvre.id}`, { oeuvre: e.oeuvre, ep: e.vus + 1, langue: "vf" });

  for (const e of entrees) {
    const f = fiches.get(e.oeuvre.id);
    if (!f) continue;
    /* Un anime de « A voir » commence */
    if (r.planned && e.statut === "PLANNING" && e.vus === 0 && f.statut === "RELEASING" && (f.sortis ?? 0) >= 1 && recent(f.debut, SORTIE_JOURS, now))
      pose("avoir-debut", `avoir:${e.oeuvre.id}`, { oeuvre: e.oeuvre, ep: 1 });
    /* Saison finie, il en reste */
    if (r.complete && (e.statut === "PLANNING" || e.statut === "CURRENT") && f.statut === "FINISHED" && recent(f.fin, FIN_JOURS, now) && (f.episodes ?? 0) > 1 && e.vus < f.episodes!)
      pose("saison-complete", `complete:${e.oeuvre.id}`, { oeuvre: e.oeuvre, n: f.episodes!, ep: e.vus + 1 });
  }

  /* Les suites des animes termines */
  const vieilles: { avant: Oeuvre; s: Suite }[] = [];
  const vues = new Set<number>();
  for (const e of entrees) {
    if (e.statut !== "COMPLETED") continue;
    const s = suites.get(e.oeuvre.id);
    if (!s || dansLaListe.has(s.oeuvre.id) || vues.has(s.oeuvre.id)) continue;
    vues.add(s.oeuvre.id);
    const avant: Oeuvre = { id: e.oeuvre.id, titre: e.oeuvre.titre };
    if (!sorti(s.fiche, now)) {
      if (r.announced) pose("suite-annoncee", `annonce:${s.oeuvre.id}`, { oeuvre: s.oeuvre, avant });
    } else if (recent(s.fiche.debut, SORTIE_JOURS, now)) {
      if (r.nextSeason) pose("suite-debut", `suite:${s.oeuvre.id}`, { oeuvre: s.oeuvre, avant, ep: 1 });
    } else vieilles.push({ avant, s });
  }
  if (r.oldSequel) for (const { avant, s } of duTour(vieilles, now)) pose("suite-existe", `existe:${s.oeuvre.id}`, { oeuvre: s.oeuvre, avant, ep: 1 });

  /* A reprendre */
  if (r.resume) {
    const prises = new Set(out.map((n) => n.oeuvre?.id));
    const l = entrees
      .filter((e) => (e.statut === "PAUSED" || e.statut === "CURRENT") && e.activite != null && now - e.activite > REPRISE_JOURS * JOUR && !prises.has(e.oeuvre.id))
      .sort((a, b) => b.activite! - a.activite!)
      .slice(0, 20);
    for (const e of duTour(l, now)) pose("reprendre", `reprendre:${e.oeuvre.id}`, { oeuvre: e.oeuvre, ep: e.vus });
  }
  return out;
}

/** Le rappel a deja dit cet episode : la carte « en retard » du meme anime le redirait. */
export const sansRedite = (notes: Notif[], connues: Set<string>) =>
  notes.filter((n) => !(n.genre === "episode" && n.cle.endsWith(":retard") && n.ep && connues.has(cleEpisode(n.oeuvre!.id, n.ep)) && !connues.has(n.cle)));

/** UN ANIME, UNE CARTE (Luc) : la plus recente. Rend les cles des autres, pour l'historique. */
export function doublons(actives: Notif[]): Set<string> {
  const dernier = new Map<string, Notif>();
  const out = new Set<string>();
  for (const n of actives) {
    if (!n.oeuvre?.id || n.ami) continue;
    // Une carte d'essai n'en chasse pas une vraie.
    const id = `${n.test ? "t" : ""}${n.oeuvre.id}`;
    const d = dernier.get(id);
    if (!d || n.creeLe > d.creeLe) {
      if (d) out.add(d.cle);
      dernier.set(id, n);
    } else out.add(n.cle);
  }
  return out;
}

/**
 * Les cartes encore dans la cloche qui ne disent plus rien : l'episode a ete vu, une carte plus
 * recente du meme anime la remplace. Elles passent d'elles-memes dans l'historique.
 */
export function perimees(actives: Notif[], neufs: Notif[], entrees: Entree[]): string[] {
  const vus = new Map(entrees.map((e) => [e.oeuvre.id, e]));
  const SUITE_DE: Partial<Record<Notif["genre"], Notif["genre"][]>> = {
    episode: ["episode", "saison-complete"],
    "episode-vf": ["episode-vf"],
    "avoir-debut": ["episode", "saison-complete"],
    "suite-annoncee": ["suite-debut", "episode"],
  };
  const UN_SEUL = ["suite-existe", "reprendre"];
  return actives
    .filter((n) => {
      if (n.test || !n.oeuvre) return false;
      const e = vus.get(n.oeuvre.id);
      if ((n.genre === "episode" || n.genre === "episode-vf") && e && n.ep != null && e.vus >= n.ep) return true;
      if (n.genre === "saison-complete" && e && (e.statut === "COMPLETED" || e.vus >= (n.n ?? Infinity))) return true;
      if (["avoir-debut", "vf-arrive", "suite-debut", "suite-existe"].includes(n.genre) && e && e.vus > 0) return true;
      if (n.genre === "reprendre" && e && e.vus > (n.ep ?? 0)) return true;
      return neufs.some((x) => x.cle !== n.cle && (UN_SEUL.includes(n.genre) ? x.genre === n.genre : x.oeuvre?.id === n.oeuvre!.id && SUITE_DE[n.genre]?.includes(x.genre)));
    })
    .map((n) => n.cle);
}
