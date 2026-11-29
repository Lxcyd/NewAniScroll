/**
 * V4N-3 (29/11/2026) : les relais Vercel (proxy/m3u8, download, download-stream)
 * ne servent que de REPLI, quand NEXT_PUBLIC_PROXY_BASE pointe sur le site
 * lui-meme (chemin relatif). Avec le Worker (le defaut, lib/watch/streamUrl.ts)
 * plus personne ne les appelle : ils sont fermes, au lieu de relayer n'importe
 * quoi pour n'importe qui sur le quota Vercel. En repli : limite par IP, en
 * memoire, tres au-dessus d'une lecture (un segment toutes les quelques s).
 */
import { clientIp, memoryThrottle } from "../auth/throttle";

const BASE = process.env.NEXT_PUBLIC_PROXY_BASE || "https://proxy.aniscroll.com";

/** true = la reponse est deja partie, ne rien faire de plus. */
export function guardRelay(req, res) {
  if (/^https?:\/\//i.test(BASE)) {
    res.status(410).json({ error: "relay closed" });
    return true;
  }
  if (!memoryThrottle(`relay:${clientIp(req)}`, 1500, 60 * 1000).ok) {
    res.status(429).json({ error: "rate" });
    return true;
  }
  return false;
}
