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
import PreviewBody from "./PreviewBody";

const TrailerTile = dynamic(() => import("@/components/anime/v2/TrailerTile"), { ssr: false });
const ListEditor = dynamic(() => import("@/components/shared/listEditor"), { ssr: false });

/**
 * L'appui long sur un anime, au doigt : la carte du PC, montee du bas de l'ecran
 * (24/12/2026, Luc : « la meme interface »). Meme contenu (PreviewBody), la
 * bande-annonce qui part seule, et les lumieres d'ambiance sur le bord
 * haut du panneau, le seul par ou elles puissent sortir.
 */
export default function PreviewSheet({ id, onClosed }: { id: number; onClosed: () => void }) {
  const { t } = useTranslation();
  const { data: session } = useSession();
  const pref = useTitlePref();
  const router = useRouter();
  const [vue, setVue] = useState<"apercu" | "liste" | "fini">("apercu");
  const [lumiere, setLumiere] = useState<HTMLElement | null>(null);
  const [data, setData] = useState<PreviewData | null>(() => peekPreview(id) ?? null);
  useEffect(() => {
    let vivant = true;
    void fetchPreview(id).then((d) => vivant && d && setData(d));
    return () => {
      vivant = false;
    };
  }, [id]);
  /* L'iframe attend que le panneau soit en place : la monter pendant qu'il monte le
     faisait saccader. */
  const [pose, setPose] = useState(false);
  useEffect(() => {
    const tm = window.setTimeout(() => setPose(true), 380);
    return () => window.clearTimeout(tm);
  }, []);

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

  return (
    <>
      <Sheet
        open={vue === "apercu"}
        onClose={() => setVue("fini")}
        onExited={() => vue === "fini" && onClosed()}
        label={title || t("preview.moreInfo")}
        bareHeader
        handle={false}
        contentClassName="as-apercu"
        behind={<div ref={setLumiere} className="as-apercu-lumiere" aria-hidden />}
      >
        <div className="as-apercu-image">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {image && <img src={image} alt="" />}
          {data?.trailer?.id && !bloquee && pose && vue === "apercu" && (
            <TrailerTile ytId={data.trailer.id} thumb={image} title={title} simple auto lumiere={lumiere} />
          )}
          <div className="as-preview-videofade" aria-hidden />
        </div>
        <div className="as-apercu-corps" onClickCapture={suis}>
          <PreviewBody id={id} data={data} token={(session as any)?.user?.token ?? null} onOpenList={() => data && setVue("liste")} />
        </div>
      </Sheet>
      {vue === "liste" && data && (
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
