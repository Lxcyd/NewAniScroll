/**
 * TOUTES LES PAGES, et ce qui y casse : exceptions, erreurs de console, requetes du site en echec,
 * chargements qui ne finissent pas. Serveur LOCAL, bases `file:` (meme env que comptes.mjs).
 *   BASE=http://localhost:3124 npx tsx tools/browser-check/parcours-erreurs.mjs [invite|compte|panne|horsligne]
 * `panne` : toutes les routes /api repondent 500. `horsligne` : le reseau tombe sur une page ouverte.
 */
import { createClient } from "@libsql/client";
import jwt from "next-auth/jwt";
import { dors, telephone } from "./telephone.mjs";

const BASE = process.env.BASE || "http://localhost:3124";
const { NEXTAUTH_SECRET, TURSO_USERS_URL } = process.env;
if (!/^http:\/\/localhost/.test(BASE) || !TURSO_USERS_URL?.startsWith("file:")) throw new Error("banc local seulement");
const PAGES = ["/en", "/en/anime/154587", "/en/anime/watch/154587/watch?id=megaplay-154587-2&num=2", "/en/anime/popular", "/en/anime/trending", "/en/anime/recent", "/en/anime/recently-watched", "/en/search/anime", "/en/schedule", "/en/discover", "/en/playlists", "/en/playlist/studio-ghibli", "/en/profile/me", "/en/settings", "/en/manga/30002", "/en/about", "/en/contact", "/en/dmca", "/en/sources", "/en/removed", "/en/auth/anilist", "/reset-password", "/en/nexiste-pas", "/en/anime/999999999", "/en/anime/abc"];
const vus = process.argv[2] ? [process.argv[2]] : ["invite", "compte", "panne", "horsligne"];

const u = createClient({ url: TURSO_USERS_URL });
await fetch(`${BASE}/api/v2/account/forgot-password`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "personne@banc.test" }) });
await u.execute({ sql: "INSERT OR IGNORE INTO users (id,tag,username,username_lower,email,email_lower,email_verified_at,created_at,last_seen_at) VALUES ('cpt-p','777009','Parcours','parcours','p@banc.test','p@banc.test',1,?,?)", args: [Date.now(), Date.now()] });
const jeton = await jwt.encode({ secret: NEXTAUTH_SECRET, token: { uid: "cpt-p", tag: "777009", username: "Parcours", sv: 0, role: "user" } });

async function parcours(mode, pages) {
  const t = await telephone(mode === "compte" ? {} : { pc: true, w: 1280, h: 800 });
  const console_ = [], mauvaises = [];
  await t.cdp("Log.enable");
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: `(()=>{window.__e=[];const o=console.error;console.error=(...a)=>{window.__e.push(a.map(x=>x&&x.stack||String(x)).join(" ").slice(0,260));o(...a)};window.__r=[];const f=window.fetch;window.fetch=async(...a)=>{const u=String(a[0]&&a[0].url||a[0]);${mode === "panne" ? `if(/\\/api\\/v2\\//.test(u))return new Response('{"error":"panne"}',{status:500,headers:{"content-type":"application/json"}});` : ""}const r=await f(...a);if(r.status>=400&&(u.startsWith("/")||u.startsWith(location.origin)))window.__r.push(r.status+" "+u.replace(location.origin,"").slice(0,110));return r}})()` });
  if (mode === "compte") await t.cdp("Network.setCookie", { url: BASE, name: "next-auth.session-token", value: jeton, httpOnly: true });
  if (mode === "compte" || mode === "panne") await t.cdp("Emulation.setLocaleOverride", { locale: "fr-FR" });
  for (const p of pages) {
    t.erreurs.length = t.rates.length = 0;
    if (mode === "horsligne") {
      await t.va(BASE + "/en");
      await dors(2500);
      await t.cdp("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
      await t.lis(`window.next.router.push(${JSON.stringify(p)}).catch(()=>{}),1`);
    } else await t.va(BASE + p);
    await dors(mode === "horsligne" ? 5000 : 6000);
    const r = await t.lis(`JSON.stringify({e:window.__e||[],r:window.__r||[],ou:location.pathname,texte:document.body.innerText.trim().length,attend:[...document.querySelectorAll('[class*="skeleton" i],.animate-pulse,.animate-spin,[aria-busy="true"]')].filter(x=>{const b=x.getBoundingClientRect();return b.width>8&&b.height>8&&b.top<innerHeight&&b.bottom>0&&getComputedStyle(x).visibility!=="hidden"&&x.checkVisibility({opacityProperty:true})}).length})`).then(JSON.parse).catch((e) => ({ e: [String(e)], r: [], attend: 0, texte: 0 }));
    const lignes = [...new Set([...t.erreurs.map((x) => "EXCEPTION " + x.split("\n").slice(0, 3).join(" | ")), ...r.e.map((x) => "console " + x.replace(/\s+/g, " ")), ...(mode === "panne" ? [] : r.r.map((x) => "requete " + x))])];
    if (r.attend) lignes.push(`ATTEND encore apres 6 s : ${r.attend} element(s)`);
    if (r.texte < 40) lignes.push(`PAGE VIDE (${r.texte} caracteres) ${r.ou}`);
    if (lignes.length) console_.push(`${mode} ${p}\n    ${lignes.slice(0, 9).join("\n    ")}`);
    if (mode === "horsligne") await t.cdp("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  }
  await t.ferme();
  return console_;
}
const tiers = (l, n) => Array.from({ length: n }, (_, i) => l.filter((_, k) => k % n === i));
for (const mode of vus) {
  const liste = mode === "horsligne" ? ["/en/anime/154587", "/en/playlists", "/en/discover", "/en/settings"] : PAGES;
  const res = (await Promise.all(tiers(liste, 3).map((l) => parcours(mode, l)))).flat();
  console.log(`== ${mode} : ${liste.length} pages, ${res.length} avec une remarque\n${res.join("\n")}`);
}
process.exit(0);
