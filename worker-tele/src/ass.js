/** Les repliques d'un .ass (anizone), sans leurs effets : la tele les dessine a la taille
    reglee. Dessins vectoriels et doublons de calques (karaoke, ombres) ecartes. */
export function assEnVtt(ass) {
  const champs = /\[Events\][\s\S]*?^Format:(.*)$/im.exec(ass)?.[1].split(",").map((x) => x.trim().toLowerCase());
  if (!champs) return "WEBVTT\n\n";
  const [iA, iB, iT] = ["start", "end", "text"].map((x) => champs.indexOf(x));
  const hauteur = Number(/^PlayResY:\s*(\d+)/im.exec(ass)?.[1]) || 288;
  const heure = (h) => {
    const m = /^(\d+):(\d\d):(\d\d)[.:](\d\d)$/.exec(h.trim());
    return m && `${m[1].padStart(2, "0")}:${m[2]}:${m[3]}.${m[4]}0`;
  };
  const vus = new Set();
  const out = [];
  for (const [, ligne] of ass.matchAll(/^Dialogue:(.*)$/gim)) {
    const l = ligne.split(",");
    const [a, b] = [heure(l[iA] || ""), heure(l[iB] || "")];
    const riche = l.slice(iT).join(",");
    if (!a || !b || a >= b || /\\p[1-9]/.test(riche)) continue;
    const t = riche.replace(/\{[^}]*\}/g, "").replace(/\\[Nn]/g, "\n").replace(/\\h/g, " ").replace(/\n\s*\n+/g, "\n").trim();
    if (!t || vus.has(a + t)) continue;
    vus.add(a + t);
    const y = /\\(?:pos|move)\([^,]+,\s*([\d.]+)/.exec(riche);
    const haut = /\\an[789]/.test(riche) || (y && Number(y[1]) < hauteur * 0.4);
    out.push([a, `${a} --> ${b}${haut ? " line:10%" : ""}\n${t.replace(/&/g, "&amp;").replace(/</g, "&lt;")}\n`]);
  }
  out.sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0));
  return `WEBVTT\n\n${out.map((x) => x[1]).join("\n")}`;
}
