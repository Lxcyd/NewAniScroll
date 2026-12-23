import Head from "next/head";
import Image from "next/image";
import Footer from "@/components/shared/footer";
import { Navbar } from "@/components/shared/NavBar";
import { useRouter } from "next/router";
import { ArrowLeftIcon } from "@heroicons/react/24/outline";
import { useEffect } from "react";
import { bumpCounter } from "@/lib/badges/facts";
import { useTranslation } from "react-i18next";

export default function Custom404() {
  const router = useRouter();
  const { t } = useTranslation();
  /* « Cul-de-sac » : tomber trois fois sur cette page. Un compteur, pas un
     drapeau -- c'est la repetition qui fait le badge. */
  useEffect(() => {
    bumpCounter("notFound");
  }, []);
  return (
    <>
      <Head>
        <title>{`${t("notFound.pageTitle")} • AniScroll`}</title>
        <meta name="about" content="About this web" />
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover" />
        <link rel="icon" type="image/png" href="/icon-64.png" />
      </Head>
      <Navbar withNav shrink />
      <div className="min-h-screen w-screen flex flex-col items-center justify-center ">
        <Image
          width={900}
          height={352}
          src="/svg/aniscroll-404.webp"
          unoptimized
          alt={t("notFound.pageTitle")}
          className="w-[70vw] max-w-[440px] h-auto mb-4"
        />
        <h1 className="text-2xl sm:text-4xl xl:text-6xl font-bold my-4">
          {t("notFound.title")}
        </h1>
        <p className="text-base sm:text-lg xl:text-xl text-gray-300 mb-6 text-center">
          {t("notFound.body")}
        </p>
        <div className="flex gap-5 font-karla">
          <button
            type="button"
            onClick={() => {
              router.back();
            }}
            className="flex items-center gap-2 py-2 px-4 ring-1 ring-action/70 rounded hover:text-white transition-[color] duration-200 ease-out"
          >
            <span>
              <ArrowLeftIcon className="w-5 h-5" />
            </span>
            {t("notFound.back")}
          </button>
          <button
            type="button"
            onClick={() => {
              router.push("/en");
            }}
            className="bg-action xl:text-xl text-white font-bold py-2 px-4 rounded hover:bg-opacity-80 hover:text-white transition-[opacity,background-color,color] duration-200 ease-out"
          >
            {t("notFound.home")}
          </button>
        </div>
      </div>
      <Footer />
    </>
  );
}
