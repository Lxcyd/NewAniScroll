/**
 * Deux vrais onglets, et la liste d'episodes qui ne vient pas. Serveur LOCAL, meme env que comptes.mjs :
 *   BASE=http://localhost:3124 npx tsx tools/browser-check/onglets.mjs
 */
import { createClient } from "@libsql/client";
import { dors, telephone } from "./telephone.mjs";

const BASE = process.env.BASE || "http://localhost:3124";
const { TURSO_USERS_URL } = process.env;
if (!/^http:\/\/localhost/.test(BASE) || !TURSO_USERS_URL?.startsWith("file:")) throw new Error("banc local seulement");
let ko = 0;
const v = (quoi, ok, detail = "") => { if (!ok) ko++; console.log(`${ok ? "✓" : "✗"} ${quoi}${ok ? "" : "  → " + JSON.stringify(detail)}`); };

async function session() {
  const { hashPassword } = await import("../../lib/auth/password.ts");
  const u = createClient({ url: TURSO_USERS_URL });
  await fetch(`${BASE}/api/v2/account/forgot-password`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "personne@banc.test" }) });
  await u.execute({ sql: "INSERT OR REPLACE INTO users (id,tag,username,username_lower,email,email_lower,email_verified_at,password_hash,created_at,last_seen_at) VALUES ('onglet-1','777011','Onglet','onglet','onglet@banc.test','onglet@banc.test',1,?,?,?)", args: [await hashPassword("un-bon-mot-de-passe"), Date.now(), Date.now()] });
  const t = await telephone({ pc: true, w: 1280, h: 800, args: ["--disable-popup-blocking"] });
  await t.va(BASE + "/en/about");
  // Le second onglet, ouvert et pilote par le premier (meme origine).
  await t.lis(`(window.b=window.open(${JSON.stringify(BASE + "/en/contact")},"_blank"),1)`);
  await dors(6000);
  const lues = () => t.lis(`window.b.performance.getEntriesByType("resource").filter(e=>e.name.includes("/api/auth/session")).length`);
  const qui = (w) => t.lis(`(async()=>{for(const k in ${w}.document.querySelector("#__next")??{});const s=${w}.localStorage.getItem("aniscroll:ici:session");return s})()`);
  const avant = await lues();
  for (const p of ["/en/dmca", "/en/about", "/en/sources"]) await t.lis(`(async()=>{const f=document.createElement("iframe");f.src=${JSON.stringify(BASE + p)};document.body.append(f);await new Promise(r=>f.onload=r);await new Promise(r=>setTimeout(r,1500));f.remove()})()`);
  v("trois pages ouvertes : l'autre onglet ne relit pas sa session", (await lues()) === avant, [avant, await lues()]);

  const vide = await qui("window");
  await t.lis(`(async()=>{const c=(await(await fetch("/api/auth/csrf")).json()).csrfToken;await fetch("/api/auth/callback/aniscroll",{method:"POST",body:new URLSearchParams({csrfToken:c,identifier:"onglet@banc.test",password:"un-bon-mot-de-passe",json:"true"})});const f=document.createElement("iframe");f.src="/en/dmca";document.body.append(f);await new Promise(r=>f.onload=r);await new Promise(r=>setTimeout(r,2500));f.remove()})()`);
  await dors(1500);
  v("connexion : l'empreinte change et l'autre onglet relit", (await qui("window")) !== vide && (await lues()) > avant, [vide, await qui("window"), avant, await lues()]);
  const connecte = `[...window.b.document.querySelectorAll("a,button,img")].some(e=>/Onglet/.test((e.getAttribute("aria-label")||"")+(e.alt||"")+(e.href||"")+e.textContent))`;
  const navConnectee = await t.lis(connecte);
  const n = await lues();
  await t.lis(`(async()=>{const c=(await(await fetch("/api/auth/csrf")).json()).csrfToken;await fetch("/api/auth/signout",{method:"POST",body:new URLSearchParams({csrfToken:c,json:"true"})});localStorage.setItem("nextauth.message",JSON.stringify({event:"session",data:{trigger:"signout"},timestamp:Date.now()}))})()`);
  await dors(2500);
  v("deconnexion : l'autre onglet relit et ne montre plus le compte", (await lues()) > n && !(await t.lis(connecte)), [navConnectee, n, await lues()]);
  v("aucune exception", !t.erreurs.length, t.erreurs);
  await t.ferme();
}

async function liste(options, nom) {
  const t = await telephone(options);
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: `window.__ko=true;window.__n=0;const f=window.fetch;window.fetch=async(...a)=>{if(/\\/api\\/v2\\/episode\\//.test(String(a[0]&&a[0].url||a[0]))){window.__n++;if(window.__ko)return new Response("{}",{status:500})}return f(...a)}` });
  await t.va(`${BASE}/en/anime/watch/154587/watch?id=megaplay-154587-2&num=2`);
  const bouton = `[...document.querySelectorAll("[data-eplist] button")].find(b=>/Retry|Try again|Réessayer/i.test(b.textContent))`;
  v(`${nom} : la panne est dite`, await t.attends(bouton, 12000));
  await dors(5000);
  v(`${nom} : deux demandes, pas plus`, (await t.lis("window.__n")) === 2, await t.lis("window.__n"));
  await t.lis(`(window.__ko=false,${bouton}.click(),1)`);
  v(`${nom} : « Reessayer » ramene la liste`, await t.attends(`document.querySelectorAll("[data-eplist] > *").length>5`, 12000), await t.lis(`document.querySelector("[data-eplist]").innerText.slice(0,120)`));
  v(`${nom} : aucune exception`, !t.erreurs.length, t.erreurs);
  await t.ferme();
}
await Promise.all([session(), liste({ pc: true, w: 1280, h: 800 }, "PC"), liste({}, "telephone")]);
console.log(ko ? `${ko} rate(s)` : "tout passe");
process.exit(ko ? 1 : 0);
