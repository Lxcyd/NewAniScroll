import { ANILIST_ENDPOINT } from "@/lib/anilist/endpoint";
import { coverUrl } from "./cover";

/**
 * L'AFFICHE ARRIVEE APRES NOTRE CACHE (24/12/2026, Luc : « NO IMAGE » dans Tendances,
 * alors que la fiche avait l'affiche). Un anime juste annonce n'a chez AniList qu'une
 * image vide, `default.jpg` ; une liste gardee des heures continue de la montrer quand la
 * vraie est arrivee. Ici, toute image vide affichee redemande la sienne, ou qu'elle soit
 * sur le site : le navigateur interroge AniList directement, en un seul lot, une fois par
 * anime. Aucune image vide a l'ecran : aucune requete.
 */
const VIDE = /anilist\.co\/.*\/cover\/(?:small|medium|large)\/default\.(?:jpg|png)/;
const connues = new Map<number, string | null>();
const attente = new Map<number, Set<HTMLImageElement>>();
let lot = 0;

const idDe = (img: HTMLImageElement) => {
  const lien = img.closest("[data-anime-preview], a[href*='/anime/']");
  const brut = lien?.getAttribute("data-anime-preview") || /\/anime\/(?:watch\/)?(\d+)/.exec(lien?.getAttribute("href") ?? "")?.[1];
  return Number(brut) || 0;
};

function pose(img: HTMLImageElement, grande: string | null) {
  // La case a pu changer d'anime entre-temps.
  if (!grande || !img.isConnected || !VIDE.test(img.currentSrc || img.src)) return;
  const nette = img.clientWidth * (window.devicePixelRatio || 1) > 230;
  img.removeAttribute("srcset");
  img.src = (nette ? grande : coverUrl(grande, "card")) ?? grande;
}

async function demande() {
  lot = 0;
  const ids = [...attente.keys()].slice(0, 50);
  const images = new Map(ids.map((id) => [id, attente.get(id)!]));
  ids.forEach((id) => attente.delete(id));
  if (attente.size) lot = window.setTimeout(demande, 1500);
  try {
    const r = await fetch(ANILIST_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ query: "query($ids:[Int]){Page(perPage:50){media(id_in:$ids){id coverImage{extraLarge}}}}", variables: { ids } }),
    });
    if (!r.ok) return;
    const medias: any[] = (await r.json())?.data?.Page?.media ?? [];
    for (const m of medias) {
      const u: string | null = m?.coverImage?.extraLarge ?? null;
      const vraie = u && !VIDE.test(u) ? u : null;
      connues.set(m.id, vraie);
      images.get(m.id)?.forEach((img) => pose(img, vraie));
    }
  } catch {
    /* AniList muet : l'image vide reste */
  }
}

function regarde(img: HTMLImageElement) {
  if (!VIDE.test(img.currentSrc || img.src)) return;
  const id = idDe(img);
  if (!id) return;
  if (connues.has(id)) return pose(img, connues.get(id)!);
  const s = attente.get(id) ?? new Set();
  attente.set(id, s.add(img));
  lot ||= window.setTimeout(demande, 120);
}

export function veilleAffiches(): () => void {
  const charge = (e: Event) => e.target instanceof HTMLImageElement && regarde(e.target);
  document.addEventListener("load", charge, true); // `load` ne remonte pas : en capture
  document.querySelectorAll("img").forEach((i) => i.complete && regarde(i));
  return () => document.removeEventListener("load", charge, true);
}
