import { Navbar } from "@/components/shared/NavBar";
import Footer from "@/components/shared/footer";
import Head from "next/head";
import Link from "next/link";
import { recharge as rechargePage } from "@/lib/ui/recharge";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

/* UNE RECHARGE AVANT D'AFFICHER L'ERREUR (12/12/2026). Une erreur cote
   navigateur vient le plus souvent d'un onglet reste sur une version d'avant un
   deploiement (la navigation interne ne recharge jamais le code), ou d'un
   plantage passager : recharger l'adresse suffit. Une seule fois par 5 min,
   toutes adresses confondues : jamais de boucle. */
const RECHARGE_KEY = "aniscroll:erreurRechargee";
const RECHARGE_MS = 5 * 60_000;

function peutRecharger(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return Date.now() - (Number(sessionStorage.getItem(RECHARGE_KEY)) || 0) > RECHARGE_MS;
  } catch {
    return false; // sans memoire, pas de garde contre la boucle
  }
}

function Error({ statusCode }: any) {
  const { t } = useTranslation();
  const [recharge] = useState(() => !statusCode && peutRecharger());
  useEffect(() => {
    if (!recharge) return;
    try {
      sessionStorage.setItem(RECHARGE_KEY, String(Date.now()));
      rechargePage("erreur dans la page");
    } catch {}
  }, [recharge]);
  if (recharge) return <div style={{ minHeight: "100vh", background: "#0c0d10" }} />;
  return (
    <>
      <Head>
        <title>{`${t("erreurPage.titre")} • AniScroll`}</title>
      </Head>
      <Navbar withNav shrink />
      <div className="w-screen h-screen flex-center flex-col gap-5">
        <div className="relative text-3xl">(╯°□°）╯︵ ┻━┻</div>
        <div className="flex items-center gap-2 text-xl">
          <span>
            {statusCode
              ? t("erreurPage.serveur", { code: statusCode })
              : t("erreurPage.page")}
          </span>
        </div>
        <Link
          href="/en"
          className="rounded ring-action/50 ring-1 p-2 font-karla bg-action bg-opacity-0 hover:bg-opacity-20 hover:scale-105 text-white transition-[transform,opacity,background-color] duration-300"
        >
          {t("erreurPage.accueil")}
        </Link>
      </div>
      <Footer />
    </>
  );
}

Error.getInitialProps = ({ res, err }: any) => {
  const statusCode = res ? res.statusCode : err ? err.statusCode : 404;
  return { statusCode };
};

export default Error;
