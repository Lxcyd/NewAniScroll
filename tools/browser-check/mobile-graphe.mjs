/**
 * Le graphe des relations en plein ecran, processeur ralenti x4 : fluidite du
 * deplacement, nombre de cartes montees, rotation.
 *   node tools/browser-check/mobile-graphe.mjs <base> <dossier> [ids…]
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { telephone, zones, dors } from "./telephone.mjs";
const [base, dossier, ...ids] = process.argv.slice(2);
if (!dossier) { console.error("usage : mobile-graphe.mjs <base> <dossier> [ids…]"); process.exit(2); }
mkdirSync(dossier, { recursive: true });
let ko = 0;
for (const id of ids.length ? ids : ["21", "154587"]) {
  const t = await telephone({ w: 390, h: 844, encoche: 59 });
  await t.va(`${base}/en/anime/${id}`);
  await t.attends("document.querySelector('.as-graph-embed')", 25000);
  await dors(3000);
  await t.lis("(document.querySelector('.as-graph-embed').scrollIntoView({block:'center',behavior:'instant'}),0)");
  await dors(3500);
  await t.touche("(document.querySelector('.as-graph-controls [data-plein]'))");
  if (!(await t.attends("typeof history.state?.__asLayer==='number'", 4000))) { console.log("✗", id, "le plein ecran ne s'ouvre pas"); ko++; await t.ferme(); continue; }
  await dors(2000);
  await t.photo(join(dossier, `graphe-${id}-1.png`));
  await t.cdp("Emulation.setCPUThrottlingRate", { rate: 4 });
  const m = t.lis(`new Promise(fin=>{const f=[],l=[];const po=new PerformanceObserver(x=>x.getEntries().forEach(e=>l.push(Math.round(e.duration))));po.observe({entryTypes:['longtask']});let p=0;window.__stop=false;const g=n=>{if(p)f.push(n-p);p=n;if(!window.__stop)return requestAnimationFrame(g);f.sort((a,b)=>a-b);fin({p95:+f[f.length*.95|0].toFixed(1),pire:Math.round(f.at(-1)),taches:l.length,max:Math.max(0,...l),dom:document.querySelectorAll('*').length})};requestAnimationFrame(g)})`);
  for (const [a, b, c, d] of [[300, 500, 80, 420], [300, 420, 80, 520], [200, 640, 200, 220], [80, 300, 320, 560], [200, 220, 210, 640]]) { await t.glisse(a, b, c, d, 180, 0, 11); await dors(450); }
  await t.lis("(window.__stop=true,0)");
  const r = await m;
  await t.cdp("Emulation.setCPUThrottlingRate", { rate: 1 });
  await dors(900);
  await t.photo(join(dossier, `graphe-${id}-2.png`));
  for (const [w, h] of [[844, 390], [390, 844]]) {
    await t.cdp("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile: true, screenWidth: w, screenHeight: h, screenOrientation: w > h ? { type: "landscapePrimary", angle: 90 } : { type: "portraitPrimary", angle: 0 } });
    await t.cdp("Emulation.setSafeAreaInsetsOverride", { insets: zones(59, w, h) });
    await dors(1400);
    await t.photo(join(dossier, `graphe-${id}-${w > h ? "couche" : "retour"}.png`));
  }
  const bon = r.p95 <= 17.5 && r.max <= 100 && !t.erreurs.length;
  if (!bon) ko++;
  console.log(bon ? "✓" : "✗", id, JSON.stringify(r), t.erreurs[0] ?? "");
  await t.ferme();
}
process.exit(ko ? 1 : 0);
