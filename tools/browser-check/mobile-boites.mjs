/**
 * Ce que mobile-audit.mjs ne voit pas : contenu hors de sa boite, elements
 * superposes, icones decentrees. Et une capture par ecran, a REGARDER : un
 * audit au vert ne valide pas une page (docs/mobile/README.md).
 *
 *   node tools/browser-check/mobile-boites.mjs <base> <dossier> <chemin...>
 *   ENCOCHE=59 (defaut ; 0 = onglet Safari)  LANGUE=fr  W=390 H=844  ECRANS=4
 *   JS='…'       joue apres le chargement (ouvrir un panneau, changer d'onglet)
 *   STOCKAGE=f   JSON { cle: valeur } pose dans localStorage avant les pages
 *
 * Un seul Chrome pour toutes les pages. Sortie 1 s'il reste un defaut.
 * Un cas voulu se marque `data-audit-ok` dans le code, avec la raison a cote.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { telephone, dors } from "./telephone.mjs";

/** Jouee dans la page, une fois par ecran. */
export const releve = (premier) => {
  const vw = innerWidth, vh = innerHeight, vus = [];
  const nom = (el) => {
    const c = String(el.className?.baseVal ?? el.className ?? "").trim().split(/\s+/).slice(0, 4).join(".");
    const t = (el.innerText || el.getAttribute?.("aria-label") || el.title || "").trim().replace(/\s+/g, " ").slice(0, 34);
    return `${el.tagName.toLowerCase()}${c ? "." + c : ""}${t ? ` « ${t} »` : ""}`;
  };
  const dit = (type, el, detail) => { if (!el.closest?.("[data-audit-ok]")) vus.push(`${type} ${nom(el)} ${detail}`); };
  const st = new Map();
  const css = (el) => { let s = st.get(el); if (!s) st.set(el, (s = getComputedStyle(el))); return s; };
  const cache = (el) => { if (el.checkVisibility && !el.checkVisibility() || el.id === "__next-route-announcer__") return true; for (let p = el; p && p !== document.documentElement; p = p.parentElement) { const s = css(p); if (p.classList.contains("sr-only") || s.visibility === "hidden" || s.display === "none" || +s.opacity < 0.05 || s.clipPath === "inset(50%)") return true; } return false; };
  const ecran = (r) => r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw;
  const plein = (c) => c && c !== "transparent" && !/, 0\)$|\/ 0\)$/.test(c);
  // Une boite : ce que l'oeil lit comme un cadre (fond, bordure, anneau).
  const boite = (s) => plein(s.backgroundColor) || s.backgroundImage !== "none" || parseFloat(s.borderTopWidth) > 0 || parseFloat(s.borderBottomWidth) > 0 && parseFloat(s.borderLeftWidth) > 0 || /0px 0px 0px [1-9]/.test(s.boxShadow);

  /* 1. Textes hors de leur boite, ou coupes net. */
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let t; (t = tw.nextNode()); ) {
    if (!t.data.trim() || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(t.parentElement?.tagName)) continue;
    const g = document.createRange(); g.selectNodeContents(t);
    const r = g.getBoundingClientRect();
    if (!ecran(r) || cache(t.parentElement)) continue;
    const enLigne = css(t.parentElement);
    const fs = parseFloat(enLigne.fontSize);
    // La boite de ligne depasse le dessin des lettres : seule l'encre compte.
    const encre = { top: r.top + Math.max(0, (r.height / Math.max(1, g.getClientRects().length) - fs * 0.95) / 2), bottom: r.bottom - Math.max(0, (r.height / Math.max(1, g.getClientRects().length) - fs * 1.05) / 2), left: r.left, right: r.right };
    let dedans = false; // deja dans sa boite : seule une coupe plus haut compte encore
    for (let p = t.parentElement, n = 0; p && p !== document.body && n < 14; p = p.parentElement, n++) {
      const s = css(p), b = p.getBoundingClientRect();
      if (s.display === "inline" || s.display === "contents") continue;
      const defile = /auto|scroll/.test(s.overflowX + s.overflowY);
      const coupe = /hidden|clip/.test(s.overflowX + s.overflowY);
      const dx = Math.max(encre.right - b.right, b.left - encre.left), dy = Math.max(encre.bottom - b.bottom, b.top - encre.top);
      if (defile) break;
      const points = s.textOverflow === "ellipsis" || s.webkitLineClamp !== "none";
      if (coupe && points) break;
      if (coupe && (dx > 2 || dy > 2)) { if (dx < r.width && dy < r.height) dit("COUPE", t.parentElement, `de ${Math.round(Math.max(dx, dy))} px par ${nom(p).slice(0, 60)}`); break; }
      if (!dedans && boite(s) && (dx > 2 || dy > 2)) { dit("SORT", t.parentElement, `de ${Math.round(Math.max(dx, dy))} px de ${nom(p).slice(0, 60)}`); break; }
      if (boite(s) && b.width < vw - 2) dedans = true;
    }
    if (r.right > vw + 1 || r.left < -1) {
      let ok = false;
      for (let p = t.parentElement; p && p !== document.body; p = p.parentElement) if (/auto|scroll|hidden|clip/.test(css(p).overflowX)) { ok = true; break; }
      if (!ok) dit("HORS-ECRAN", t.parentElement, `${Math.round(r.left)}→${Math.round(r.right)}`);
    }
  }

  /* 2. Icones hors de leur bouton, ou decentrees quand il ne porte qu'elles. */
  const actifs = [...document.querySelectorAll("a,button,[role=button],[role=tab],input,select,textarea")];
  for (const b of actifs) {
    const rb = b.getBoundingClientRect();
    if (!ecran(rb) || cache(b)) continue;
    const icones = [...b.querySelectorAll("svg,img")].filter((i) => { const r = i.getBoundingClientRect(); return r.width > 4 && r.width < 60 && css(i).position !== "absolute" && !cache(i); });
    for (const i of icones) {
      const r = i.getBoundingClientRect();
      const d = Math.max(r.right - rb.right, rb.left - r.left, r.bottom - rb.bottom, rb.top - r.top);
      if (d > 2 && css(b).overflow === "visible" && css(b).display !== "inline") dit("ICONE-SORT", b, `de ${Math.round(d)} px`);
    }
    if (icones.length === 1 && !b.innerText?.trim() && boite(css(b)) && rb.width < 90 && css(b).overflow === "visible") {
      const r = icones[0].getBoundingClientRect();
      const dx = r.left + r.width / 2 - rb.left - rb.width / 2, dy = r.top + r.height / 2 - rb.top - rb.height / 2;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) dit("DECENTREE", b, `${dx.toFixed(1)}, ${dy.toFixed(1)}`);
    }
  }

  /* 3. Boutons recouverts. En haut de page tout doit etre libre ; plus bas, le
     contenu passe normalement sous les barres : seuls comptent les elements
     fixes entre eux. */
  const fixe = (el) => { for (let p = el; p && p !== document.body; p = p.parentElement) if (/fixed|sticky/.test(css(p).position)) return p; return null; };
  const couche = [...document.querySelectorAll(".as-sheet-root[data-open], [role=dialog]:not([aria-hidden=true]), [role=alertdialog]")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 20 && r.height > 20 && css(e).visibility !== "hidden"; }).pop();
  for (const b of actifs) {
    const r = b.getBoundingClientRect();
    if (!ecran(r) || cache(b) || css(b).pointerEvents === "none" || b.disabled) continue;
    if (couche && !couche.contains(b)) continue;
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (x < 1 || x > vw - 1 || y < 1 || y > vh - 1) continue;
    const e = document.elementFromPoint(x, y);
    // Hors de la bande qui defile (jours, puces) : pas recouvert, juste plus loin.
    let loin = false;
    for (let p = b.parentElement; p && p !== document.body && !loin; p = p.parentElement) {
      if (!/auto|scroll|hidden|clip/.test(css(p).overflowX + css(p).overflowY)) continue;
      const q = p.getBoundingClientRect();
      loin = x < q.left || x > q.right || y < q.top || y > q.bottom;
    }
    if (loin) continue;
    if (!e || b.contains(e) || e.contains(b) || e.closest("label")?.contains(b)) continue;
    const fb = fixe(b), fe = fixe(e);
    if (fe && fe !== fb && !fb && (!premier || y > vh * 0.6)) continue; // passe sous une barre
    if (fe?.classList.contains("as-tabbar") && fb && css(fb).position === "sticky") continue; // pas encore colle
    if (fe && +css(fe).zIndex > 1e8) continue; // notification de badge, cinq secondes
    dit("RECOUVERT", b, `par ${nom(e).slice(0, 60)}`);
  }

  return vus;
};

if (process.argv[1]?.endsWith("mobile-boites.mjs")) {
const [base, dossier, ...chemins] = process.argv.slice(2);
if (!chemins.length) { console.error("usage : mobile-boites.mjs <base> <dossier> <chemin...>"); process.exit(2); }
const W = Number(process.env.W || 390), H = Number(process.env.H || 844);
const ENCOCHE = Number(process.env.ENCOCHE ?? 59), ECRANS = Number(process.env.ECRANS || 4);
const deja = new Set();
mkdirSync(dossier, { recursive: true });
const tel = await telephone({ w: W, h: H, encoche: ENCOCHE });
await tel.va(base + "/en/about");
const stock = { "aniscroll:lang": process.env.LANGUE || "fr", ...(process.env.STOCKAGE ? JSON.parse(readFileSync(process.env.STOCKAGE, "utf8")) : {}) };
await tel.lis(`Object.entries(${JSON.stringify(stock)}).forEach(([k,v])=>localStorage.setItem(k,typeof v==="string"?v:JSON.stringify(v)))`);
await tel.cdp("Page.addScriptToEvaluateOnNewDocument", { source: `addEventListener("DOMContentLoaded",()=>{const s=document.createElement("style");s.textContent=".ip-toast-anchor{visibility:hidden!important}";document.head.append(s)})` });
let total = 0;
const rapport = {};
for (const c of chemins) {
  await tel.va(base + c);
  if (process.env.JS) { await tel.lis(process.env.JS).catch((e) => console.log("  JS :", e.message)); await dors(Number(process.env.JS_MS || 900)); }
  const slug = (c + (process.env.NOM ? "_" + process.env.NOM : "")).replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "");
  const ici = [];
  for (let i = 0; i < ECRANS; i++) {
    if (i) {
      const bouge = await tel.lis(`(()=>{const y=scrollY;scrollTo(0,y+innerHeight-190);return scrollY-y})()`);
      if (bouge < 20) break;
      await dors(450);
    }
    ici.push(...(await tel.lis(`(${releve})(${i === 0})`)));
    await tel.photo(join(dossier, `${slug}-${i + 1}.png`));
  }
  const neufs = [...new Set(ici)];
  rapport[c] = neufs;
  const affiche = neufs.filter((x) => !deja.has(x));
  neufs.forEach((x) => deja.add(x));
  total += affiche.length;
  console.log(`${affiche.length ? "✗" : "✓"} ${c}${affiche.map((x) => "\n    " + x).join("")}`);
}
writeFileSync(join(dossier, "boites.json"), JSON.stringify(rapport, null, 1));
await tel.ferme();
process.exit(total ? 1 : 0);
}
