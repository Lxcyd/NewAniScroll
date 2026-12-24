import Head from "next/head";
import { useEffect, useState } from "react";
import CarteNotif from "@/components/notifications/CarteNotif";
import GuideNotifs, { type Guide } from "@/components/notifications/GuideNotifs";
import { exemples } from "@/lib/notifications/exemples";
import type { Notif } from "@/lib/notifications/types";

/** Toutes les formes de cartes et les guides, sans compte. Non indexee, sans lien public. */
export default function LabNotifs() {
  const [liste, setListe] = useState<Notif[]>([]);
  const [fr, setFr] = useState(true);
  const [guide, setGuide] = useState<Guide | null>(null);
  useEffect(() => setListe(exemples(Date.now())), []);
  const b = "min-h-[44px] rounded-lg bg-white/10 px-3 text-sm";
  return (
    <>
      <Head>
        <title>Cartes de notification</title>
        <meta name="robots" content="noindex" />
      </Head>
      <main className="mx-auto min-h-screen max-w-[472px] space-y-3 px-4 pb-28 pt-[max(24px,env(safe-area-inset-top))] font-karla text-white">
        <h1 className="font-outfit text-2xl font-bold">Cartes de notification</h1>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={b} onClick={() => setFr(!fr)}>{fr ? "English" : "Français"}</button>
          {(["ios", "iosr", "andr", "pcr"] as Guide[]).map((g) => (
            <button key={g} type="button" data-ouvre={g} className={b} onClick={() => setGuide(g)}>Guide {g}</button>
          ))}
        </div>
        {liste.map((n) => <CarteNotif key={n.cle} notif={n} langue={fr ? "fr" : "en"} pref="english" />)}
        {liste.slice(-3).map((n) => <CarteNotif key={`c${n.cle}`} notif={n} langue={fr ? "fr" : "en"} pref="english" compacte />)}
      </main>
      <GuideNotifs guide={guide} onClose={() => setGuide(null)} />
    </>
  );
}
