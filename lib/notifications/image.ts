import fs from "node:fs";
import path from "node:path";
import { createElement as h, type ReactElement } from "react";
import { couleurDe } from "./style";
import { gros, mots, type PrefTitre } from "./textes";
import type { Langue, Notif } from "./types";

/**
 * LA CARTE EN IMAGE, pour l'alerte depliee d'Android et de Windows (2:1, le format que Chrome
 * attend). Meme dessin que components/notifications/CarteNotif. Tache GitHub et outils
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
  const [fond, affiche, derriere] = await Promise.all([
    charge(n.oeuvre?.banniere ?? n.autres?.find((o) => o.banniere)?.banniere),
    charge(n.oeuvre?.affiche ?? n.autres?.[0]?.affiche),
    charge(n.avant?.affiche),
  ]);
  const m = mots(n, langue, pref);
  const titre = gros(n, langue, pref);
  const c = couleurDe(n.genre);
  const d = (style: object, ...e: (ReactElement | string | null)[]) => h("div", { style: { display: "flex", ...style } }, ...e);
  const img = (src: string, w: number, hh: number, style: object) => h("img", { src, width: w, height: hh, style: { objectFit: "cover", ...style } });
  const corps = titre.length > 46 ? 54 : titre.length > 24 ? 64 : 78;
  const arbre = d(
    { width: L, height: H, position: "relative", background: "#16171f", fontFamily: "Outfit", color: "#fff" },
    fond ? img(fond, L, H, { position: "absolute", left: 0, top: 0 }) : affiche ? img(affiche, L, H, { position: "absolute", left: 0, top: 0, opacity: 0.35 }) : null,
    d({ position: "absolute", left: 0, top: 0, width: L, height: H, background: "linear-gradient(90deg, rgba(12,13,18,.94) 0%, rgba(12,13,18,.86) 50%, rgba(12,13,18,.42) 100%)" }),
    d({ position: "absolute", left: 0, top: 0, width: 14, height: H, background: c }),
    derriere ? img(derriere, 310, 442, { position: "absolute", left: 128, top: 84, borderRadius: 28, opacity: 0.55, transform: "rotate(5deg)" }) : null,
    affiche ? img(affiche, 334, 476, { position: "absolute", left: 62, top: 62, borderRadius: 30, boxShadow: "0 16px 50px rgba(0,0,0,.6)" }) : null,
    d(
      { position: "absolute", left: affiche ? (derriere ? 480 : 448) : 80, top: 62, right: 60, height: 476, flexDirection: "column", justifyContent: "center" },
      d({ fontSize: 38, fontWeight: 700, color: c }, m.etiquette),
      h("div", { style: { display: "block", lineClamp: 3, marginTop: 12, fontSize: corps, fontWeight: 700, lineHeight: 1.12, textWrap: "balance" } }, titre),
      h("div", { style: { display: "block", lineClamp: 2, marginTop: 20, fontSize: 38, fontWeight: 500, lineHeight: 1.3, color: "rgba(255,255,255,.86)" } }, m.phrase),
    ),
  );
  const r = new ImageResponse(arbre as any, { width: L, height: H, fonts: [police(500), police(600), police(700)] });
  return Buffer.from(await (r as unknown as Response).arrayBuffer());
}
