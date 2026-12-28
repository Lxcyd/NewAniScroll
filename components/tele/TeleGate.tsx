import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import { useSession } from "next-auth/react";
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
  /* La tele lancee par un autre appareil du compte (lib/tele/compte.ts). Sans notre recepteur, rien. */
  const { data, status } = useSession();
  const uid = status === "loading" ? undefined : ((data as any)?.user?.uid as string | undefined) ?? null;
  const { asPath } = useRouter();
  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_CAST_APP_ID || uid === undefined) return;
    void import("@/lib/tele/compte").then((m) => m.poseCompte(uid));
  }, [uid]);
  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_CAST_APP_ID || !uid) return;
    const essaie = () => void import("@/lib/tele/compte").then((m) => m.tente());
    essaie();
    document.addEventListener("visibilitychange", essaie);
    return () => document.removeEventListener("visibilitychange", essaie);
  }, [uid, asPath]);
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
