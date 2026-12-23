import { useRouter } from "next/router";
import dynamic from "next/dynamic";
import { useSession } from "next-auth/react";
import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ArrowTopRightOnSquareIcon, LinkIcon, PlusIcon, ShareIcon } from "@heroicons/react/24/outline";

import Sheet from "@/components/mobile/Sheet";
import { statusLabel } from "@/components/anime/v2/helpers";
import { useTranslatedText } from "@/lib/i18n/useTranslatedText";
import { peekLocalEntry } from "@/lib/list/localList";
import { notify } from "@/lib/notifications/noticeStore";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";
import { fetchPreview, peekPreview, type PreviewData } from "@/lib/preview/previewStore";
import { isTrailerBlocked } from "@/lib/preview/trailerBlocked";

const TrailerTile = dynamic(() => import("@/components/anime/v2/TrailerTile"), { ssr: false });
const ListEditor = dynamic(() => import("@/components/shared/listEditor"), { ssr: false });

/**
 * L'appui long sur un anime, au doigt (24/12/2026, Luc : « j'ai envie d'ouvrir
 * l'anime pour pouvoir le partager »). Un panneau du bas a la place de la carte
 * flottante du PC : l'image et sa bande-annonce, qui ne part que si on la lance,
 * puis ce qu'offre le menu d'un lien.
 */
export default function PreviewSheet({ id, onClosed }: { id: number; onClosed: () => void }) {
  const { t } = useTranslation();
  const { data: session } = useSession();
  const pref = useTitlePref();
  const router = useRouter();
  const [vue, setVue] = useState<"apercu" | "liste" | "fini">("apercu");
  const [data, setData] = useState<PreviewData | null>(() => peekPreview(id) ?? null);
  useEffect(() => {
    let vivant = true;
    void fetchPreview(id).then((d) => vivant && d && setData(d));
    return () => {
      vivant = false;
    };
  }, [id]);

  const title = data?.title ? pickTitle(data.title, pref) || "" : "";
  const resume = useTranslatedText(data?.description ?? "");
  const bloquee = !!data?.trailer?.id && isTrailerBlocked(data.trailer.id);
  const image = data?.bannerImage ?? data?.coverImage?.extraLarge ?? data?.coverImage?.large ?? null;
  const entry = peekLocalEntry(id);
  const adresse = () => `${window.location.origin}/en/anime/${id}`;
  const fini = () => setVue("fini");

  const copie = () => {
    import("@/lib/badges/facts").then((f) => f.recordFlag("copyLink")).catch(() => {});
    navigator.clipboard
      ?.writeText(adresse())
      .then(() => notify.success(t("anime.linkCopied")))
      .catch(() => {});
    fini();
  };
  const partage = () => {
    if (!navigator.share) return copie();
    import("@/lib/badges/facts").then((f) => f.recordFlag("copyLink")).catch(() => {});
    navigator.share({ title, url: adresse() }).then(fini, () => {});
  };

  const infos = data
    ? [data.format?.replace(/_/g, " "), data.seasonYear, data.episodes ? t("preview.episodeCount", { count: data.episodes }) : null, data.status ? statusLabel(t, data.status) : null].filter(Boolean)
    : [];

  return (
    <>
      <Sheet
        open={vue === "apercu"}
        onClose={fini}
        onExited={() => vue === "fini" && onClosed()}
        label={title || t("preview.moreInfo")}
        bareHeader
        contentClassName="as-apercu"
      >
        <div className="as-apercu-image">
          {data?.trailer?.id && !bloquee ? (
            <TrailerTile ytId={data.trailer.id} thumb={image} title={title} simple />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            image && <img src={image} alt="" />
          )}
        </div>
        <div className="px-5 pt-4">
          <h2 className="line-clamp-2 min-h-[26px] font-outfit text-xl font-bold leading-[26px]">{title}</h2>
          <p className="mt-1 flex min-h-[20px] flex-wrap items-center gap-x-2 text-[13px] text-white/60">
            {data?.averageScore != null && <b className="text-[#f5b942]">★ {(data.averageScore / 10).toFixed(2)}</b>}
            <span>{infos.join(" · ")}</span>
          </p>
          <p className="mt-2 line-clamp-3 min-h-[60px] text-sm leading-5 text-white/75">{resume}</p>
        </div>
        <div className="mt-3 border-t border-white/10 px-2 py-2">
          {/* Pas un lien : un panneau garde ses clics pour lui, et la fiche en
              pop-up y lirait un refus (lib/fiche/popupLinks). */}
          <Ligne
            I={ArrowTopRightOnSquareIcon}
            onClick={() => {
              void router.push(`/en/anime/${id}`);
              fini();
            }}
          >
            {t("preview.open")}
          </Ligne>
          <Ligne I={ShareIcon} onClick={partage}>{t("anime.share")}</Ligne>
          <Ligne I={LinkIcon} onClick={copie}>{t("preview.copyLink")}</Ligne>
          <Ligne I={PlusIcon} onClick={() => data && setVue("liste")}>{t(entry?.status ? "preview.editEntry" : "preview.addToMyList")}</Ligne>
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

function Icone({ I }: { I: typeof LinkIcon }) {
  return <I className="h-6 w-6 shrink-0 text-white/70" aria-hidden />;
}

function Ligne({ I, onClick, children }: { I: typeof LinkIcon; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="as-apercu-ligne">
      <Icone I={I} />
      {children}
    </button>
  );
}
