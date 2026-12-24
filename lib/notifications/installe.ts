import { useSyncExternalStore } from "react";

/**
 * « Installer l'app » (Android, Chrome et Edge sur PC). Le navigateur ne propose l'invite
 * qu'une fois, tot : ce module s'importe des _app pour ne pas la manquer. Safari n'en a pas,
 * d'ou le guide.
 */
let invite: any = null;
const abonnes = new Set<() => void>();
const dis = (v: any) => {
  invite = v;
  abonnes.forEach((f) => f());
};
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    // Pas la barre automatique du navigateur a l'arrivee : on propose au bon endroit.
    e.preventDefault();
    dis(e);
  });
  window.addEventListener("appinstalled", () => dis(null));
}

export const useInstallable = () =>
  useSyncExternalStore(
    (f) => {
      abonnes.add(f);
      return () => void abonnes.delete(f);
    },
    () => !!invite,
    () => false,
  );

export async function installe(): Promise<void> {
  const e = invite;
  dis(null);
  await e?.prompt();
}
