// Usage : npx tsx tools/checks/check-copie-profil.ts
// Son profil garde sur le telephone (lib/profile/copieProfil.ts, warmAnimeData.ts) : jamais
// pour un autre compte, rien apres une deconnexion, rien d'une autre forme de donnees.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

/* La copie survit aux mises a jour du site : si la forme des donnees change, FORME doit
   changer aussi. Un simple ajout que la page sait ignorer s'il manque : l'empreinte seule. */
const ATTENDU = { forme: 1, empreinte: "0b251688f9b2" };
function empreinte() {
  const page = readFileSync("pages/en/profile/[user].tsx", "utf8").replace(/\r/g, "");
  const props = page.match(/^type Props = \{[\s\S]*?^\};/m)?.[0];
  assert.ok(props, "type Props introuvable dans pages/en/profile/[user].tsx");
  const nu = [props, ...["types", "packEntries"].map((f) => readFileSync(`lib/profile/${f}.ts`, "utf8"))].join("\n").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "").replace(/\s+/g, "");
  return createHash("sha256").update(nu).digest("hex").slice(0, 12);
}

let disque = new Map<string, string>();
let refuse = false;
let lent: Promise<void> | null = null;
(globalThis as any).caches = {
  open: async () => {
    if (refuse) throw new Error("refuse");
    return {
      match: async (k: string) => (disque.has(k) ? new Response(disque.get(k)) : undefined),
      put: async (k: string, r: Response) => { const t = await r.text(); await lent; disque.set(k, t); },
    };
  },
  delete: async () => { const y = disque.size > 0; disque = new Map(); return y; },
};
const pause = () => new Promise((r) => setTimeout(r, 5));

async function main() {
  const c = await import("../../lib/profile/copieProfil");
  const lu = { forme: c.FORME, empreinte: empreinte() };
  assert.deepEqual(lu, ATTENDU, "La forme des donnees du profil a change. Si une ancienne copie ferait planter la page ou l'afficherait mal, augmenter FORME (lib/profile/copieProfil.ts) ; puis reporter ces valeurs dans ATTENDU.");
  const A = { uid: "a", path: "/en/profile/a-AAAAAA" };
  /** Le site rouvert : la memoire est vide, l'appareil garde sa copie. */
  const rouvre = async () => { const d = disque; disque = new Map(); c.oublieCopie(); await pause(); disque = d; };
  const garde = () => c.gardeCopie(A, '{"x":1}\n{"y":2}', c.tourCopie());

  await garde(); await rouvre();
  assert.equal(c.copieEnMemoire(A), null);
  assert.equal((await c.chargeCopie(A))?.texte, '{"x":1}\n{"y":2}', "rendue telle quelle apres reouverture");
  for (const autre of [{ ...A, uid: "b" }, { ...A, path: "/en/profile/b-BBBBBB" }]) {
    await garde(); await rouvre();
    assert.equal(await c.chargeCopie(autre), null, "autre compte ou page " + JSON.stringify(autre));
    await pause();
    assert.equal(disque.size, 0, "et la copie est effacee");
  }
  await garde(); await rouvre();
  disque.set("/__as/profil", disque.get("/__as/profil")!.replace(`"forme":${c.FORME}`, `"forme":${c.FORME - 1}`));
  assert.equal(await c.chargeCopie(A), null, "autre forme"); await pause();
  assert.equal(disque.size, 0, "et la copie est effacee");
  const vrai = Date.now;
  await garde(); await rouvre();
  Date.now = () => vrai() + 61 * 24 * 3600_000;
  assert.equal(await c.chargeCopie(A), null, "trop vieille");
  Date.now = vrai;
  await garde(); c.oublieCopie(); await pause();
  assert.equal(disque.size, 0, "deconnexion : rien sur l'appareil");
  assert.equal(c.copieEnMemoire(A), null, "ni en memoire");
  const avant = c.tourCopie(); c.oublieCopie(); await c.gardeCopie(A, "{}", avant);
  assert.equal(disque.size, 0, "une reponse demandee avant la deconnexion n'est pas rangee apres");
  let lache = () => {}; lent = new Promise<void>((r) => (lache = r));
  const ecrit = garde(); await pause(); c.oublieCopie(); lache(); await ecrit; lent = null; await pause();
  assert.equal(disque.size, 0, "deconnexion pendant l'ecriture");
  disque.set("/__as/profil", "abime"); assert.equal(await c.chargeCopie(A), null, "copie illisible");
  refuse = true; await garde();
  assert.ok(c.copieEnMemoire(A), "stockage refuse : la memoire suffit"); c.oublieCopie();
  assert.equal(await c.chargeCopie(A), null); refuse = false; await pause();

  // Remplacement sur place
  const barre = await import("../../lib/mobile/barre");
  const m = { at: Date.now() - 1000, path: A.path };
  c.publieFrais(A.path, { n: 1 });
  assert.deepEqual(c.plusFrais(m)?.props, { n: 1 });
  assert.equal(c.plusFrais(undefined), null, "une page venue du serveur n'est jamais remplacee");
  assert.equal(c.plusFrais({ ...m, path: "/en/profile/b" }), null);
  c.profilEnEdition(true); assert.equal(c.plusFrais(m), null, "pas pendant l'edition"); c.profilEnEdition(false);
  barre.barreBouge(true); assert.equal(c.plusFrais(m), null, "pas barre en main"); barre.barreBouge(false);
  c.oublieCopie(); assert.equal(c.plusFrais(m), null, "effacee a la deconnexion"); await pause();

  assert.equal(await c.dateCopie(), null); await garde();
  assert.ok(Math.abs((await c.dateCopie())! - Date.now()) < 1000, "date lue"); c.oublieCopie(); await pause();

  // Le depart vers son profil (warmAnimeData)
  disque = new Map();
  const ecoute: any[] = [];
  const routeur: any = { asPath: "/en", sdc: {}, pageLoader: { getDataHref: (o: any) => `/_next/data/v1${o.asPath}.json` }, events: { on: (_: string, f: any) => ecoute.push(f) } };
  const loc = { pathname: "/en", href: "https://x.test/en" };
  Object.assign(globalThis, { window: globalThis, location: loc, __NEXT_DATA__: { buildId: "v1" }, next: { router: routeur }, matchMedia: () => ({ matches: true }), sessionStorage: { getItem: () => null, setItem() {} }, addEventListener() {}, dispatchEvent() {} });
  let recues = 0; let props: any = { isOwner: true, n: "frais" };
  (globalThis as any).fetch = async () => { recues++; await pause(); return new Response(JSON.stringify({ pageProps: props })); };
  const w = await import("../../lib/navigation/warmAnimeData");
  w.installMonProfil(routeur);
  w.warmOwnProfile(A.path, "a");
  const part = (url: string) => ecoute.forEach((f) => f(url));
  const cle = `https://x.test/_next/data/v1${A.path}.json`;
  part(A.path); assert.equal(routeur.sdc[cle], undefined, "aucune copie : chemin normal");
  await c.gardeCopie(A, '{"pageProps":{"isOwner":true,"n":"copie"}}', c.tourCopie());
  part("/fr/profile/a-AAAAAA#list");
  const donne = (await routeur.sdc[cle]).json.pageProps;
  assert.equal(donne.n, "copie"); assert.equal(recues, 1, "une seule requete");
  delete routeur.sdc[cle]; routeur.asPath = A.path; // Next l'a consommee
  await pause(); await pause(); await pause();
  assert.equal(c.plusFrais(donne.copieDe)?.props.n, "frais", "la version fraiche va a l'ecran");
  assert.equal(routeur.sdc[cle], undefined, "et pas au routeur");
  part(A.path); assert.equal(routeur.sdc[cle], undefined, "deja dessus : la page redemandee est la vraie");
  routeur.asPath = "/en"; props = { isOwner: false, n: "autre" }; c.oublieCopie(); await pause();
  w.warmProfileData(A.path); await pause(); await pause(); await pause();
  assert.equal(disque.size, 0, "un profil qui n'est pas le sien n'est jamais garde");
  console.log("check-copie-profil : OK");
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
