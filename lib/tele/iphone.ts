import { lisAppareil } from "@/lib/ui/nomAppareil";
import type { Demande } from "./etat";
import type { Flux } from "./source";

/**
 * CHROMECAST DEPUIS UN IPHONE (26/12/2026). Aucun navigateur d'iOS ne sait diffuser vers un
 * Chromecast : Google ne le permet qu'aux apps. Web Video Cast (gratuite, avec pubs) recoit
 * l'adresse de la video et l'envoie. Parametres : webvideocaster.com/integrations.
 */
export const APP_IPHONE = "https://apps.apple.com/app/id1400866497";

export const surIphone = () => typeof navigator !== "undefined" && lisAppareil(navigator.userAgent, navigator.maxTouchPoints > 1).sorte === "ios";

export function lienIphone(d: Demande, f: Flux, piste: number): string {
  const p: [string, string | null | undefined][] = [
    ["url", f.url],
    ["title", [d.titre, d.sousTitre].filter(Boolean).join(" · ")],
    ["poster", d.image],
    ["subtitle", f.pistes[piste]?.src],
    ["mime_type", f.hls ? "application/x-mpegURL" : "video/mp4"],
  ];
  // Pas URLSearchParams : il ecrit les espaces « + », que l'app n'a pas a decoder.
  return "wvc-x-callback://open?" + p.filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v!)}`).join("&");
}
