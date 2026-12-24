import Head from "next/head";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { useTranslation } from "react-i18next";
import Link from "next/link";
import { Navbar } from "@/components/shared/NavBar";
import ListeNotifs from "@/components/notifications/ListeNotifs";
import { effaceTests, enleve, marqueLues, useBoite } from "@/lib/notifications/boite";
import { familleDe, type Famille } from "@/lib/notifications/types";
import { useNotifications } from "@/lib/notifications/useNotifications";
import { useSwipeTabs } from "@/lib/mobile/useSwipeTabs";

/** « Tout voir » : ce qui est encore dans la cloche, et l'historique de ce qu'on en a enleve
    (docs/NOTIFICATIONS.md). Page statique, tout vient de la boite de l'appareil. */
const ONGLETS = ["recues", "historique"] as const;
const FILTRES: { cle: string; f: Famille | null }[] = [
  { cle: "tout", f: null },
  { cle: "fEpisode", f: "episode" },
  { cle: "fSuite", f: "suite" },
  { cle: "fAvoir", f: "avoir" },
  { cle: "fAmi", f: "ami" },
];

export default function Notifications() {
  const { t } = useTranslation();
  const { data: session } = useSession();
  const { lignes } = useNotifications();
  const tout = useBoite();
  const [onglet, setOnglet] = useState<(typeof ONGLETS)[number]>("recues");
  const [filtre, setFiltre] = useState<Famille | null>(null);
  const [neuves, setNeuves] = useState<Set<string>>(() => new Set());
  const corps = useRef<HTMLDivElement>(null);
  useSwipeTabs(corps, ONGLETS, onglet, setOnglet);
  const tn = (k: string) => t(`notifications.${k}`);

  // Vues ici = lues ; elles gardent leur liseré tant qu'on est sur la page.
  useEffect(() => {
    const l = lignes.filter((x) => !x.n.luLe).map((x) => x.n.cle);
    if (!l.length) return;
    setNeuves((s) => new Set([...s, ...l]));
    marqueLues(l);
  }, [lignes]);

  const histoire = useMemo(() => tout.filter((l) => l.retire && l.n.genre !== "bienvenue").sort((a, b) => b.retire! - a.retire!), [tout]);
  const source = onglet === "recues" ? lignes : histoire;
  const montrees = filtre ? source.filter((l) => familleDe(l.n.genre) === filtre) : source;
  const aTests = tout.some((l) => l.n.test);
  const puce = (actif: boolean) => `min-h-[36px] shrink-0 rounded-full px-3.5 text-[13.5px] font-semibold transition max-lg:min-h-[44px] ${actif ? "bg-white text-[#14151c]" : "bg-white/[0.07] text-white/75 hover:bg-white/15"}`;
  const lien = "min-h-[44px] rounded-lg px-2 text-[13.5px] font-semibold text-white/60 transition hover:text-white";

  return (
    <>
      <Head>
        <title>{`${t("notifications.title")} • AniScroll`}</title>
        <meta name="robots" content="noindex" />
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover" />
        <link rel="icon" type="image/png" href="/icon-64.png" />
      </Head>
      <Navbar withNav toTop shrink bgHover scrollP={110} paddingY={"py-1"} />
      <main className="as-fade-in mx-auto min-h-screen w-full max-w-[640px] px-4 pb-28 pt-28 font-karla text-white max-lg:pt-[calc(env(safe-area-inset-top)+20px)]" data-notifications={onglet}>
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-outfit text-[28px] font-bold leading-tight">{t("notifications.title")}</h1>
          <Link href="/en/settings#notifications" className={`${lien} flex items-center`}>{t("nav.settings")}</Link>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-1 rounded-xl bg-white/[0.06] p-1" role="tablist">
          {ONGLETS.map((o) => (
            <button key={o} type="button" role="tab" aria-selected={onglet === o} onClick={() => setOnglet(o)} className={`min-h-[40px] rounded-lg text-[14.5px] font-semibold transition max-lg:min-h-[44px] ${onglet === o ? "bg-white/15 text-white" : "text-white/60 hover:text-white"}`}>
              {tn(o)}
            </button>
          ))}
        </div>
        <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
          {FILTRES.map((x) => (
            <button key={x.cle} type="button" aria-pressed={filtre === x.f} onClick={() => setFiltre(x.f)} className={puce(filtre === x.f)}>
              {tn(x.cle)}
            </button>
          ))}
        </div>
        <div className="flex min-h-[44px] items-center justify-between">
          {onglet === "historique" ? <p className="text-[13px] text-white/50">{tn("historiqueNote")}</p> : montrees.length > 0 ? (
            <button type="button" data-efface="" className={`${lien} -ml-2`} onClick={() => enleve(montrees.map((l) => l.n.cle))}>{tn("toutEffacer")}</button>
          ) : <span />}
          {aTests && <button type="button" data-tests="" className={`${lien} -mr-2 text-right`} onClick={() => void effaceTests().catch(() => {})}>{tn("effacerTests")}</button>}
        </div>
        <div ref={corps} className="min-h-[50vh]">
          {montrees.length === 0 && <p className="px-4 py-16 text-center text-sm text-white/50">{tn(onglet === "recues" ? "empty" : "historiqueVide")}</p>}
          <ListeNotifs key={onglet} lignes={montrees} neuves={neuves} historique={onglet === "historique"} onActive={session ? undefined : () => void (window.location.href = "/en/settings#notifications")} />
        </div>
      </main>
    </>
  );
}
