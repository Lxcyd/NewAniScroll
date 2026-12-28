/**
 * Appuie sur chaque bouton de chaque page et capture tout panneau qui s'ouvre :
 * aucun ne depend d'une liste ecrite a la main. Meme releve que mobile-boites.
 *
 *   node tools/browser-check/mobile-panneaux.mjs <base> <dossier> <chemin...>
 *   ENCOCHE=59  LANGUE=fr  STOCKAGE=f  MAX=40 (boutons par page)  SAUF=regex (boutons a ignorer)  BARRE=1 (barre du site aussi)
 *
 * Base LOCALE seulement : il appuie vraiment sur tout.
 */
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { telephone, dors } from "./telephone.mjs";
import { releve } from "./mobile-boites.mjs";

const [base, dossier, ...chemins] = process.argv.slice(2);
if (!/localhost|127\.0\.0\.1/.test(base || "") || !chemins.length) { console.error("usage : mobile-panneaux.mjs http://localhost:PORT <dossier> <chemin...>"); process.exit(2); }
const MAX = Number(process.env.MAX || 40);
mkdirSync(dossier, { recursive: true });
const tel = await telephone({ w: Number(process.env.W || 390), h: Number(process.env.H || 844), encoche: Number(process.env.ENCOCHE ?? 59) });
await tel.va(base + "/en/about");
const stock = { "aniscroll:lang": process.env.LANGUE || "fr", ...(process.env.STOCKAGE ? JSON.parse(readFileSync(process.env.STOCKAGE, "utf8")) : {}) };
await tel.lis(`Object.entries(${JSON.stringify(stock)}).forEach(([k,v])=>localStorage.setItem(k,typeof v==="string"?v:JSON.stringify(v)))`);
await tel.cdp("Page.addScriptToEvaluateOnNewDocument", { source: `addEventListener("DOMContentLoaded",()=>{const s=document.createElement("style");s.textContent=".ip-toast-anchor{visibility:hidden!important}";document.head.append(s)})` });

const OUVERTS = `[...document.querySelectorAll('.as-sheet-root[data-open],[role=dialog],[role=alertdialog],[role=menu],.as-viewer')].filter(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>20&&r.height>20&&s.visibility!=="hidden"&&r.top<innerHeight&&r.bottom>0&&!e.closest(".as-ach-blur")})`;
const cle = `(b=>((b.getAttribute("aria-label")||b.title||b.innerText||String(b.className)).trim().replace(/\\s+/g," ").replace(/\\d+/g,"#").slice(0,40)))`;
const BOUTONS = `[...document.querySelectorAll('button,[role=button],[role=tab]')].filter(b=>b.offsetWidth&&b.checkVisibility({visibilityProperty:true,opacityProperty:true})&&!b.disabled&&!b.closest('.as-tabbar li:not(:last-child)')${process.env.BARRE ? "" : "&&!b.closest('.as-navbar')"})`;
const SAUF = process.env.SAUF ? new RegExp(process.env.SAUF, "i") : null;
const vus = new Set(), deja = new Set();
let total = 0;
for (const c of chemins) {
  await tel.va(base + c);
  await dors(1200);
  const listeCles = () => tel.lis(`[...new Set(${BOUTONS}.map(${cle}))]`);
  const file = (await listeCles()).filter((k) => !vus.has(k)).slice(0, MAX);
  console.log(`· ${c} : ${file.length} boutons`);
  for (const k of file) {
    vus.add(k);
    if (SAUF?.test(k)) continue;
    const cible = `(${BOUTONS}.find(b=>${cle}(b)===${JSON.stringify(k)}))`;
    if (!(await tel.lis(`(()=>{const b=${cible};if(!b)return false;b.scrollIntoView({block:"center"});return true})()`))) continue;
    await dors(120);
    const avant = await tel.lis(`${OUVERTS}.length`);
    try { await tel.touche(cible); } catch { continue; }
    await dors(750);
    const ici = await tel.lis("location.pathname+location.search");
    const apres = await tel.lis(`${OUVERTS}.length`);
    if (apres > avant) {
      const nom = `${c.replace(/[^a-z0-9]+/gi, "_").slice(3, 22)}-${k.normalize("NFD").replace(/[^a-z0-9]+/gi, "_").slice(0, 28)}`;
      await tel.photo(join(dossier, `${nom}.png`));
      const d = [...new Set(await tel.lis(`(${releve})(true)`))].filter((x) => !deja.has(x));
      d.forEach((x) => deja.add(x));
      total += d.length;
      console.log(`${d.length ? "✗" : "✓"} ${k}${d.map((x) => "\n    " + x).join("")}`);
      await tel.cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
      await tel.cdp("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
      await dors(450);
      if ((await tel.lis(`${OUVERTS}.length`)) > avant) await tel.va(base + c);
    } else if (ici.split("?")[0].replace(/^\/fr/, "/en") !== c.split(/[#?]/)[0]) await tel.va(base + c);
    // Un onglet ou un depli a pu montrer d'autres boutons : ils rejoignent la file.
    else for (const n of await listeCles()) if (!vus.has(n) && !file.includes(n) && file.length < MAX) file.push(n);
  }
}
await tel.ferme();
process.exit(total ? 1 : 0);
