/**
 * LES NOTIFICATIONS (docs/NOTIFICATIONS.md) : ce qu'une notification EST. Partage par le
 * serveur, le passage automatique (tools/notifs) et l'affichage. Aucun acces au navigateur
 * ni a la base ici.
 */

/** La famille donne la couleur de la carte et le filtre de la cloche. */
export type Famille = "episode" | "suite" | "avoir" | "ami" | "resume" | "accueil";

export const GENRES = {
  episode: "episode",
  "episode-vf": "episode",
  finale: "episode",
  report: "episode",
  "suite-annoncee": "suite",
  "suite-date": "suite",
  "suite-debut": "suite",
  "suite-existe": "suite",
  derive: "suite",
  "avoir-debut": "avoir",
  "saison-complete": "avoir",
  "bande-annonce": "avoir",
  "vf-arrive": "avoir",
  "ami-demande": "ami",
  "ami-accepte": "ami",
  "ami-invite": "ami",
  "resume-soir": "resume",
  "resume-semaine": "resume",
  reprendre: "resume",
  bienvenue: "accueil",
} as const satisfies Record<string, Famille>;

export type Genre = keyof typeof GENRES;
export const familleDe = (g: Genre): Famille => GENRES[g];

/** Les filtres de la cloche, dans l'ordre. L'accueil n'est que dans « Tout ». */
export const FILTRES = ["episode", "suite", "avoir", "ami", "resume"] as const satisfies readonly Famille[];
export type Filtre = "tout" | (typeof FILTRES)[number];

export type Titres = { english?: string | null; romaji?: string | null; native?: string | null };

/** Une oeuvre, avec ce qu'il faut pour la dessiner. */
export type Oeuvre = { id: number; titre: Titres; affiche?: string | null; banniere?: string | null };

/** Quelqu'un. `fond` : l'image de son profil, sinon sa couleur. */
/** L'app ouverte depuis a le service worker qui comprend le format d'Apple (envoi.ts) ; celui d'avant
    afficherait une alerte sans texte. L'app se redeclare a sa premiere ouverture (push.ts). */
export const APPLE_DEPUIS = Date.UTC(2026, 11, 25, 16, 42);

export type Ami = { nom: string; tag: string; avatar?: string | null; cadre?: string | null; fond?: string | null; teinte?: string | null };

export type Notif = {
  /** Unique par personne : le meme fait ne peut pas etre signale deux fois. */
  cle: string;
  genre: Genre;
  creeLe: number;
  luLe?: number | null;
  oeuvre?: Oeuvre;
  /** L'episode, ou le dernier d'un groupe. */
  ep?: number;
  /** Combien d'episodes ou de sorties la carte regroupe. */
  n?: number;
  langue?: "vostfr" | "vf";
  /** La saison terminee dont celle-ci est la suite. */
  avant?: Oeuvre;
  /** Les autres oeuvres d'un groupe ou d'un resume. */
  autres?: Oeuvre[];
  /** Une date (epoch ms) : sortie, report. */
  date?: number | null;
  ami?: Ami;
  /** Adresse relative, quand elle ne se deduit pas du reste (salon, demande d'ami). */
  lien?: string;
  /** Demandee par « Ajouter un rappel » : montree meme si ce genre est eteint. */
  rappel?: boolean;
  /** Fausse notification, pour essayer (tools/notifs, « Envoyer un essai »). */
  test?: boolean;
};

export type Langue = "fr" | "en";

/** Ce qui part a l'appareil. Court : un push est plafonne a ~4 Ko. */
export type Charge = {
  titre: string;
  corps: string;
  /** L'appui : la page dont l'alerte parle (`adresseDe`). */
  lien: string;
  /** La notification, ou le groupe. */
  cle: string;
  /** Un nouvel envoi de meme etiquette remplace l'ancien au lieu de s'empiler. */
  tag: string;
  icone?: string;
  image?: string;
  /** Nombre de non lus, pour la pastille de l'icone. */
  pastille?: number;
  actions?: { action: string; title: string }[];
  /** La carte a montrer si le site est ouvert sous les yeux. */
  notif?: Notif;
  /** Montrer l'alerte du systeme meme site ouvert (le bouton d'essai). */
  force?: boolean;
  /** « Joue sur la tele » : de quoi commander depuis les boutons de l'alerte (lib/tele/alerte.ts). */
  tele?: { relais: string; jeton: string };
};
