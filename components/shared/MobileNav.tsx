import { ChevronLeftIcon } from "@heroicons/react/24/outline";
import { useSession } from "next-auth/react";
import { useRouter } from "next/router";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { usePageBack } from "@/components/fiche/PageCloseButton";
import { declareSignalement } from "@/lib/mobile/signalement";
import { profileHref } from "@/lib/profile/href";
import type { AnimeReportContext } from "./ReportModal";

/** Pages ouvertes depuis une autre : fleche de retour en haut, qui defile. Les
    Parametres et les catalogues ont la leur dans leur propre en-tete. */
const SOUS_PAGE = /^\/en\/(schedule|about|contact|dmca|sources|auth\/)|^\/reset-password/;

/**
 * LE HAUT D'UNE PAGE SOUS 1024 PX (docs/mobile/README.md) : pas de barre (23/12/2026,
 * Luc : « une vraie interface mobile »), un voile sous l'heure et, sur une page
 * secondaire, la fleche de retour. La barre du bas est unique et vit hors des pages
 * (mobile/BarreOnglets). Monte par <Navbar>, ou par les pages qui n'en ont pas.
 */
export default function MobileNav({ report = null }: { report?: AnimeReportContext | null }) {
  const { data: session, status }: { data: any; status: string } = useSession();
  const { t } = useTranslation();
  const router = useRouter();
  const retour = usePageBack();
  const voile = useRef<HTMLDivElement>(null);
  const courant = useRef(report);
  courant.current = report;
  useEffect(() => declareSignalement(() => (voile.current ? { el: voile.current, anime: courant.current } : null)), []);

  const path = (router?.asPath?.split(/[?#]/)[0] || "").replace(/^\/fr(?=\/|$)/, "/en");
  const chezMoi = path === (session ? profileHref(session.user) : "/en/my-list") || path === "/en/my-list";
  // Le profil de quelqu'un d'autre : la fleche se pose sur sa banniere.
  const surBanniere = status !== "loading" && !chezMoi && /^\/en\/profile\/(?!me$)/.test(path);

  return (
    <>
      <div ref={voile} className="as-haut-voile lg:hidden" aria-hidden />
      {(surBanniere || SOUS_PAGE.test(path)) && (
        <div className={`as-sous-page lg:hidden ${surBanniere ? "as-sous-page-nu" : ""}`}>
          <button type="button" onClick={retour} aria-label={t("common.back")}>
            <ChevronLeftIcon className="h-5 w-5" strokeWidth={2.4} />
          </button>
          {/* Les autres sous-pages ont deja leur grand titre. */}
          {path.startsWith("/en/schedule") && <h1>{t("nav.schedule")}</h1>}
        </div>
      )}
    </>
  );
}
