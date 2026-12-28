/**
 * Banc de la langue choisie sur la fiche (lib/prefs/animeLangPref), de l'ouverture du panneau PC
 * et du haut de la banniere sous l'encoche, contre un serveur LOCAL :
 *   BASE=http://localhost:3124 node tools/browser-check/fiche-langues.mjs [dossier des photos]
 * La base du catalogue doit etre un `file:` ou 16498 a une VF entiere, 154587 une VF jusqu'au 10
 * et 21459 aucune. `SEUL=vf|panneau|banniere`.
 */
import { join } from "node:path";
import { dors, telephone } from "./telephone.mjs";

const BASE = process.env.BASE || "http://localhost:3124";
const photos = process.argv[2];
let ko = 0;
const v = (quoi, ok, detail = "") => { if (!ok) ko++; console.log(`${ok ? "✓" : "✗"} ${quoi}${ok || detail === "" ? "" : "  → " + JSON.stringify(detail)}`); };
const ouvre = async (o, ordre = ["vo", "vf", "multi"]) => {
  const t = await telephone(o);
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: `try{localStorage.setItem('aniscroll:lang','fr');localStorage.setItem('lang_pref_order','${JSON.stringify(ordre)}')}catch{}` });
  return t;
};
const parties = {
  async vf() {
    const un = async (pc) => {
      const q = pc ? "pc" : "tel";
      const t = await ouvre(pc ? { w: 1440, h: 900, pc } : {});
      const episodes = async () => {
        await t.attends("[...document.querySelectorAll('button')].find(b=>/^[ÉE]pisodes/i.test(b.innerText.trim()))", 20000);
        if (photos) await t.photo(join(photos, `${q}-avant-episodes.png`));
        await t.lis("[...document.querySelectorAll('button')].find(b=>/^[ÉE]pisodes/i.test(b.innerText.trim())).click()");
        await t.attends("document.querySelector('.as-ep-meta')", 15000);
        await dors(700);
      };
      /* La premiere page d'embed demandee : `embed-vf3`, `embed-vo20` (semence de la base). */
      const ouvert = async (id, ep, avant = "") => {
        await t.lis(`(()=>{sessionStorage.clear();for(const k of ['aniscroll:animeHost','aniscroll:animeServer','aniscroll:earlyPick'])localStorage.removeItem(k);${avant}})()`);
        t.requetes.length = 0;
        await t.va(`${BASE}/en/anime/watch/${id}/x?num=${ep}`);
        for (let i = 0; i < 60 && !t.requetes.some((u) => /ansembed\.net\/embed/.test(u)); i++) await dors(100);
        return /embed-(\w+)\.html/.exec(t.requetes.find((u) => /ansembed\.net\/embed/.test(u)) || "")?.[1];
      };
      const vo = "localStorage.setItem('aniscroll:animeHost',JSON.stringify({154587:{s:'animesama-ansembed-vo',at:Date.now()}}));localStorage.setItem('aniscroll:animeServer','{\"154587\":\"animesama-ansembed-vo\"}');";
      try {
        await t.va(`${BASE}/en/anime/154587`);
        await episodes();
        await t.attends("document.querySelectorAll('.as-ep-meta').length>2", 8000);
        const metas = await t.lis("[...document.querySelectorAll('.as-ep-meta')].map(e=>e.innerText.replace(/\\s+/g,' '))");
        v(`${q} : partiel : « duree, VOSTFR ou VF, date » dans la langue choisie`, metas.length > 2 && metas.slice(0, 3).every((m) => /^\d+ min\s+(VOSTFR|VF)\b/.test(m.replace(/\n/g, " ")) && !/\+/.test(m)), metas.slice(0, 3));
        v(`${q} : la bascule est la, sur VOSTFR`, (await t.lis("document.querySelector('.as-langue [aria-pressed=true]')?.innerText")) === "VOSTFR");
        if (photos) await t.photo(join(photos, `${q}-langue-sub.png`));
        await t.lis("document.querySelector('[data-langue=vf]').click()");
        await dors(500);
        v(`${q} : VF choisie et retenue`, (await t.lis("JSON.parse(localStorage.getItem('aniscroll:animeLang'))['154587']")) === "vf" && (await t.lis("document.querySelector('.as-langue [aria-pressed=true]').innerText")) === "VF");
        if (photos) await t.photo(join(photos, `${q}-langue-vf.png`));
        const texte = await t.lis("document.body.innerText");
        await t.va(`${BASE}/en/anime/154587`);
        await dors(2500);
        v(`${q} : details « VOSTFR, VF »`, /VOSTFR, VF/.test(await t.lis("document.body.innerText")), texte.length);
        const vus = [await ouvert(154587, 3), await ouvert(154587, 3, vo), await ouvert(154587, 20)];
        // Vide : un autre lecteur VF (voiranime, frembed) a repondu le premier.
        v(`${q} : la VF s'ouvre, meme avec un lecteur VO en memoire ; episode sans VF : VOSTFR`, vus[0] && (vus[0] === vus[1] || !vus[1]) && vus[2] && (!/^v[of]\d/.test(vus[0]) || vus.join() === "vf3,vf3,vo20"), vus);
        const sub = await ouvert(154587, 3, "localStorage.setItem('aniscroll:animeLang','{\\\"154587\\\":\\\"vo\\\"}');localStorage.setItem('aniscroll:animeHost',JSON.stringify({154587:{s:'animesama-ansembed',at:Date.now()}}))".replaceAll('\\"', '"'));
        v(`${q} : VOSTFR choisie, une VF en memoire : VOSTFR`, sub && sub !== vus[0] && (!/^v[of]\d/.test(sub) || sub === "vo3"), sub);
        await t.va(`${BASE}/en/anime/21459`);
        await episodes();
        v(`${q} : sans VF, ni bascule ni « VF »`, !(await t.lis("!!document.querySelector('.as-langue')")) && !/VF/.test(await t.lis("document.querySelector('.as-ep-meta').innerText")));
        v(`${q} : aucune exception`, !t.erreurs.filter((x) => !/AbortError|Loading chunk|error #(418|425|423)/.test(x)).length, t.erreurs.slice(0, 2));
      } finally { await t.ferme(); }
    };
    await Promise.all([un(true), un(false)]);
  },
  async panneau() {
    const t = await ouvre({ w: 1440, h: 900, pc: true });
    try {
      await t.va(`${BASE}/en/anime/16498`);
      await dors(1500);
      const film = (ms) => t.lis(`new Promise(ok=>{const l=[],t0=performance.now();const q=s=>document.querySelector(s);const f=()=>{const p=q('.as-panneau').getBoundingClientRect(),n=q('.as-nav-search')?.getBoundingClientRect(),o=q('.as-nav-loupe')?.getBoundingClientRect(),c=[...document.querySelectorAll('.as-panneau [data-ligne]')].map(e=>+getComputedStyle(e).opacity);l.push({t:Math.round(performance.now()-t0),p:Math.round(p.left),s:n&&[Math.round(n.left),Math.round(n.width)],l:o&&Math.round(o.width),c:c[0]});performance.now()-t0<${ms}?requestAnimationFrame(f):ok(l)};document.querySelector('[data-cloche-pc]').click();f()})`);
      const x0 = await t.lis("(r=>innerWidth-r.right)(document.querySelector('.as-fiche-chrome').getBoundingClientRect())");
      const dit = (l) => l.filter((_, i) => i % 4 === 0).map((x) => `${x.t}:${x.p}/${x.s}/${x.l}`).join("  ");
      const a = await film(700);
      console.log("  ouvre", dit(a));
      const mi = a.filter((x) => x.p > 965 && x.p < 1435);
      v("panneau : l'ouverture se voit (au moins 250 ms de trajet)", mi.length > 6 && mi.at(-1).t - mi[0].t > 250, mi.length);
      const x1 = await t.lis("(r=>document.body.getBoundingClientRect().right-r.right)(document.querySelector('.as-fiche-chrome').getBoundingClientRect())");
      v("croix de la fiche : meme ecart au bord", Math.abs(x0 - x1) < 1, [x0, x1]);
      if (photos) await t.photo(join(photos, "pc-panneau-fiche.png"));
      const b = await film(700);
      console.log("  ferme", dit(b));
    } finally { await t.ferme(); }
  },
  async banniere() {
    await Promise.all([0, 59].map(async (encoche) => {
      const t = await ouvre({ encoche });
      const lis = () => t.lis("(e=>{const r=e.getBoundingClientRect(),i=e.querySelector('img');return{haut:r.top,h:r.height,l:r.width,nat:i&&[i.naturalWidth,i.naturalHeight],scroll:scrollY}})([...document.querySelectorAll('.as-fiche-banniere')].pop())");
      try {
        await t.va(`${BASE}/en/anime/16498`);
        await dors(1500);
        console.log(`  encoche ${encoche}, lien direct`, JSON.stringify(await lis()));
        if (photos) await t.photo(join(photos, `banniere-${encoche}-lien.png`));
        await t.va(`${BASE}/en`);
        await dors(1500);
        await t.lis("document.querySelector('a[href*=\"/en/anime/\"]:not([href*=watch])')?.scrollIntoView({block:'center'})");
        await dors(500);
        await t.touche("a[href*=\"/en/anime/\"]:not([href*=watch])");
        await t.attends("document.querySelector('.as-fiche-banniere')", 15000);
        await dors(2500);
        console.log(`  encoche ${encoche}, clic`, JSON.stringify(await lis()));
        if (photos) await t.photo(join(photos, `banniere-${encoche}-clic.png`));
      } finally { await t.ferme(); }
    }));
  },
};
for (const p of process.env.SEUL ? process.env.SEUL.split(",") : Object.keys(parties)) { console.log(`── ${p}`); await parties[p](); }
console.log(ko ? `${ko} probleme(s)` : "tout passe");
process.exit(ko ? 1 : 0);
