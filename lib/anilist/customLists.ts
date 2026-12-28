import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";

/**
 * LES NOMS DES LISTES PERSONNALISEES, TELS QU'ANILIST LES A MAINTENANT (24/12/2026, Luc : une
 * liste supprimee sur AniList restait ici). La session ne porte que ceux du jour de la
 * connexion. Une question depuis le navigateur, a l'ouverture de l'editeur et du profil ;
 * AniList en panne, les derniers noms connus restent. `null` : on ne sait pas encore.
 */
const FRAIS_MS = 30_000;
const CLE = (nom: string) => `aniscroll.customLists.${nom}`;
/** Creee sur AniList par l'ancienne connexion du site, sans que personne l'ait demandee. */
export const LISTE_MOOPA = "Watched using Moopa";

type Garde = { noms: string[]; ts: number };
const memoire = new Map<string, Garde>();
const enCours = new Map<string, Promise<void>>();
const abonnes = new Set<() => void>();

function connus(nom: string): Garde | null {
  const m = memoire.get(nom);
  if (m) return m;
  try {
    const g = JSON.parse(localStorage.getItem(CLE(nom)) || "null");
    if (Array.isArray(g?.noms)) {
      memoire.set(nom, { noms: g.noms.map(String), ts: 0 }); // d'une autre visite : a relire
      return memoire.get(nom)!;
    }
  } catch {
    /* stockage illisible */
  }
  return null;
}

function relis(nom: string, token: string) {
  if (enCours.has(nom) || Date.now() - (memoire.get(nom)?.ts ?? 0) < FRAIS_MS) return;
  const p = fetch("https://graphql.anilist.co", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ query: "query { Viewer { mediaListOptions { animeList { customLists } } } }" }),
  })
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => {
      const options = j?.data?.Viewer?.mediaListOptions?.animeList;
      if (!options) return;
      const g = { noms: (options.customLists ?? []).map(String), ts: Date.now() };
      memoire.set(nom, g);
      try {
        localStorage.setItem(CLE(nom), JSON.stringify(g));
      } catch {
        /* stockage plein : la memoire suffit pour cette visite */
      }
      abonnes.forEach((f) => f());
    })
    .catch(() => {})
    .finally(() => enCours.delete(nom));
  enCours.set(nom, p);
}

/** Les noms de SON compte AniList ; `null` sans compte lie, ou tant qu'ils sont inconnus. */
export function useCustomListNames(actif = true): string[] | null {
  const { data: session } = useSession();
  const user = session?.user as { token?: string; name?: string | null } | undefined;
  const token = user?.token;
  const nom = token ? user?.name : null;
  const [noms, setNoms] = useState<string[] | null>(null);
  useEffect(() => {
    if (!actif || !nom || !token) return setNoms(null);
    const lis = () => setNoms(connus(nom)?.noms ?? null);
    lis();
    abonnes.add(lis);
    relis(nom, token);
    return () => void abonnes.delete(lis);
  }, [actif, nom, token]);
  return noms;
}
