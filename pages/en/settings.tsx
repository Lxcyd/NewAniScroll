import Head from "next/head";
import { useEffect } from "react";
import Reglages from "@/components/settings/Reglages";
import Footer from "@/components/shared/footer";
import { Navbar } from "@/components/shared/NavBar";
import { fermePanneau, usePanneau } from "@/lib/notifications/panneau";

/** La page des reglages : le telephone et les liens directs (`?focus=`, `#notifications`, adresse a
    verifier). Sur PC, le menu les ouvre dans le panneau de droite. */
export default function Settings() {
  const { ouvert, quoi } = usePanneau();
  // Deja ici : le panneau montrerait la meme chose.
  useEffect(() => {
    if (ouvert && quoi === "reglages") fermePanneau();
  }, [ouvert, quoi]);
  return (
    <>
      <Head>
        <title>AniScroll • Beta</title>
        <meta name="title" content="Settings" />
        <meta name="description" content="Customize how AniScroll looks and which language anime titles appear in." />
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover" />
        <link rel="icon" type="image/png" href="/icon-64.png" />
      </Head>
      <Navbar withNav={true} scrollP={5} shrink={true} />
      <Reglages />
      <Footer />
    </>
  );
}
