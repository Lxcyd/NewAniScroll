/**
 * Le fil a part du telechargement : la page garde le sien pour la lecture. Il ecrit au fur et
 * a mesure, l'episode n'est jamais entier en memoire.
 */
import { assemble, type Avance, type Bilan, type Commande } from "./assemble";

/** Le fichier choisi par la personne, ou un fichier temporaire du navigateur (OPFS). */
export type Depot = { fichier: any } | { temporaire: string };
export type VersAtelier = { commande: Commande; depot: Depot };
export type DeAtelier = { avance: Avance } | { fini: Bilan } | { panne: "place" | "flux"; detail: string };

export const DOSSIER = "telechargements";
const dis = (m: DeAtelier) => (self as any).postMessage(m);

async function sortie(depot: Depot): Promise<WritableStream<any>> {
  if ("fichier" in depot) return depot.fichier.createWritable();
  const dossier: any = await (await navigator.storage.getDirectory()).getDirectoryHandle(DOSSIER, { create: true });
  const acces = await (await dossier.getFileHandle(depot.temporaire, { create: true })).createSyncAccessHandle();
  acces.truncate(0);
  return new WritableStream({
    write({ data, position }) {
      // Disque plein : certains navigateurs ecrivent moins que demande, sans erreur.
      if (acces.write(data, { at: position }) < data.byteLength) throw new DOMException("disque plein", "QuotaExceededError");
    },
    close() { acces.flush(); acces.close(); },
    async abort() { acces.close(); await dossier.removeEntry(depot.temporaire).catch(() => {}); },
  });
}

/* La page arrete par un message, pas en tuant le fil : le fichier entame doit etre efface. */
const arret = new AbortController();
self.onmessage = async (e: MessageEvent<VersAtelier | "arrete">) => {
  if (e.data === "arrete") return arret.abort();
  const { commande, depot } = e.data;
  try {
    const place = "temporaire" in depot ? await navigator.storage.estimate().then((x) => (x.quota ?? Infinity) - (x.usage ?? 0)) : Infinity;
    const bilan = await assemble({ ...commande, place }, await sortie(depot), arret.signal, (avance) => dis({ avance }));
    dis({ fini: bilan });
  } catch (x: any) {
    dis({ panne: x?.name === "QuotaExceededError" ? "place" : "flux", detail: String(x?.message || x) });
  }
};
