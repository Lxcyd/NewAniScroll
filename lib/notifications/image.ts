import fs from "node:fs";
import path from "node:path";
import { createElement as h, type ReactElement } from "react";
import { couleurDe, grandeAffiche } from "./style";
import { gros, mots, type PrefTitre } from "./textes";
import type { Langue, Notif } from "./types";

/**
 * LA CARTE EN IMAGE, pour l'alerte depliee d'Android et de Windows (2:1, le format que Chrome
 * attend) : la banniere en fond, l'affiche a DROITE (Luc), les mots a gauche. Tache GitHub et outils
 * seulement : jamais dans une fonction Vercel, le moteur pese ~2 Mo.
 *
 * Rend un PNG ; l'appelant le compresse. Rien de personnel ici : la meme image sert a tous.
 */
const L = 1200;
const H = 600;
const police = (g: 500 | 600 | 700) => ({
  name: "Outfit",
  weight: g,
  style: "normal" as const,
  data: fs.readFileSync(path.join(process.cwd(), `node_modules/@fontsource/outfit/files/outfit-latin-${g}-normal.woff`)),
});

/** Le moteur ne lit que PNG et JPEG, et une image qui manque ferait tout echouer. */
async function charge(url?: string | null): Promise<string | null> {
  if (!url) return null;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    const type = r.headers.get("content-type") ?? "";
    if (!r.ok || !/^image\/(png|jpe?g)/.test(type)) return null;
    return `data:${type};base64,${Buffer.from(await (r as unknown as Response).arrayBuffer()).toString("base64")}`;
  } catch {
    return null;
  }
}

export async function carteEnPng(n: Notif, langue: Langue, pref?: PrefTitre): Promise<Buffer> {
  const { ImageResponse } = await import("@vercel/og");
  const [fond, affiche] = await Promise.all([
    charge(n.oeuvre?.banniere ?? n.ami?.fond ?? n.autres?.find((o) => o.banniere)?.banniere),
    charge(grandeAffiche(n.oeuvre?.affiche ?? n.ami?.avatar ?? n.autres?.[0]?.affiche)),
  ]);
  const m = mots(n, langue, pref);
  const titre = gros(n, langue, pref);
  const c = couleurDe(n.genre);
  const d = (style: object, ...e: (ReactElement | string | null)[]) => h("div", { style: { display: "flex", ...style } }, ...e);
  const img = (src: string, w: number, hh: number, style: object) => h("img", { src, width: w, height: hh, style: { objectFit: "cover", ...style } });
  const corps = titre.length > 46 ? 54 : titre.length > 24 ? 64 : 78;
  const rond = !n.oeuvre && !!n.ami;
  const arbre = d(
    { width: L, height: H, position: "relative", background: rond ? `linear-gradient(100deg, #16171f 20%, ${n.ami?.teinte ?? "#1f7a5a"})` : "#16171f", fontFamily: "Outfit", color: "#fff" },
    fond ? img(fond, L, H, { position: "absolute", left: 0, top: 0 }) : affiche && !rond ? img(affiche, 460, H, { position: "absolute", left: L - 460, top: 0 }) : null,
    // Sans banniere, le bord de l'affiche se fond dans la carte.
    !fond && affiche && !rond ? d({ position: "absolute", left: L - 461, top: 0, width: 260, height: H, background: "linear-gradient(90deg, #16171f, rgba(22,23,31,0))" }) : null,
    d({ position: "absolute", left: 0, top: 0, width: L, height: H, background: "linear-gradient(90deg, rgba(12,13,18,.93) 0%, rgba(12,13,18,.82) 52%, rgba(12,13,18,.34) 100%)" }),
    d({ position: "absolute", left: 0, top: 0, width: 14, height: H, background: c }),
    affiche
      ? rond
        ? img(affiche, 320, 320, { position: "absolute", left: L - 320 - 80, top: 140, borderRadius: 160, boxShadow: "0 16px 50px rgba(0,0,0,.6)" })
        : img(affiche, 350, 500, { position: "absolute", left: L - 350 - 56, top: 50, borderRadius: 30, boxShadow: "0 16px 50px rgba(0,0,0,.6)" })
      : null,
    d(
      { position: "absolute", left: 72, top: 50, width: affiche ? 680 : 1040, height: 500, flexDirection: "column", justifyContent: "center" },
      d({ fontSize: 38, fontWeight: 700, color: c }, m.etiquette),
      h("div", { style: { display: "block", lineClamp: 3, marginTop: 12, fontSize: corps, fontWeight: 700, lineHeight: 1.12 } }, titre),
      h("div", { style: { display: "block", lineClamp: 2, marginTop: 20, fontSize: 38, fontWeight: 500, lineHeight: 1.3, color: "rgba(255,255,255,.88)" } }, m.phrase),
    ),
  );
  const r = new ImageResponse(arbre as any, { width: L, height: H, fonts: [police(500), police(600), police(700)] });
  return Buffer.from(await (r as unknown as Response).arrayBuffer());
}
