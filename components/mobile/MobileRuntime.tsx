import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import "@/lib/mobile/backStack"; // doit s'inscrire avant le routeur de Next
import { installPressFeedback } from "@/lib/mobile/pressFeedback";
import { installPageMotion } from "@/lib/mobile/pageMotion";
import { installPullRefresh } from "@/lib/mobile/pullRefresh";
import { installRotation } from "@/lib/mobile/viewport";
import { useTouchUI } from "@/lib/mobile/useTouchUI";

const Mesure = dynamic(() => import("./Mesure"), { ssr: false });
const CLE = "aniscroll:mesure";

/** Ce que le mobile installe une fois pour tout le site. Monte dans _app. */
export default function MobileRuntime() {
  const touch = useTouchUI();
  const [mesure, setMesure] = useState(false);
  useEffect(() => (touch ? installPressFeedback() : undefined), [touch]);
  useEffect(() => (touch ? installRotation() : undefined), [touch]);
  useEffect(() => (touch ? installPageMotion() : undefined), [touch]);
  useEffect(() => (touch ? installPullRefresh() : undefined), [touch]);
  useEffect(() => {
    try {
      if (new URLSearchParams(location.search).get("mesure") === "1") sessionStorage.setItem(CLE, "1");
      setMesure(sessionStorage.getItem(CLE) === "1");
    } catch {
      /* stockage refuse : pas de panneau */
    }
  }, []);
  if (!mesure) return null;
  return (
    <Mesure
      onStop={() => {
        try { sessionStorage.removeItem(CLE); } catch {}
        setMesure(false);
      }}
    />
  );
}
