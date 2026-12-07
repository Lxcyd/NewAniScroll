/**
 * Les descriptions des tags AniList, hors des données de la fiche
 * (07/12/2026, docs/FICHE-POIDS-PLAN.md §C) : un fichier statique
 * (public/data/tag-descriptions.json, tools/anilist/tag-descriptions.mjs),
 * demandé au PREMIER survol (ou appui) d'un tag, une fois par session.
 *
 * Une fiche encore servie à l'ancienne forme garde `tag.description` : il
 * passe d'abord (`tagDescription`).
 */
import { useSyncExternalStore } from "react";

let dict: Record<string, string> | null = null;
let loading: Promise<void> | null = null;
const subs = new Set<() => void>();

export function loadTagDescriptions(): Promise<void> {
  if (dict || loading) return loading ?? Promise.resolve();
  loading = fetch("/data/tag-descriptions.json")
    .then((r) => (r.ok ? r.json() : {}))
    .then((d) => {
      dict = d && typeof d === "object" ? (d as Record<string, string>) : {};
      subs.forEach((f) => f());
    })
    .catch(() => {
      loading = null; // redemandable au prochain survol
    });
  return loading;
}

/** Re-rend quand le dictionnaire arrive. */
export function useTagDescriptions(): Record<string, string> | null {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => dict,
    () => null,
  );
}

export function tagDescription(tag: { id?: number | null; description?: string | null }, d: Record<string, string> | null): string | null {
  return tag.description || (tag.id != null && d ? d[String(tag.id)] : null) || null;
}
