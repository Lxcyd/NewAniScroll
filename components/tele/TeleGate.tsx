import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { diffusionAttendue, useTele } from "@/lib/tele/etat";

const ChoixTele = dynamic(() => import("./ChoixTele"), { ssr: false });
const Telecommande = dynamic(() => import("./Telecommande"), { ssr: false });

/** Sur toutes les pages, mais presque vide : la telecommande et le SDK de Google ne se
    chargent que si une tele est connectee, ou l'etait avant un rechargement. */
export default function TeleGate() {
  const via = useTele((e) => e.via);
  const choix = useTele((e) => e.choix);
  useEffect(() => {
    if (diffusionAttendue()) void import("@/lib/tele/seance").then((m) => m.reprends());
  }, []);
  /* Une fois ouvert, le choix reste monte : il joue sa sortie. */
  const [choisi, setChoisi] = useState(false);
  if (choix && !choisi) setChoisi(true);
  return (
    <>
      {choisi && <ChoixTele />}
      {via && <Telecommande />}
    </>
  );
}
