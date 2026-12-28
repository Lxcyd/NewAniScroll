/** « Linux, Chrome », « iPhone »… d'apres l'en-tete du navigateur. Sert au navigateur (push) et au
 *  serveur (appareils connectes). `tactile` : iPadOS se presente comme un Mac, seul l'ecran le trahit. */
export function lisAppareil(ua: string, tactile = false, app = false): { sorte: "ios" | "android" | "pc"; nom: string } {
  const ipad = /iPad/.test(ua) || (/Macintosh/.test(ua) && tactile);
  const ios = ipad || /iPhone|iPod/.test(ua);
  const android = /Android/.test(ua);
  const nav = /Edg/.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Firefox/.test(ua) ? "Firefox" : /Chrome/.test(ua) ? "Chrome" : "Safari";
  const systeme = /Windows/.test(ua) ? "Windows" : /Mac/.test(ua) ? "Mac" : /CrOS/.test(ua) ? "Chromebook" : "Linux";
  const ou = ios ? (ipad ? "iPad" : "iPhone") : android ? "Android" : systeme;
  return { sorte: ios ? "ios" : android ? "android" : "pc", nom: ios ? ou : `${ou}, ${app ? "application" : nav}` };
}
