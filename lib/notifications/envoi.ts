import { sendNotification } from "web-push";
import { notifsDb } from "@/lib/db/turso-notifs";
import type { Cible } from "./appareils";
import { APPLE_DEPUIS, type Charge } from "./types";

/**
 * L'ENVOI D'UN PUSH. Le contenu est chiffre pour l'appareil : ni Google, ni Apple, ni
 * Mozilla ne le lisent. Serveur et tache GitHub.
 *
 * Env : NEXT_PUBLIC_VAPID_KEY (publique, aussi dans la page), VAPID_PRIVATE_KEY.
 */
const SUJET = "https://aniscroll.com";
/** Un push est plafonne a ~4 Ko une fois chiffre. */
const MAX_OCTETS = 3500;
/** Au-dela, un appareil qui echoue sans raison definitive est oublie. */
const MAX_ECHECS = 20;

export type Resultat = "ok" | "parti" | "echec";

/**
 * iPhone, iPad : le format d'Apple (« Declarative Web Push », iOS 18.4). iOS ouvre `navigate` lui-meme :
 * quand l'app tourne deja, il ne dit pas au service worker qu'on a touche l'alerte (WebKit 268797).
 * Sans `mutable` : iOS l'affiche seul, notre code n'y touche plus. Il ne garde alors que l'etiquette,
 * pas `data` (`toNotificationData`, NotificationPayload.cpp) : elle porte la cle, que la page relit
 * (arbitre.ts). Un iOS plus ancien donne le tout au service worker (sw/index.js).
 */
export function corpsDe(c: Pick<Cible, "sorte" | "origine" | "vu_le">, charge: Charge): object {
  if (c.sorte !== "ios" || Number(c.vu_le) < APPLE_DEPUIS || !c.origine?.startsWith("https://")) return charge;
  return {
    web_push: 8030,
    ...(charge.pastille ? { app_badge: charge.pastille } : {}),
    notification: { title: charge.titre || "AniScroll", body: charge.corps, navigate: new URL(charge.lien, c.origine).href, tag: charge.cle, data: { ...charge, tele: undefined, tag: charge.cle } },
  };
}

export async function pousse(c: Cible, charge: Charge, o: { urgent?: boolean; ttlS?: number } = {}): Promise<Resultat> {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return "echec";
  let corps = JSON.stringify(corpsDe(c, charge));
  if (Buffer.byteLength(corps) > MAX_OCTETS) corps = JSON.stringify(corpsDe(c, { ...charge, notif: undefined }));
  try {
    await sendNotification({ endpoint: c.adresse, keys: { p256dh: c.p256dh, auth: c.auth } }, corps, {
      vapidDetails: { subject: SUJET, publicKey, privateKey },
      TTL: o.ttlS ?? 24 * 3600,
      urgency: o.urgent === false ? "normal" : "high",
      timeout: 10_000,
    });
    return "ok";
  } catch (e: any) {
    // 404 / 410 : desinstalle ou desabonne. Tout le reste peut etre passager.
    if (e?.statusCode === 404 || e?.statusCode === 410) return "parti";
    // Sans l'adresse ni le compte : les journaux de la tache GitHub sont publics.
    console.error("[push] envoi", e?.statusCode ?? e?.code ?? e?.name, new URL(c.adresse).hostname);
    return "echec";
  }
}

/** Google repond parfois 410 dans les secondes qui suivent l'abonnement, puis livre
    (constate le 24/12/2026) : un appareil neuf a une seconde chance et n'est pas efface. */
const NEUF_MS = 10 * 60_000;
async function pousseNeuf(c: Cible, charge: Charge, o?: { urgent?: boolean; ttlS?: number }): Promise<Resultat> {
  const r = await pousse(c, charge, o);
  if (r !== "parti" || Date.now() - Number(c.vu_le) > NEUF_MS) return r;
  await new Promise((ok) => setTimeout(ok, 2500));
  return (await pousse(c, charge, o)) === "ok" ? "ok" : "echec";
}

/** Le meme contenu a plusieurs appareils ; range ce qu'on apprend d'eux. */
export async function pousseA(cibles: Cible[], charge: (c: Cible) => Charge, o?: { urgent?: boolean; ttlS?: number }) {
  const db = await notifsDb();
  const res = await Promise.all(cibles.map(async (c) => ({ c, r: await pousseNeuf(c, charge(c), o) })));
  const ops = res
    .filter(({ r }) => r !== "ok")
    .flatMap(({ c, r }) =>
      r === "parti"
        ? [{ sql: "DELETE FROM appareils WHERE id = ?", args: [c.id] }]
        : [
            { sql: "UPDATE appareils SET echecs = echecs + 1 WHERE id = ?", args: [c.id] },
            { sql: "DELETE FROM appareils WHERE id = ? AND echecs >= ?", args: [c.id, MAX_ECHECS] },
          ],
    );
  if (db && ops.length) await db.batch(ops, "write").catch(() => {});
  return { envoyes: res.filter((x) => x.r === "ok").length, partis: res.filter((x) => x.r === "parti").length, echecs: res.filter((x) => x.r === "echec").length };
}
