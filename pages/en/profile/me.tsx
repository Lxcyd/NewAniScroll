import Head from "next/head";
import { useRouter } from "next/router";
import { useEffect } from "react";
import { useSession } from "next-auth/react";
import { useTranslation } from "react-i18next";

import LocalProfile from "@/components/profile/LocalProfile";
import { Navbar } from "@/components/shared/NavBar";
import { ProfileSkeleton } from "@/components/shared/route-skeletons/PageSkeletons";
import { MOI, profileHref } from "@/lib/profile/href";
import { withReveal } from "@/lib/badges/reveal";

/**
 * « Moi ». Sans compte : le profil d'invite, dont la liste vit dans ce navigateur
 * (l'ancienne adresse a part, « Ma liste », est supprimee depuis le 27/12/2026, Luc).
 * Avec un compte : le vrai profil, qui a son adresse et se partage.
 */
export default function MyOwnProfile() {
  const router = useRouter();
  const { t } = useTranslation();
  const { data: session, status }: { data: any; status: string } = useSession();
  const cible = session?.user ? profileHref(session.user) : MOI;
  const ailleurs = cible !== MOI;

  useEffect(() => {
    /* LE FRAGMENT DOIT SUIVRE. La notification de badge envoie ici avec un
       `#badge-<id>` (lib/badges/reveal.ts) précisément parce que cette page est
       la seule à savoir où vit le profil du visiteur ; une redirection qui
       perdrait le fragment déposerait sur l'onglet Vue d'ensemble, sans rien
       surligner — le lien mènerait quelque part, mais pas à ce qu'on a cliqué. */
    if (ailleurs) void router.replace(withReveal(cible, window.location.hash));
  }, [ailleurs, cible, router]);

  return (
    <>
      <Head>
        <title>{`${t("nav.myList")} • AniScroll`}</title>
        <meta name="robots" content="noindex" />
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover" />
        <link rel="icon" type="image/png" href="/icon-64.png" />
      </Head>
      <Navbar withNav toTop shrink bgHover scrollP={110} paddingY={"py-1"} />
      {status === "loading" || ailleurs ? <ProfileSkeleton name={null} avatar={null} /> : <LocalProfile />}
    </>
  );
}
