/**
 * Open a base64 data URL in a new browser tab. Going through `<a href>` is
 * unreliable on large data URLs (Chrome / Opera land you on about:blank).
 * Converting to a Blob URL first makes the new-tab open reliably.
 */
export default function openImageInNewTab(dataUrl) {
  try {
    const [meta, b64] = dataUrl.split(",");
    if (!b64) return;
    const mime = (meta.match(/data:([^;]+);base64/) || [])[1] || "image/png";
    /* 28/11/2026 : un blob: hérite de l'origine du site — un SVG (ou du HTML)
       y exécutait son script dans la session admin. */
    if (!/^image\/(png|jpeg|webp|gif)$/.test(mime)) return;
    const bin = atob(b64);
    const buf = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    const blob = new Blob([buf], { type: mime });
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank", "noopener,noreferrer");
    // Don't revoke immediately — give the new tab time to load.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch {}
}

/** Lien d'un rapport : seuls http(s) et les chemins du site (28/11/2026). */
export function safeHref(u) {
  if (typeof u !== "string") return "#";
  const s = u.trim();
  // chemin du site : « / » suivi de tout sauf « / » ou « \ » (//evil, /\evil)
  if (/^\/(?![/\\])/.test(s)) return s;
  return /^https?:\/\//i.test(s) ? s : "#";
}
