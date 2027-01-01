import dynamic from "next/dynamic";
import { useRouter } from "next/router";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { usePlayerSurface } from "@/lib/notifications/playerSurface";

const Confettis = dynamic(() => import("./Confettis"), { ssr: false });

const CLE = "aniscroll.nouvelAn";
/** Du 1er au 7 janvier, chaque annee. */
const DERNIER_JOUR = 7;
const DUREE = 4200;

const aFeter = () => {
  const d = new Date();
  if (d.getMonth() !== 0 || d.getDate() > DERNIER_JOUR) return false;
  try {
    return localStorage.getItem(CLE) !== String(d.getFullYear());
  } catch {
    return false; // rien ne se retient : elle tomberait a chaque page
  }
};

/**
 * LES CONFETTIS DE LA NOUVELLE ANNEE (Luc, 01/01/2027) : a la premiere visite de janvier, une fois par
 * appareil. Jamais sur une page de lecture : ils attendent qu'on en sorte, et que l'onglet soit visible.
 */
export default function NouvelAn() {
  const { pathname } = useRouter();
  const { active } = usePlayerSurface();
  const calme = !active && !/^\/(admin|en\/anime\/watch)/.test(pathname);
  const [pluie, setPluie] = useState(false);
  useEffect(() => {
    if (!calme || !aFeter()) return;
    const lance = () => {
      if (document.hidden || !aFeter()) return;
      localStorage.setItem(CLE, String(new Date().getFullYear()));
      setPluie(true);
    };
    lance();
    document.addEventListener("visibilitychange", lance);
    return () => document.removeEventListener("visibilitychange", lance);
  }, [calme]);
  useEffect(() => {
    if (!pluie) return;
    const id = window.setTimeout(() => setPluie(false), DUREE + 1500);
    return () => window.clearTimeout(id);
  }, [pluie]);
  return pluie && calme ? createPortal(<Confettis seed={2027} total={DUREE} n={window.innerWidth < 700 ? 60 : 110} />, document.body) : null;
}
