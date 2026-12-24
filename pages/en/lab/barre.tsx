import Head from "next/head";
import { useRouter } from "next/router";
import { useSession } from "next-auth/react";
import { CLE_RELEVE } from "@/lib/mobile/barre";

/** Allume le releve de la barre du profil (lib/mobile/releveBarre). Non indexee, sans lien public. */
export default function LabBarre() {
  const router = useRouter();
  const { data } = useSession();
  const lance = () => {
    try {
      localStorage.setItem(CLE_RELEVE, "1");
    } catch {
      /* stockage refuse : pas de releve */
    }
    void router.push(data?.user ? "/en/profile/me" : "/en/my-list");
  };
  return (
    <>
      <Head>
        <title>Essai de la barre</title>
        <meta name="robots" content="noindex" />
      </Head>
      <main className="mx-auto flex min-h-screen max-w-[640px] flex-col gap-4 px-4 pb-28 pt-[max(24px,env(safe-area-inset-top))] font-karla text-[15px] leading-relaxed text-white/80">
        <h1 className="font-outfit text-2xl font-bold text-white">Essai de la barre du profil</h1>
        <p>Un petit cadre s’affiche sur le profil. Tire la barre de droite, lâche : il donne les mesures du geste.</p>
        <p>Le bouton « Flou » du cadre remet l’ancien comportement. Compare les deux sur le même onglet, et envoie-moi une capture de chaque.</p>
        <button type="button" onClick={lance} className="min-h-[48px] w-full rounded-xl bg-action font-bold text-white">
          Ouvrir mon profil
        </button>
      </main>
    </>
  );
}
