/**
 * Côté navigateur : la session a été révoquée (mot de passe changé ailleurs,
 * 29/11/2026). On ne fait que retirer le cookie : les données de l'appareil
 * restent (cloudSync.forget ne purge que ce qui est déjà sur le compte).
 */
import { signOut } from "next-auth/react";

let checking = false;

export async function leaveIfExpired(res: Response): Promise<void> {
  if (res.status !== 401 || checking) return;
  checking = true;
  try {
    const body = await res.clone().json().catch(() => null);
    if (body?.reason !== "session_expired") return;
    /* Le navigateur qui vient de changer le mot de passe peut avoir un appel
       parti AVANT sa mise à jour : on relit une fois avant de déconnecter. */
    await new Promise((r) => setTimeout(r, 3000));
    const again = await fetch("/api/v2/account/me").catch(() => null);
    if (again?.status === 401) await signOut({ redirect: false });
  } finally {
    checking = false;
  }
}
