import Head from "next/head";
import { useTranslation } from "react-i18next";
import { Navbar } from "@/components/shared/NavBar";
import Footer from "@/components/shared/footer";
import Tuile from "@/components/playlists/Tuile";
import { deFamille, FAMILLES } from "@/lib/playlists";

/** Toutes les playlists, famille par famille. */
export default function Playlists() {
  const { t } = useTranslation();
  return (
    <>
      <Head>
        <title>{`${t("playlists.titre")} • AniScroll`}</title>
      </Head>
      <Navbar />
      <main className="as-pl-toutes">
        <h1>{t("playlists.titre")}</h1>
        {FAMILLES.map((f) => (
          <section key={f} id={f} data-rangee={f}>
            <h2>{t(`playlists.familles.${f}`)}</h2>
            <div className="as-tuiles">
              {deFamille(f).map((p) => (
                <Tuile key={p.cle} p={p} />
              ))}
            </div>
          </section>
        ))}
      </main>
      <Footer />
    </>
  );
}
