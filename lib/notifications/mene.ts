import Router from "next/router";
import { getAnimeLang, setAnimeLang } from "@/lib/prefs/animeLangPref";
import { lisAdresse, sansAdresse } from "./adresseAppui";
import { marqueLues, quandPret, relis, toutes } from "./boite";
import { ouvreSur } from "./cloche";
import { enVf, lienDe } from "./textes";

/**
 * L'APPUI SUR UNE ALERTE MENE A SA PAGE (25/12/2026, Luc : « là où la notification nous aurait envoyé »),
 * et non plus au menu : l'episode, la fiche, le profil. Sans recharger. Seul un groupe ouvre le menu.
 */
const sansLangue = (u: string) => u.replace(/^\/(en|fr)(?=\/|$)/, "");
/** La page reecrit son adresse (langue, titre, lecteur) : on compare ce qu'elle montre. */
function quoi(chemin: string, search: string): string {
  const p = sansLangue(chemin);
  const lecture = p.match(/^\/anime\/watch\/(\d+)/);
  if (lecture) return `lecture:${lecture[1]}:${new URLSearchParams(search).get("num")}`;
  const fiche = p.match(/^\/anime\/(\d+)/);
  return fiche ? `fiche:${fiche[1]}` : decodeURIComponent(p) || "/";
}

/* ── Une demande d'ami : le profil montre ou repondre (FriendButton) ── */
export const DEMANDE_EVENT = "aniscroll:demande-ami";
let demande = 0;
export const prendsDemande = () => {
  const d = Date.now() - demande < 30_000;
  demande = 0;
  return d;
};

let dernier = { cle: "", pousse: 0, t: 0 };
/** `lien` : ce que dit l'alerte ; sinon la carte le dit. Plusieurs chemins peuvent annoncer le meme appui. */
export async function mene(cle: string, lien?: string): Promise<void> {
  // Renvoyee depuis : meme cle, autre alerte.
  const pousse = toutes().find((l) => l.n.cle === cle)?.pousse ?? 0;
  if (dernier.cle === cle && pousse <= dernier.pousse && Date.now() - dernier.t < 6000) return;
  const appui = (dernier = { cle, pousse, t: Date.now() });
  if (cle.startsWith("tele:")) return (await import("@/lib/tele/compte")).ouvreTele();
  const carte = () => toutes().find((l) => l.n.cle === cle)?.n;
  let n = carte();
  if (!n && !lien) {
    await relis();
    n = carte();
    if (appui !== dernier) return; // un autre appui est passe devant
  }
  const lues = () => marqueLues([cle]);
  lues();
  void quandPret().then(lues); // la carte peut arriver apres nous
  const ou = lien ?? (n && lienDe(n));
  if (!ou) return ouvreSur(cle); // carte introuvable : le menu
  const u = new URL(ou, location.origin);
  if (u.origin !== location.origin) return;
  const vf = lisAdresse(u)?.vf ?? (!!n && enVf(n));
  if (n?.genre === "ami-demande" || cle.startsWith("ami:demande")) {
    demande = Date.now();
    window.dispatchEvent(new Event(DEMANDE_EVENT));
  }
  const id = u.pathname.match(/\/anime\/watch\/(\d+)/)?.[1];
  const change = vf && !!id && getAnimeLang(id) !== "vf";
  if (change) setAnimeLang(id, "vf");
  const va = u.pathname + u.search + sansAdresse(u.hash);
  if (quoi(u.pathname, u.search) !== quoi(location.pathname, location.search)) await Router.push(va);
  // Deja sur cet episode, dans l'autre langue : le lecteur ne se choisit qu'a l'ouverture.
  else if (change) location.assign(va);
}
