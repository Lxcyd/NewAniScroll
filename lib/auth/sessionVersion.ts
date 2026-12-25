/**
 * VERSION DE SESSION (V2-A-7, 29/11/2026).
 *
 * `users.session_version` monte à chaque changement de mot de passe. Le JWT
 * porte celle de sa connexion (`sv`, absente = 0) : différente, la session est
 * périmée. La session qui fait le changement reçoit une preuve signée, de
 * courte durée, qu'elle rend par `update({ svProof })` ; sans elle, `update`
 * ne rafraîchit jamais la version.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { findById } from "./users";

const PROOF_MS = 5 * 60 * 1000;

export function staleSession(
  sessionUser: { sv?: unknown } | null | undefined,
  user: { sessionVersion: number },
): boolean {
  return Number(sessionUser?.sv ?? 0) !== user.sessionVersion;
}

function sign(userId: string, sv: number, exp: number): string {
  return createHmac("sha256", String(process.env.NEXTAUTH_SECRET))
    .update(`sv:${userId}:${sv}:${exp}`)
    .digest("base64url");
}

export function issueSvProof(userId: string, sv: number, now = Date.now()): string | undefined {
  if (!process.env.NEXTAUTH_SECRET) return undefined;
  const exp = now + PROOF_MS;
  return `${sv}.${exp}.${sign(userId, sv, exp)}`;
}

/** La version prouvée pour CE compte, `null` si la preuve ne vaut rien. */
export function readSvProof(proof: unknown, userId: string, now = Date.now()): number | null {
  if (typeof proof !== "string" || !process.env.NEXTAUTH_SECRET) return null;
  const [sv, exp, sig] = proof.split(".");
  if (!sig || !(Number(exp) > now)) return null;
  const want = Buffer.from(sign(userId, Number(sv), Number(exp)));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got) ? Number(sv) : null;
}

/* Pour les routes qui n'ont pas déjà la ligne `users` (héritées) : une version
   CONCORDANTE est retenue 60 s par instance, pas de lecture à chaque appel. */
const seen = new Map<string, { sv: number; at: number }>();

export async function isSessionRevoked(
  sessionUser: { uid?: unknown; sv?: unknown; revoked?: unknown } | null | undefined,
): Promise<boolean> {
  // Coupee depuis un autre appareil : deja vu par le callback `session` (lib/auth/sessions.ts).
  if (sessionUser?.revoked) return true;
  const uid = sessionUser?.uid;
  if (!uid || typeof uid !== "string") return false;
  const sv = Number(sessionUser?.sv ?? 0);
  const hit = seen.get(uid);
  if (hit && hit.sv === sv && Date.now() - hit.at < 60_000) return false;
  try {
    const user = await findById(uid);
    if (!user) return false; // base absente ou compte effacé : règles d'avant
    if (user.sessionVersion !== sv) return true;
    if (seen.size > 5000) seen.clear();
    seen.set(uid, { sv, at: Date.now() });
    return false;
  } catch {
    return false; // base injoignable : on ne coupe personne
  }
}
