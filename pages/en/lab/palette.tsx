import Head from "next/head";
import { useEffect } from "react";
import Fiche, { getServerSideProps as ficheProps } from "../anime/[...id]";
import styles from "@/components/lab/palette.module.css";

/** Violet Evergarden, le seul titre de cet essai. */
const ANIME_ID = "21827";

/** Essai de palette : la vraie fiche, recoloree par components/lab/palette.module.css.
 *  Non indexee, sans lien public. */
export default function LabPalette({ fiche }: { fiche: any }) {
  /* Sur <body> aussi : les fenetres (OP/ED, notes, graphe plein ecran) sont
     rendues hors de ce <div>. */
  useEffect(() => {
    document.body.classList.add(styles.palette);
    return () => document.body.classList.remove(styles.palette);
  }, []);

  return (
    <div className={styles.palette}>
      <Fiche {...fiche} />
      <Head>
        <meta key="robots" name="robots" content="noindex" />
      </Head>
    </div>
  );
}

export async function getServerSideProps(ctx: any) {
  const r: any = await ficheProps({ ...ctx, query: { ...ctx.query, id: [ANIME_ID] } });
  /* Rangees sous `fiche` : a la racine, PageCloseButton y lit `info.id` et confie
     la page a la pop-up (adoptFiche), qui la remplace par la fiche normale sur
     l'accueil, sans la palette. */
  return "props" in r ? { props: { fiche: r.props } } : r;
}
