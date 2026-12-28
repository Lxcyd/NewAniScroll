import { Navbar } from "@/components/shared/NavBar";
import Footer from "@/components/shared/footer";
import { useTranslation } from "react-i18next";
import UnderConstruction from "@/components/shared/UnderConstruction";

/**
 * Catch-all manga page. Manga support is on the roadmap but the reader,
 * scrapers, and data model aren't shipped yet — instead of 404-ing the
 * route, we show a "coming soon" placeholder.
 */
export default function MangaUnderConstruction() {
  const { t } = useTranslation();
  return (
    <>
      <Navbar withNav scrollP={5} shrink />
      <UnderConstruction
        title={t("common.soonTitle", { feature: t("common.mangaPlural") })}
        description={t("common.soonManga")}
        backLabel={t("common.backHome")}
      />
      <Footer />
    </>
  );
}
