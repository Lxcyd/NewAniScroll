/**
 * Remplit la cloche du SEUL compte inscrit aux notifications de fausses cartes (« Test »), et
 * lui envoie de vraies alertes. Zero ou plusieurs comptes : ne fait rien.
 *   TURSO_NOTIFS_URL=… TURSO_NOTIFS_TOKEN=… npx tsx tools/notifs/remplis.ts cloche
 *   … NEXT_PUBLIC_VAPID_KEY=… VAPID_PRIVATE_KEY=… npx tsx tools/notifs/remplis.ts alertes [8]
 *   … remplis.ts images      deux essais d'image : format courant, puis format d'Apple
 * N'ecrit que des nombres : ni compte, ni adresse.
 */
import { depose, effaceTests } from "../../lib/db/boite";
import { notifsDb } from "../../lib/db/turso-notifs";
import { ciblesDe, type Cible } from "../../lib/notifications/appareils";
import { pousseA } from "../../lib/notifications/envoi";
import { essaiSuivant, imageDe, remplissage } from "../../lib/notifications/essais";
import { chargeDe } from "../../lib/notifications/textes";

const PAUSE = 15_000;
const [quoi, combien] = process.argv.slice(2);
(async () => {
  const r = await (await notifsDb())!.execute("SELECT DISTINCT user_id FROM appareils WHERE actif >= 0");
  if (r.rows.length !== 1) return console.log(`${r.rows.length} compte(s) inscrit(s) : rien fait`);
  const qui = String(r.rows[0].user_id);
  if (quoi === "cloche") {
    await effaceTests(qui);
    const l = remplissage(Date.now());
    for (const { n, retire, de } of l) await depose(qui, n, { retire, de });
    return console.log(`${l.length} cartes deposees`);
  }
  if (quoi === "images") {
    const n = essaiSuivant(Date.now(), 0);
    const texte = (c: { langue: string }, i: number) => (c.langue === "fr" ? { titre: `Essai d’image ${i} sur 2`, corps: "Vois-tu une image avec ce message ?" } : { titre: `Picture test ${i} of 2`, corps: "Can you see a picture with this message?" });
    console.log(1, JSON.stringify(await pousseA(await ciblesDe(qui), (c) => ({ ...texte(c, 1), lien: "/en/anime/154587", tag: `image1:${n.cle}`, image: imageDe(n, c.langue, c.origine) ?? undefined, force: true }))));
    await new Promise((ok) => setTimeout(ok, PAUSE));
    const apple = (c: Cible) => {
      const { titre, corps } = texte(c, 2);
      const image = imageDe(n, c.langue, c.origine);
      return { web_push: 8030, notification: { title: titre, body: corps, navigate: `${c.origine}/en/anime/154587`, tag: `image2:${n.cle}`, silent: false, image, icon: n.oeuvre!.affiche } };
    };
    return console.log(2, JSON.stringify(await pousseA(await ciblesDe(qui), (c) => apple(c) as any)));
  }
  if (quoi !== "alertes") return console.log("cloche | alertes [n] | images");
  for (let i = 0; i < Number(combien || 8); i++) {
    if (i) await new Promise((ok) => setTimeout(ok, PAUSE));
    const n = essaiSuivant(Date.now(), i);
    await depose(qui, n);
    console.log(i + 1, JSON.stringify(await pousseA(await ciblesDe(qui), (c) => ({ ...chargeDe(n, c.langue, { pref: "english", image: imageDe(n, c.langue, c.origine) }), tag: n.cle, force: true }))));
  }
})();
