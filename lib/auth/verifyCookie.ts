/**
 * « Ce navigateur est celui qui a demandé le mail. »
 *
 * Le lien de confirmation n'ouvre une session que s'il est accompagné de ce
 * cookie : sinon, quelqu'un peut créer un compte avec l'adresse d'un tiers,
 * et le tiers qui clique se retrouve connecté au compte d'un autre. Signé,
 * lié au compte, et de la même durée que le lien.
 */

import { createHmac, timingSafeEqual } from "node:crypto";
import type { NextApiResponse } from "next";

const NAME = "aniscroll-verify";
const MAX_AGE_S = 24 * 60 * 60; // = la durée du jeton "verify" (tokens.ts)

function sign(userId: string, exp: number): string {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) return "";
  return createHmac("sha256", secret).update(`${NAME}:${userId}:${exp}`).digest("base64url");
}

export function setVerifyCookie(res: NextApiResponse, userId: string): void {
  const exp = Date.now() + MAX_AGE_S * 1000;
  const sig = sign(userId, exp);
  if (!sig) return;
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  const cookie = `${NAME}=${exp}.${sig}; Path=/api/auth; Max-Age=${MAX_AGE_S}; HttpOnly; SameSite=Lax${secure}`;
  // Sans écraser un cookie de session déjà posé sur cette réponse.
  res.setHeader("Set-Cookie", ([] as string[]).concat((res.getHeader("Set-Cookie") as any) || [], cookie));
}

export function hasVerifyCookie(cookieHeader: string | undefined, userId: string): boolean {
  const m = String(cookieHeader || "").match(new RegExp(`(?:^|;\\s*)${NAME}=(\\d+)\\.([\\w-]+)`));
  if (!m || Number(m[1]) < Date.now()) return false;
  const want = Buffer.from(sign(userId, Number(m[1])));
  const got = Buffer.from(m[2]);
  return want.length === got.length && timingSafeEqual(want, got);
}
