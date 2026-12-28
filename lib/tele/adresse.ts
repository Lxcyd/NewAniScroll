/** La page qu'une tele ouvre (worker-tele/). */
export const BASE_TELE = process.env.NEXT_PUBLIC_TELE_BASE || "https://tv.aniscroll.com";

/** Une playlist dans une adresse : le Worker la rend telle quelle (/airplay.m3u8). */
export const b64 = (s: string) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
