import { useRouter } from "next/router";
import dynamic from "next/dynamic";
import { useSession } from "next-auth/react";
import { useEffect, useState, type MouseEvent } from "react";
import { useTranslation } from "react-i18next";

import Sheet from "@/components/mobile/Sheet";
import { peekLocalEntry } from "@/lib/list/localList";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";
import { fetchPreview, peekPreview, type PreviewData } from "@/lib/preview/previewStore";
import { isTrailerBlocked } from "@/lib/preview/trailerBlocked";
import { reglageTrailer } from "@/lib/player/trailerSobre";
import { getDataSaver } from "@/lib/prefs/dataSaver";
import ApercuVideo from "./ApercuVideo";
import PreviewBody from "./PreviewBody";

/** Apres le reste de la page (le composant lui-meme n'arrive qu'apres `load`). */
const PREPARE_MS = 2500;

const ListEditor = dynamic(() => import("@/components/shared/listEditor"), { ssr: false });

/**
 * L'appui long sur un anime, au doigt : la carte du PC, montee du bas de l'ecran
 * (24/12/2026, Luc : « la meme interface »). Meme contenu (PreviewBody), la
 * bande-annonce qui part seule, et les lumieres d'ambiance sur le bord
 * haut du panneau, le seul par ou elles puissent sortir.
 *
 * Le panneau reste monte, cache, d'un appui long a l'autre (26/12/2026) : son lecteur garde
 * ainsi le droit au son (ApercuVideo).
 */
export default function PreviewSheet({ id: demande, onClosed }: { id: number | null; onClosed: () => void }) {
  /* Le lecteur se prepare quand la page est calme, pour etre pret au premier appui. Pas sous
     Economie de donnees, ni si l'iPhone a deja ferme la page pendant une bande-annonce. */
  const [prepare, setPrepare] = useState(false);
  useEffect(() => {
    if (prepare) return;
    if (demande) return setPrepare(true);
    if (getDataSaver() || reglageTrailer().tuee) return;
    const tm = window.setTimeout(() => setPrepare(true), PREPARE_MS);
    return () => window.clearTimeout(tm);
  }, [prepare, demande]);
  const [id, setId] = useState(demande ?? 0);
  const { t } = useTranslation();
  const { data: session } = useSession();
  const pref = useTitlePref();
  const router = useRouter();
  const [vue, setVue] = useState<"apercu" | "liste" | "fini">("apercu");
  const [lumiere, setLumiere] = useState<HTMLElement | null>(null);
  const [data, setData] = useState<PreviewData | null>(() => peekPreview(id) ?? null);
  if (demande && demande !== id) {
    setId(demande);
    setData(peekPreview(demande) ?? null);
  }
  useEffect(() => setVue("apercu"), [demande]);
  useEffect(() => {
    if (!id) return;
    let vivant = true;
    void fetchPreview(id).then((d) => vivant && d && setData(d));
    return () => {
      vivant = false;
    };
  }, [id]);
  /* La video attend que le panneau soit en place : la lancer pendant qu'il monte le
     faisait saccader. */
  const [pose, setPose] = useState(false);
  useEffect(() => {
    setPose(false);
    if (!demande) return;
    const tm = window.setTimeout(() => setPose(true), 380);
    return () => window.clearTimeout(tm);
  }, [demande]);

  const title = data?.title ? pickTitle(data.title, pref) || "" : "";
  const bloquee = !!data?.trailer?.id && isTrailerBlocked(data.trailer.id);
  const image = data?.bannerImage ?? data?.coverImage?.extraLarge ?? data?.coverImage?.large ?? null;
  const entry = peekLocalEntry(id);

  /* Un panneau garde ses clics pour lui, et la fiche en pop-up y lirait un refus
     (lib/fiche/popupLinks) : les liens de la carte passent par le routeur. */
  const suis = (e: MouseEvent) => {
    const lien = (e.target as Element).closest("a[href]");
    if (!lien) return;
    e.preventDefault();
    e.stopPropagation();
    void router.push(lien.getAttribute("href")!);
    setVue("fini");
  };

  const ouvert = !!demande && vue === "apercu";
  if (!prepare && !demande) return null;
  return (
    <>
      <Sheet
        garde
        open={ouvert}
        onClose={() => setVue("fini")}
        onExited={() => vue !== "liste" && onClosed()}
        label={title || t("preview.moreInfo")}
        bareHeader
        handle={false}
        contentClassName="as-apercu"
        behind={<div ref={setLumiere} className="as-apercu-lumiere" aria-hidden />}
      >
        <div className="as-apercu-image">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {image && <img src={image} alt="" />}
          <ApercuVideo ytId={ouvert && pose && data?.trailer?.id && !bloquee ? data.trailer.id : null} image={image} lumiere={lumiere} />
          <div className="as-preview-videofade" aria-hidden />
        </div>
        <div className="as-apercu-corps" onClickCapture={suis}>
          {!!id && <PreviewBody key={id} id={id} data={data} token={(session as any)?.user?.token ?? null} onOpenList={() => data && setVue("liste")} />}
        </div>
      </Sheet>
      {!!demande && vue === "liste" && data && (
        <ListEditor
          animeId={id}
          session={session as any}
          stats={entry?.status || undefined}
          prg={entry?.progress ?? 0}
          max={data.episodes ?? undefined}
          // L'editeur attend la fiche entiere ; il n'y lit que id, titre,
          // episodes et affiche, tous dans l'apercu.
          info={data as any}
          close={onClosed}
        />
      )}
    </>
  );
}
