/**
 * Telecharger un episode en MP4 (31/12/2026) : un seul a la fois, pour tout le site. Il survit
 * au changement d'episode et de page ; seul un onglet ferme l'arrete.
 *
 * Tout se passe dans le navigateur : les morceaux viennent de l'hote (ou de notre Worker pour
 * megaplay), jamais de Vercel. AniZone interdit a tout autre site de lire ses fichiers : on
 * prend alors le meme episode, dans la meme langue, chez un autre lecteur.
 */
import { useSyncExternalStore } from "react";
import SERVERS, { getServer } from "@/lib/servers";
import { serverToHost } from "@/lib/hostRegistry";
import { notify } from "@/lib/notifications/noticeStore";
import { PROXY_BASE } from "@/lib/watch/streamUrl";
import type { Commande } from "./assemble";
import type { DeAtelier, Depot, VersAtelier } from "./atelier.worker";

type Texte = { src: string; langue: string; nom: string };
export type Demande = {
  aniId: number | null;
  episode: number | null;
  serveur: string;
  /** Sans extension. */
  nom: string;
  /** null : ce flux ne se lit pas d'ici (AniZone), on va tout de suite chez un autre. */
  flux: { url: string; direct: boolean; langue: string | null; texte: Texte | null } | null;
  t: (cle: string, o?: any) => string;
};
export type Etat = { actif: boolean; pourcent: number };

const REPOS: Etat = { actif: false, pourcent: 0 };
const ID = "telechargement";
const DOSSIER = "telechargements"; // le meme que dans atelier.worker.ts
let etat = REPOS;
const oreilles = new Set<() => void>();
const pose = (e: Etat) => { etat = e; oreilles.forEach((f) => f()); };
export const useTelechargement = () =>
  useSyncExternalStore((f) => (oreilles.add(f), () => void oreilles.delete(f)), () => etat, () => REPOS);

let arret: AbortController | null = null;
let raconte: (() => void) | null = null;
export const annule = () => arret?.abort();

const retient = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
const nomDe = (id: string) => getServer(id)?.name ?? id;
const estIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

/** Les fichiers temporaires d'avant. Pas les recents : un autre onglet s'en sert peut-etre. */
async function menage() {
  try {
    const d: any = await (await navigator.storage.getDirectory()).getDirectoryHandle(DOSSIER);
    for await (const [nom, f] of d.entries())
      if (Date.now() - (await f.getFile()).lastModified > 3600_000) await d.removeEntry(nom).catch(() => {});
  } catch { /* aucun dossier : rien a effacer */ }
}
const efface = async (nom: string) => {
  try { await (await (await navigator.storage.getDirectory()).getDirectoryHandle(DOSSIER)).removeEntry(nom); } catch { /* deja parti */ }
};

class Panne extends Error {
  constructor(public sorte: "place" | "flux" | "absent", detail: string, public part = 0) { super(detail); }
}

function travaille(commande: Commande, depot: Depot, signal: AbortSignal, surAvance: (part: number) => void): Promise<{ sousTitre: boolean }> {
  return new Promise((ok, non) => {
    const w = new Worker(new URL("./atelier.worker.ts", import.meta.url), { type: "module" });
    let part = 0;
    const finis = () => { signal.removeEventListener("abort", coupe); w.terminate(); };
    const coupe = () => w.postMessage("arrete");
    signal.addEventListener("abort", coupe);
    w.onmessage = (e: MessageEvent<DeAtelier>) => {
      const m = e.data;
      if ("avance" in m) return surAvance((part = m.avance.part));
      finis();
      if ("fini" in m) ok(m.fini);
      else non(new Panne(m.panne, m.detail, part));
    };
    w.onerror = (e) => { finis(); non(new Panne("flux", e.message || "atelier", part)); };
    w.postMessage({ commande, depot } satisfies VersAtelier);
    if (signal.aborted) coupe();
  });
}

async function litTexte(t: Texte | null, signal: AbortSignal): Promise<Commande["sousTitre"]> {
  if (!t) return null;
  try {
    const r = await fetch(t.src, { signal, credentials: "omit", referrerPolicy: t.src.startsWith(PROXY_BASE) ? undefined : "no-referrer" });
    const vtt = r.ok ? await r.text() : "";
    return vtt.includes("-->") ? { vtt, langue: t.langue, nom: t.nom } : null;
  } catch {
    return null;
  }
}

/** A appeler DANS le clic : le navigateur n'ouvre « Enregistrer sous » qu'a ce moment-la. */
export async function telecharge(d: Demande): Promise<void> {
  if (arret) return raconte?.(); // deja en route : on remontre ou il en est
  const c = (arret = new AbortController());
  const { signal } = c;
  let cache = false, chez = "";
  const { t } = d;
  const montre = () => {
    if (!cache && !signal.aborted)
      notify(etat.pourcent ? t("player.dlEnCours", { n: etat.pourcent }) : t("player.dlPrepare"), {
        id: ID, type: "info", duration: Infinity, description: chez || d.nom.replace(/_/g, " "),
        action: { label: t("player.dlAnnuler"), onClick: annule },
        onDismiss: () => { cache = true; },
      });
  };
  raconte = () => { cache = false; montre(); };
  /* Une autre carte que la progression : fermer l'une ne doit pas emporter l'autre. */
  const dit = (type: "success" | "error" | "info", msg: string, o: Parameters<typeof notify>[1] = {}) => {
    notify.dismiss(ID);
    notify(msg, { type, ...o });
  };

  const fichierNom = `${d.nom}.mp4`;
  let depot: Depot, neuf = false;
  try {
    if ("showSaveFilePicker" in window) {
      const fichier = await (window as any).showSaveFilePicker({ suggestedName: fichierNom, types: [{ description: "MP4", accept: { "video/mp4": [".mp4"] } }] });
      neuf = !(await fichier.getFile()).size;
      depot = { fichier };
    } else depot = { temporaire: `${Date.now()}.mp4` };
  } catch {
    arret = raconte = null; // fenetre refermee : on ne telecharge pas
    return;
  }
  const { fichier } = depot as { fichier?: any };

  window.addEventListener("beforeunload", retient);
  pose({ actif: true, pourcent: 0 });
  montre();
  const surAvance = (part: number) => {
    const n = Math.min(99, Math.floor(part * 100));
    if (n === etat.pourcent) return;
    pose({ actif: true, pourcent: n });
    montre();
  };
  try {
    await menage();
    const fait = await cherche(d, depot, signal, surAvance, (id) => {
      chez = t("player.dlAutre", { de: nomDe(d.serveur), a: nomDe(id), langue: getServer(id)?.lang === "vf" ? "VF" : "VO" });
      montre();
    });
    signal.throwIfAborted();
    const description = [chez, fait.sansTexte && t("player.dlSansSousTitres")].filter(Boolean).join(" ") || undefined;
    if (fichier) dit("success", t("player.dlFini"), { description });
    else await remets((depot as { temporaire: string }).temporaire, fichierNom, description, t, dit);
  } catch (e) {
    // Notre fichier vide, jamais un ancien qu'on devait remplacer.
    if (fichier && neuf) await fichier.remove?.().catch(() => {});
    if (signal.aborted) notify.dismiss(ID);
    else {
      const sorte = e instanceof Panne ? e.sorte : "flux";
      console.warn("[telechargement]", e);
      dit("error", t(sorte === "place" ? "player.dlPlace" : sorte === "absent" ? "player.dlAbsent" : "player.dlEchec"), {
        duration: 15000,
        ...(sorte === "absent" ? {} : { action: { label: t("player.dlReessayer"), onClick: () => void telecharge(d) } }),
      });
    }
  } finally {
    window.removeEventListener("beforeunload", retient);
    arret = raconte = null;
    pose(REPOS);
  }
}

/** Le flux regarde d'abord ; s'il ne se lit pas d'ici, les autres lecteurs de la meme langue. */
async function cherche(d: Demande, depot: Depot, signal: AbortSignal, surAvance: (p: number) => void, surAutre: (id: string) => void): Promise<{ sansTexte: boolean }> {
  const essaie = async (f: NonNullable<Demande["flux"]>) => {
    const sousTitre = await litTexte(f.texte, signal);
    const r = await travaille({ url: f.url, direct: f.direct, langue: f.langue, sousTitre }, depot, signal, surAvance);
    return { sansTexte: !!f.texte && !r.sousTitre };
  };
  /* Trop avance pour repartir de zero chez un autre sans le dire : la personne choisira. */
  const suite = (e: unknown) => {
    if (signal.aborted || !(e instanceof Panne) || e.sorte !== "flux" || e.part > 0.05) throw e;
    return e;
  };
  let derniere: Panne | null = null;
  if (d.flux) {
    try { return await essaie(d.flux); } catch (e) { derniere = suite(e); }
  }
  if (!d.aniId || d.episode == null) throw derniere ?? new Panne("absent", "episode inconnu");
  const { trouveFlux } = await import("@/lib/tele/source");
  const hote = (id: string) => serverToHost(id)?.host;
  const sauf = new Set((SERVERS as { id: string }[]).map((s) => s.id).filter((id) => hote(id) === "anizone" || (d.flux && hote(id) === hote(d.serveur))));
  for (;;) {
    const f = await trouveFlux(d.aniId, d.episode, d.serveur, "page", signal, sauf);
    signal.throwIfAborted();
    if (!f) throw derniere ?? new Panne("absent", "aucun autre lecteur");
    sauf.add(f.server);
    if (!f.hls || f.natif) continue;
    const vf = getServer(f.server)?.lang === "vf";
    const piste = vf ? null : f.pistes.find((p) => p.language.startsWith("fr") && !p.panneaux) ?? f.pistes.find((p) => p.language.startsWith("en")) ?? null;
    surAutre(f.server);
    try {
      return await essaie({
        url: f.url, direct: !f.url.startsWith(PROXY_BASE), langue: f.audioLang || (vf ? "fr" : "ja"),
        texte: piste && { src: piste.src, langue: piste.language, nom: piste.label },
      });
    } catch (e) { derniere = suite(e); }
  }
}

/** Le fichier temporaire est complet : le donner au navigateur, comme un telechargement ordinaire. */
async function remets(temporaire: string, nom: string, description: string | undefined, t: Demande["t"], dit: (type: "success", msg: string, o?: any) => void) {
  const dossier = await (await navigator.storage.getDirectory()).getDirectoryHandle(DOSSIER);
  const brut = await (await dossier.getFileHandle(temporaire)).getFile();
  const fichier = new File([brut], nom, { type: "video/mp4" });
  const lien = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(fichier);
    a.download = nom;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Le navigateur copie encore : effacer trop tot donnerait un fichier vide.
    setTimeout(() => { URL.revokeObjectURL(a.href); void efface(temporaire); }, 10 * 60_000);
  };
  /* iPhone : seul un appui ouvre la feuille de partage (« Enregistrer la video », « Fichiers »). */
  if (estIOS() && navigator.canShare?.({ files: [fichier] })) {
    dit("success", t("player.dlPret"), {
      description, duration: Infinity,
      action: { label: t("player.dlEnregistrer"), onClick: () => void navigator.share({ files: [fichier] }).then(() => efface(temporaire), (e) => { if (e?.name !== "AbortError") lien(); }) },
    });
  } else {
    lien();
    dit("success", t("player.dlFini"), { description });
  }
}
