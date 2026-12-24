/**
 * Remplit la cloche du SEUL compte inscrit aux notifications de fausses cartes (« Test »), et
 * lui envoie de vraies alertes. Zero ou plusieurs comptes : ne fait rien.
 *   TURSO_NOTIFS_URL=… TURSO_NOTIFS_TOKEN=… npx tsx tools/notifs/remplis.ts cloche
 *   … NEXT_PUBLIC_VAPID_KEY=… VAPID_PRIVATE_KEY=… npx tsx tools/notifs/remplis.ts alertes [5]
 * N'ecrit que des nombres : ni compte, ni adresse.
 */
import { depose } from "../../lib/db/boite";
import { notifsDb } from "../../lib/db/turso-notifs";
import { ciblesDe } from "../../lib/notifications/appareils";
import { pousseA } from "../../lib/notifications/envoi";
import { essaiSuivant, imageDe, remplissage } from "../../lib/notifications/essais";
import { chargeDe } from "../../lib/notifications/textes";

const [quoi, combien] = process.argv.slice(2);
(async () => {
  const r = await (await notifsDb())!.execute("SELECT DISTINCT user_id FROM appareils WHERE actif >= 0");
  if (r.rows.length !== 1) return console.log(`${r.rows.length} compte(s) inscrit(s) : rien fait`);
  const qui = String(r.rows[0].user_id);
  if (quoi === "cloche") {
    const l = remplissage(Date.now());
    for (const { n, retire } of l) await depose(qui, n, { retire });
    return console.log(`${l.length} cartes deposees`);
  }
  if (quoi !== "alertes") return console.log("cloche | alertes [n]");
  for (let i = 0; i < Number(combien || 5); i++) {
    if (i) await new Promise((ok) => setTimeout(ok, 20_000));
    const n = essaiSuivant(Date.now(), i);
    await depose(qui, n);
    console.log(i + 1, JSON.stringify(await pousseA(await ciblesDe(qui), (c) => ({ ...chargeDe(n, c.langue, { pref: "english", image: imageDe(n, c.langue, c.origine) }), tag: n.cle, force: true }))));
  }
})();
