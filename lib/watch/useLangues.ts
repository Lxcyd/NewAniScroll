/** Les langues d'un anime et celle qu'on y a choisie, pour sa fiche (/api/v2/langues). */
import { useCallback, useEffect, useState } from "react";
import { getAnimeHost } from "@/lib/prefs/animeHostMemory";
import { ANIME_LANG_EVENT, getAnimeLang, langueDuLecteur, setAnimeLang, type LangueAnime } from "@/lib/prefs/animeLangPref";
import { getPinnedServer } from "@/lib/prefs/animeServerPref";
import { DEFAULT_LANG_ORDER, getEffectiveLangOrder } from "@/lib/prefs/langPref";
import { relanceLecture } from "./lanceLecture";

export type Langues = { vf: boolean; /** false : seulement en VF ; null : on ne sait pas. */ vo: boolean | null; eps: Set<number> | null; /** Minutes de chaque episode (indice = numero), celles qu'on a relevees. */ min?: Record<LangueAnime, (number | null)[]> };

const connues = new Map<number, Langues>();
const enVol = new Map<number, Promise<Langues | null>>();

function charge(id: number, idMal?: number | null): Promise<Langues | null> {
  const deja = enVol.get(id);
  if (deja) return deja;
  const p = fetch(`/api/v2/langues?id=${id}${idMal ? `&mal=${idMal}` : ""}`)
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => {
      if (typeof j?.vf !== "boolean") return null;
      const l: Langues = { vf: j.vf, vo: j.vo ?? null, eps: Array.isArray(j.eps) ? new Set<number>(j.eps) : null, min: j.min };
      connues.set(id, l);
      return l;
    })
    .catch(() => null)
    .finally(() => enVol.delete(id));
  enVol.set(id, p);
  return p;
}

export type LanguesCourtes = { vf: boolean; vo: boolean | null; der: number | null };
const courtes = new Map<number, LanguesCourtes>();
/** Plusieurs animes d'un coup (16 par demande) ; absent : inconnu. L'ordre est fixe : la meme
    recherche retombe sur la meme reponse gardee au bord. */
export async function languesDe(l: { id: number; mal?: number | null }[]): Promise<Map<number, LanguesCourtes>> {
  const manque = l.filter((x) => !courtes.has(x.id)).sort((a, b) => a.id - b.id);
  for (let i = 0; i < manque.length; i += 16) {
    const ids = manque.slice(i, i + 16).map((x) => (x.mal ? `${x.id}.${x.mal}` : x.id)).join(",");
    const j = await fetch(`/api/v2/langues?ids=${ids}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    for (const [id, x] of Object.entries<any>(j ?? {})) if (typeof x?.vf === "boolean") courtes.set(Number(id), x);
  }
  return new Map(l.flatMap((x) => (courtes.has(x.id) ? [[x.id, courtes.get(x.id)!] as const] : [])));
}

/** « VOSTFR », « VF », les deux, ou rien si on ne sait pas. */
export const motsLangues = (l?: { vf: boolean; vo: boolean | null } | null): string[] => (l ? [...(l.vo ? ["VOSTFR"] : []), ...(l.vf ? ["VF"] : [])] : []);

/** null tant qu'on ne sait pas : on n'affiche alors rien. */
export function useLangues(id: number | null | undefined, idMal?: number | null): Langues | null {
  const [l, setL] = useState<{ id: number; l: Langues } | null>(null);
  useEffect(() => {
    if (!id) return;
    const c = connues.get(id);
    if (c) return setL({ id, l: c });
    let mort = false;
    void charge(id, idMal).then((x) => !mort && x && setL({ id, l: x }));
    return () => {
      mort = true;
    };
  }, [id, idMal]);
  return l && l.id === id ? l.l : null;
}

/** La langue que « Regarder » ouvrira : le choix fait ici, sinon la regle de la page de lecture. */
function langueOuverte(id: number): LangueAnime {
  const choisie = getAnimeLang(id);
  if (choisie) return choisie;
  const lecteur = getPinnedServer(id) || getAnimeHost(id);
  if (lecteur) return langueDuLecteur(lecteur) === "vf" ? "vf" : "vo";
  return (getEffectiveLangOrder() || DEFAULT_LANG_ORDER)[0] === "vf" ? "vf" : "vo";
}

export function useLangueChoisie(id: number): [LangueAnime, (l: LangueAnime) => void] {
  const [langue, setLangue] = useState<LangueAnime>("vo");
  useEffect(() => {
    const lis = () => setLangue(langueOuverte(id));
    lis();
    window.addEventListener(ANIME_LANG_EVENT, lis);
    return () => window.removeEventListener(ANIME_LANG_EVENT, lis);
  }, [id]);
  const choisis = useCallback(
    (l: LangueAnime) => {
      setAnimeLang(id, l);
      relanceLecture(id);
    },
    [id],
  );
  return [langue, choisis];
}
