import { apresChargement } from "@/lib/ui/afterLoad";

/**
 * LES VIEILLES PAGES GARDEES PAR LE TELEPHONE (24/12/2026, Luc : apres une page fermee par
 * Safari, « une ancienne version de l'app »). Les pages sortaient sans duree de cache pour
 * le navigateur ; Safari pouvait donc rouvrir une copie d'il y a des jours, avec ses vieux
 * fichiers. Elles partent maintenant en `no-store` (lib/http/cdnCacheControl.ts). Les copies
 * deja la sont videes par l'en-tete de ce fichier statique, deux fois : la premiere peut
 * encore passer par l'ancien service worker.
 */
const CLE = "as-cache-neuf";
const FOIS = 2;

export function videVieuxCache() {
  if (!window.matchMedia("(hover: none) and (pointer: coarse)").matches) return;
  try {
    const n = Number(localStorage.getItem(CLE)) || 0;
    if (n >= FOIS) return;
    void apresChargement().then(() =>
      fetch("/cache-neuf.txt", { cache: "no-store" }).then((r) => {
        if (r.ok) localStorage.setItem(CLE, String(n + 1));
      }),
    ).catch(() => {});
  } catch {
    /* stockage refuse : rien a retenir, on ne le fait pas a chaque page */
  }
}
