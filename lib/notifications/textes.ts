import { watchPath } from "./liens";
import { familleDe, type Charge, type Langue, type Notif, type Oeuvre } from "./types";

/**
 * Les mots des notifications, en un seul endroit : la carte du site, l'ecran verrouille et
 * l'image dessinee disent la meme chose. Hors d'i18next parce que le serveur et la tache
 * GitHub les ecrivent aussi.
 */
export type PrefTitre = "english" | "romaji" | "native";

export const titreDe = (o: Oeuvre | undefined, pref: PrefTitre = "romaji"): string =>
  (o && (o.titre[pref] || o.titre.romaji || o.titre.english || o.titre.native)) || "";

const jour = (ms: number, l: Langue) =>
  new Intl.DateTimeFormat(l === "fr" ? "fr-FR" : "en-GB", { day: "numeric", month: "long", timeZone: "UTC" }).format(ms);

/** Un groupe commence au premier episode pas encore vu, pas au dernier. */
const premier = (n: Notif) => Math.max(1, (n.ep ?? 1) - (n.n ?? 1) + 1);

/** Ce qu'une carte sait faire sans quitter la cloche. Le reste ouvre sa page. */
export type Geste = "liste" | "accepte" | "refuse";
export function gestes(n: Notif, l: Langue): { principal?: Geste; second?: { geste: Geste; mot: string; /** Sur une carte etroite. */ court?: string } } {
  const fr = l === "fr";
  if (n.genre === "ami-demande") return { principal: "accepte", second: { geste: "refuse", mot: fr ? "Refuser" : "Decline" } };
  if (n.genre === "suite-annoncee") return { principal: "liste" };
  if (n.genre === "suite-debut" || n.genre === "suite-existe") return { second: { geste: "liste", mot: fr ? "À voir plus tard" : "Watch later", court: fr ? "À voir" : "Later" } };
  return {};
}
/** Ce que la carte repond une fois le bouton touche. */
export function reponse(g: Geste, n: Notif, l: Langue): string {
  const fr = l === "fr";
  if (g === "liste") return fr ? "Ajouté à ta liste" : "Added to your list";
  if (g === "refuse") return fr ? "Demande refusée" : "Request declined";
  return fr ? `${n.ami?.nom ?? ""} et toi êtes amis` : `${n.ami?.nom ?? ""} and you are now friends`;
}

type Mots = { etiquette: string; phrase: string; action: string };

export function mots(n: Notif, l: Langue, pref?: PrefTitre): Mots {
  const fr = l === "fr";
  const m = (etiquette: string, phrase: string, action = fr ? "Voir" : "View"): Mots => ({ etiquette, phrase, action });
  const lang = n.langue === "vf" ? (fr ? "VF" : "dub") : n.langue === "vostfr" ? (fr ? "VOSTFR" : "sub") : "";
  const en = lang ? (fr ? ` en ${lang}` : ` (${lang})`) : "";
  const regarder = fr ? "Regarder" : "Watch";
  const commencer = fr ? "Commencer" : "Start watching";
  const voir = (ep?: number) => (ep ? (fr ? `Regarder l’épisode ${ep}` : `Watch episode ${ep}`) : regarder);
  const ajouter = fr ? "Ajouter à ma liste" : "Add to my list";
  const ami = n.ami?.nom ?? "";
  switch (n.genre) {
    case "episode":
      /* Sans langue, on sait seulement qu'il est diffuse, pas qu'une copie existe : ne pas
         promettre « disponible ». Du retard : c'est le bouton qui le dit, pas la phrase. */
      return m(
        fr ? "Nouvel épisode" : "New episode",
        lang ? (fr ? `L’épisode ${n.ep} est disponible${en}` : `Episode ${n.ep} is available${en}`) : fr ? `L’épisode ${n.ep} est sorti` : `Episode ${n.ep} is out`,
        (n.n ?? 1) > 1 ? (fr ? `Reprendre à l’épisode ${premier(n)}` : `Resume at episode ${premier(n)}`) : voir(n.ep),
      );
    case "episode-vf":
      return m(fr ? "Nouvel épisode VF" : "New dubbed episode", fr ? `L’épisode ${n.ep} est disponible en VF` : `Episode ${n.ep} is available dubbed`, (n.n ?? 1) > 1 ? (fr ? `Reprendre à l’épisode ${premier(n)}` : `Resume at episode ${premier(n)}`) : voir(n.ep));
    case "finale":
      return m(fr ? "Dernier épisode" : "Season finale", fr ? `L’épisode ${n.ep}, le dernier de la saison, est disponible` : `Episode ${n.ep}, the season finale, is available`, voir(n.ep));
    case "report":
      return m(
        fr ? "Épisode repoussé" : "Episode delayed",
        n.date
          ? fr ? `L’épisode ${n.ep} sortira le ${jour(n.date, l)}` : `Episode ${n.ep} now airs on ${jour(n.date, l)}`
          : fr ? `L’épisode ${n.ep} n’a plus de date` : `Episode ${n.ep} no longer has a date`,
      );
    case "suite-annoncee":
      return m(fr ? "Suite annoncée" : "Sequel announced", n.avant ? (fr ? `La suite de ${titreDe(n.avant, pref)} est annoncée` : `The sequel to ${titreDe(n.avant, pref)} is announced`) : fr ? "Une suite est annoncée" : "A sequel is announced", ajouter);
    case "suite-date":
      return m(fr ? "Date de sortie" : "Release date", n.date ? (fr ? `Sortie prévue le ${jour(n.date, l)}` : `Coming on ${jour(n.date, l)}`) : fr ? "La date de sortie a changé" : "The release date changed");
    case "suite-debut":
      return m(fr ? "La suite commence" : "The sequel is here", !lang ? (fr ? "La diffusion a commencé" : "It has started airing") : fr ? `Le premier épisode est disponible${en}` : `The first episode is available${en}`, commencer);
    case "suite-existe":
      return m(fr ? "Suite à voir" : "Sequel to watch", n.avant ? (fr ? `La suite de ${titreDe(n.avant, pref)}, pas encore dans ta liste` : `The sequel to ${titreDe(n.avant, pref)}, not in your list yet`) : fr ? "Il existe une suite" : "There is a sequel", commencer);
    case "derive":
      return m(fr ? "Dans le même univers" : "Same universe", n.avant ? (fr ? `Une nouvelle histoire liée à ${titreDe(n.avant, pref)}` : `A new story related to ${titreDe(n.avant, pref)}`) : fr ? "Une nouvelle histoire est annoncée" : "A new story is announced");
    case "avoir-debut":
      return m(fr ? "De ta liste À voir" : "From your plan to watch", !lang ? (fr ? "Le premier épisode est sorti" : "The first episode is out") : fr ? `Le premier épisode est disponible${en}` : `The first episode is available${en}`, commencer);
    case "saison-complete": {
      const reste = (n.n ?? 0) - (n.ep ?? 1) + 1;
      return m(
        fr ? "Saison complète" : "Season complete",
        (n.ep ?? 1) > 1
          ? fr ? `C’est fini : il te reste ${reste} épisode${reste > 1 ? "s" : ""}` : `It has ended: ${reste} episode${reste > 1 ? "s" : ""} left`
          : fr ? `Les ${n.n} épisodes sont sortis, prêts à être enchaînés` : `All ${n.n} episodes are out, ready to binge`,
        (n.ep ?? 1) > 1 ? (fr ? `Continuer à l’épisode ${n.ep}` : `Continue at episode ${n.ep}`) : commencer,
      );
    }
    case "bande-annonce":
      return m(fr ? "Bande-annonce" : "Trailer", fr ? "Une nouvelle bande-annonce est sortie" : "A new trailer is out");
    case "vf-arrive":
      return m(fr ? "Arrive en VF" : "Now dubbed", fr ? "Cet anime est maintenant disponible en VF" : "This anime is now available dubbed", regarder);
    case "ami-demande":
      return m(fr ? "Demande d’ami" : "Friend request", fr ? `${ami} veut t’ajouter en ami` : `${ami} wants to be your friend`, fr ? "Accepter" : "Accept");
    case "ami-accepte":
      return m(fr ? "Nouvel ami" : "New friend", fr ? `${ami} a accepté ta demande` : `${ami} accepted your request`, fr ? "Voir son profil" : "View profile");
    case "ami-invite":
      return m(fr ? "Regarder ensemble" : "Watch together", n.oeuvre ? (fr ? `${ami} t’invite à regarder ${titreDe(n.oeuvre, pref)}` : `${ami} invites you to watch ${titreDe(n.oeuvre, pref)}`) : fr ? `${ami} t’invite dans son salon` : `${ami} invites you to their party`, fr ? "Rejoindre" : "Join");
    case "resume-soir":
      return m(fr ? "Résumé du soir" : "Evening recap", fr ? `${n.n} nouveautés dans tes animés` : `${n.n} updates for your anime`);
    case "resume-semaine":
      return m(fr ? "Ta semaine" : "Your week", fr ? `${n.n} sorties à venir cette semaine` : `${n.n} releases coming this week`);
    case "bienvenue":
      return m(fr ? "Bienvenue" : "Welcome", fr ? "Active les notifications pour savoir dès qu’un épisode sort" : "Turn on notifications to know when an episode is out", fr ? "Activer" : "Turn on");
    case "reprendre":
      if (!n.ep) return m(fr ? "À reprendre" : "Pick it back up", fr ? "En pause depuis un moment" : "Paused for a while", regarder);
      return m(fr ? "À reprendre" : "Pick it back up", fr ? `Arrêté à l’épisode ${n.ep}` : `You stopped at episode ${n.ep}`, fr ? `Reprendre à l’épisode ${n.ep + 1}` : `Resume at episode ${n.ep + 1}`);
  }
}

/** Le titre en grand : l'oeuvre, la personne, ou les oeuvres d'un resume. */
export function gros(n: Notif, l: Langue, pref?: PrefTitre): string {
  if (familleDe(n.genre) === "ami") return n.ami?.nom ?? "AniScroll";
  if (familleDe(n.genre) === "resume" && n.genre !== "reprendre") return n.autres?.map((o) => titreDe(o, pref)).join(", ") || mots(n, l, pref).etiquette;
  return titreDe(n.oeuvre, pref) || mots(n, l, pref).etiquette;
}

export function lienDe(n: Notif): string {
  if (n.lien?.startsWith("/") && !n.lien.startsWith("//")) return n.lien;
  if (n.genre === "bienvenue") return "/en/settings#notifications";
  if (!n.oeuvre) return "/en";
  const lire: Notif["genre"][] = ["episode", "episode-vf", "finale", "suite-debut", "suite-existe", "avoir-debut", "vf-arrive", "saison-complete", "reprendre"];
  if (!lire.includes(n.genre)) return `/en/anime/${n.oeuvre.id}`;
  const ep = n.genre === "episode" || n.genre === "episode-vf" ? premier(n) : n.genre === "reprendre" ? (n.ep ?? 0) + 1 : n.ep ?? 1;
  return watchPath(n.oeuvre.id, ep);
}

/** Le reste de la carte, hors du bouton : l'anime ou la personne. */
export const pageDe = (n: Notif): string => (n.oeuvre && !n.ami && n.genre !== "bienvenue" ? `/en/anime/${n.oeuvre.id}` : lienDe(n));

/** Elle annonce la VF : la lecture s'ouvre en VF (mene.ts). */
export const enVf = (n: Notif) => n.langue === "vf" || n.genre === "episode-vf" || n.genre === "vf-arrive";

/** Ou mene l'appui sur l'alerte : la page dont elle parle. Sa cle voyage apres le `#` : le serveur et le
    cache n'en voient rien ; APPUI_SCRIPT (adresseAppui.ts) la lit et nettoie l'adresse. */
export function adresseDe(n: Notif): string {
  const l = lienDe(n);
  return `${l}${l.includes("#") ? "&" : "#"}n=${encodeURIComponent(n.cle)}${enVf(n) ? "&l=vf" : ""}`;
}
/** Plusieurs nouveautes en une alerte : pas une page unique, donc la cloche. */
export const menuDe = (cle: string) => `/en?notif=${encodeURIComponent(cle)}&groupe=1`;
/** `t` = `boite.pousse_le` : la page reconnait le groupe a cette date. */
export const cleGroupe = (t: number) => `groupe:${t}`;

/** Beaucoup de nouvelles a la fois : une seule alerte. */
export function chargeGroupe(l: Notif[], langue: Langue, t: number, o: { pref?: PrefTitre; pastille?: number } = {}): Charge {
  const noms = [...new Set(l.map((n) => gros(n, langue, o.pref)))];
  const trois = noms.slice(0, 3).join(", ");
  const reste = noms.length - 3;
  return {
    titre: langue === "fr" ? `${l.length} nouveautés` : `${l.length} updates`,
    corps: reste > 0 ? `${trois} ${langue === "fr" ? `et ${reste} de plus` : `and ${reste} more`}` : trois,
    lien: menuDe(l[0].cle),
    cle: cleGroupe(t),
    tag: "groupe",
    icone: l[0].oeuvre?.affiche ?? undefined,
    pastille: o.pastille,
  };
}

/** Ce que l'appareil affiche. `discret` : rien de personnel sur l'ecran verrouille. */
export function chargeDe(
  n: Notif,
  l: Langue,
  o: { pref?: PrefTitre; discret?: boolean; image?: string | null; pastille?: number } = {},
): Charge {
  const m = mots(n, l, o.pref);
  if (o.discret)
    return { titre: "AniScroll", corps: l === "fr" ? "Tu as une nouveauté" : "You have something new", lien: adresseDe(n), cle: n.cle, tag: "discret", pastille: o.pastille };
  return {
    titre: gros(n, l, o.pref),
    corps: m.phrase,
    lien: adresseDe(n),
    cle: n.cle,
    tag: `${familleDe(n.genre)}:${n.oeuvre?.id ?? n.ami?.tag ?? n.genre}`,
    icone: n.oeuvre?.affiche ?? n.ami?.avatar ?? undefined,
    image: o.image ?? undefined,
    pastille: o.pastille,
    actions: [{ action: "ouvrir", title: m.action }],
    notif: n,
  };
}
