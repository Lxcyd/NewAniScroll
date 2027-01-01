import type { GetServerSideProps } from "next";
import Head from "next/head";
import { useRouter } from "next/router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import Entete, { type Section } from "@/components/programme/Entete";
import Semaine from "@/components/programme/Semaine";
import { Navbar } from "@/components/shared/NavBar";
import PageScrollbar from "@/components/shared/PageScrollbar";
import Footer from "@/components/shared/footer";
import Annee from "@/components/sorties/Annee";
import { anilistFetch } from "@/lib/anilist/anilistFetch";
import { scheduleQuery } from "@/lib/graphql/query";
import { allege, type Diffusion } from "@/lib/programme/semaine";
import { redis } from "@/lib/redis";
import { ANNEE, type Sortie } from "@/lib/sorties";

/* v3 : a plat, avec la banniere ; les jours se rangent chez le visiteur, a son heure. */
const CLE_PROGRAMME = "new_schedule:v3";
const JOUR = 86_400;

/** Jusqu'a minuit au Japon : c'est la que la journee du programme change. */
const jusquaMinuitJapon = () => JOUR - ((Math.floor(Date.now() / 1000) + 9 * 3600) % JOUR);

/**
 * La semaine, de la copie Redis ou d'AniList. `entiere` : lue JUSQU'AU BOUT. Une page refusee au milieu (429,
 * panne) laisserait une semaine amputee : elle n'est alors gardee ni dans Redis ni longtemps au bord.
 */
async function laSemaine(): Promise<{ l: Diffusion[]; entiere: boolean }> {
  // Un Redis en panne est une absence de copie, jamais une erreur.
  const copie = await redis?.get(CLE_PROGRAMME).catch(() => null);
  if (copie) {
    try {
      const l = JSON.parse(copie);
      if (Array.isArray(l) && l.length) return { l, entiere: true };
    } catch {
      /* copie illisible : on relit AniList */
    }
  }
  /* Le visiteur montre sept jours depuis hier, a SON heure, et peut lire une copie de la veille (Redis, puis le
     bord) : deux jours avant et huit apres couvrent tous les fuseaux. */
  const minuit = Math.floor(Date.now() / 1000 / JOUR) * JOUR;
  const lus: any[] = [];
  let entiere = false;
  // Huit a dix pages ; le plafond arrete une pagination qui ne finirait pas.
  for (let page = 1; page <= 20; page++) {
    const json: any = await anilistFetch({
      query: scheduleQuery,
      variables: { weekStart: minuit - 2 * JOUR, weekEnd: minuit + 8 * JOUR, page },
      label: `schedule:${page}`,
      // La semaine entiere est gardee plus bas : pas de copie par page.
      cacheSuccess: false,
    }).catch(() => null);
    const pg = json?.data?.Page;
    if (!pg) break;
    const l = Array.isArray(pg.airingSchedules) ? pg.airingSchedules : [];
    lus.push(...l);
    if (!l.length || pg.pageInfo?.hasNextPage === false) {
      entiere = true;
      break;
    }
  }
  const l = allege(lus);
  entiere &&= l.length > 0;
  if (entiere) await redis?.set(CLE_PROGRAMME, JSON.stringify(l), "EX", jusquaMinuitJapon()).catch(() => {});
  return { l, entiere };
}

/* La meme page pour tous : le bord la garde une heure. Une semaine vide ou amputee n'y reste que deux minutes
   (panne d'AniList du 02/09/2026 : une page vide servie une heure, puis refaite vide). */
export const getServerSideProps: GetServerSideProps = async ({ res }) => {
  const { aJour } = await import("@/lib/sorties/aJour");
  const [{ l, entiere }, sorties] = await Promise.all([laSemaine(), aJour()]);
  res.setHeader("Cache-Control", "public, max-age=60");
  res.setHeader("CDN-Cache-Control", entiere ? "public, s-maxage=3600, stale-while-revalidate=86400" : "public, s-maxage=120, stale-while-revalidate=300");
  return { props: { diffusions: l, sorties: sorties.l, ceMois: new Date().getMonth() + 1 } };
};

const sectionDe = (adresse: string): Section => (new URLSearchParams(adresse.split("#")[0].split("?")[1]).get("vue") === "annee" ? "annee" : "semaine");

/** LE PROGRAMME (docs/COMPOSANTS.md ; Luc, 02/01/2027) : « Semaine », qui sort quel jour et a quelle heure, et
    « Annee » (`?vue=annee`), toutes les sorties. L'ancienne page des sorties y mene (next.config.js). */
export default function Programme({ diffusions, sorties, ceMois }: { diffusions: Diffusion[]; sorties: Sortie[]; ceMois: number }) {
  const { t } = useTranslation();
  const router = useRouter();
  const [section, setSection] = useState<Section>(() => (router.query.vue === "annee" ? "annee" : "semaine"));
  // Un lien du site, ou Retour. Une fiche ouverte par-dessus change l'adresse sans quitter la page : rien ne bouge.
  useEffect(() => {
    if (/^\/(?:en|fr)\/schedule\/?(?:[?#]|$)/.test(router.asPath)) setSection(sectionDe(router.asPath));
  }, [router.asPath]);
  const choisit = (s: Section) => {
    if (s === section) return;
    setSection(s);
    const ici = router.asPath.split(/[?#]/)[0];
    void router.replace(s === "annee" ? `${ici}?vue=annee` : ici, undefined, { shallow: true, scroll: false });
  };
  const titre = section === "annee" ? t("sorties.titre", { an: ANNEE }) : t("nav.schedule");
  return (
    <>
      <Head>
        <title>{`${titre} • AniScroll`}</title>
        <meta name="description" content="AniScroll is a website where you can find all the information about your favorite anime and manga." />
        <meta name="robots" content="index, follow" />
        <meta name="og:title" property="og:title" content="AniScroll - Schedule" />
        <meta property="og:type" content="website" />
        <meta property="og:image" content="/logo.png" />
        <meta property="og:site_name" content="AniScroll" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content="AniScroll - Schedule" />
        <meta name="twitter:image" content="/logo.png" />
      </Head>
      <Navbar />
      <PageScrollbar touch />
      <main className="as-pg as-bleed">
        <Entete section={section} choisit={choisit} />
        {section === "annee" ? <Annee sorties={sorties} ceMois={ceMois} /> : <Semaine diffusions={diffusions} sorties={sorties} />}
      </main>
      <Footer />
    </>
  );
}
