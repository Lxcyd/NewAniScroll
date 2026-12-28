/**
 * « Les fenetres du PC n'ont pas bouge » : ouvre a la souris chaque fenetre passee
 * par le kit mobile, sur la reference et sur la branche, et photographie les deux.
 *
 *   node tools/browser-check/pc-fenetres.mjs <ref-base> <test-base> <dossier>
 *
 * Comparaison par compare-captures.mjs, dossiers <dossier>/ref et <dossier>/test.
 */
import { mkdirSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { telephone, dors } from "./telephone.mjs";

const [ref, test, dossier] = process.argv.slice(2);
const parTexte = (re, dans = "button") => `([...document.querySelectorAll(${JSON.stringify(dans)})].find(e=>${re}.test(e.innerText+' '+(e.getAttribute('aria-label')||'')+' '+(e.title||''))&&e.getBoundingClientRect().width))`;
/** nom -> [page, elements a cliquer dans l'ordre] ; « ctrl+s », ou « survol » = le menu de l'avatar. */
const FENETRES = {
  notifications: ["/en/settings", [parTexte("/notifications/i", "header button, nav button, .as-navbar button")]],
  signalement: ["/en/settings", ["survol", "(document.querySelector('[data-signaler]'))"]],
  nouveautes: ["/en/settings", ["survol", "(document.querySelector('[data-nouveautes]'))"]],
  recherche: ["/en/settings", ["ctrl+s"]],
  langue: ["/en/settings", [parTexte("/^(change|edit|set)/i")]],
  editeur: ["/en/anime/154587", [parTexte("/add to list/i")]],
};
const ko = [];
const serie = async (base, out) => {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const t = await telephone({ w: 1440, h: 900, pc: true });
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: "document.addEventListener('DOMContentLoaded',()=>{const s=document.createElement('style');s.textContent='*{caret-color:transparent!important}';document.head.append(s)})" });
  for (const [nom, [page, gestes]] of Object.entries(FENETRES)) {
    try {
      await t.va(base + page);
      await dors(1500);
      for (const g of gestes) {
        if (g === "ctrl+s") for (const type of ["rawKeyDown", "keyUp"]) await t.cdp("Input.dispatchKeyEvent", { type, modifiers: 2, key: "s", code: "KeyS", windowsVirtualKeyCode: 83 });
        else if (g === "survol") { // le menu de l'avatar
          await t.attends("document.querySelector('.as-menu-compte')", 15000);
          const p = await t.ou("(document.querySelector('.as-menu-compte').parentElement)");
          await t.cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x: p.x, y: p.y });
          await dors(500);
          continue;
        } else {
          await t.attends(g, 15000);
          await t.lis(`${g}.scrollIntoView({block:'center'})`);
          await dors(300);
          const p = await t.ou(g);
          if (!p) throw new Error("introuvable");
          for (const type of ["mousePressed", "mouseReleased"]) await t.cdp("Input.dispatchMouseEvent", { type, x: p.x, y: p.y, button: "left", clickCount: 1 });
          await t.cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x: 2, y: 898 });
        }
        await dors(3500);
      }
      if (await t.lis("!!document.querySelector('.as-sheet')")) throw new Error("panneau mobile sur PC");
      await t.photo(join(out, nom + ".png"));
    } catch (e) { ko.push(`${base} ${nom} : ${e.message}`); }
  }
  await t.ferme();
};
await Promise.all([serie(ref, join(dossier, "ref")), serie(test, join(dossier, "test"))]);
const ici = dirname(fileURLToPath(import.meta.url));
console.log(spawnSync(process.execPath, [join(ici, "compare-captures.mjs"), join(dossier, "ref"), join(dossier, "test"), join(dossier, "diff")], { encoding: "utf8" }).stdout);
if (ko.length) console.log("NON OUVERTES :\n" + ko.join("\n"));
process.exit(ko.length ? 1 : 0);
