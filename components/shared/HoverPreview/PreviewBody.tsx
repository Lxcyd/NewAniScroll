import Link from "next/link";
import { useTranslation } from "react-i18next";
import { MdInfoOutline, MdPlayArrow } from "react-icons/md";

import { statusLabel } from "@/components/anime/v2/helpers";
import { toggleFavourite, useIsFavourite } from "@/lib/anilist/favouritesCache";
import { genreLabel } from "@/lib/i18n/genreLabel";
import { useTranslatedText } from "@/lib/i18n/useTranslatedText";
import { peekLocalEntry, useLocalList } from "@/lib/list/localList";
import { notify } from "@/lib/notifications/noticeStore";
import { animeHref } from "@/lib/prefs/clickTarget";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";
import type { PreviewData } from "@/lib/preview/previewStore";

/**
 * Tout ce que l'apercu dit SOUS l'image : titre, boutons, chiffres, genres, resume.
 * Un seul code pour la carte au survol (PreviewCard) et le panneau du telephone
 * (PreviewSheet) : « exactement les memes boutons » (24/12/2026, Luc).
 */
export default function PreviewBody({
  id,
  data,
  token,
  surface,
  onOpenList,
}: {
  id: number;
  data: PreviewData | null;
  token: string | null;
  /** Fond de la carte ; aucun dans un panneau, qui a le sien. */
  surface?: string;
  onOpenList: (e: React.MouseEvent) => void;
}) {
  const { t } = useTranslation();
  const titlePref = useTitlePref();
  // Local list state drives the play-button label and the bookmark fill, the
  // same way Hayase reads its auth aggregator.
  useLocalList();
  const entry = peekLocalEntry(id);
  const fav = useIsFavourite(id, token);
  const title = data ? pickTitle(data.title, titlePref) : "";
  const description = useTranslatedText(data?.description ?? "");

  /*
   * The info page's episode cell: "5/12 EP", or just "12 EP", with the runtime
   * beside it. The card used to phrase this its own way ("12 Episodes",
   * "3 / 12 Episodes") — two vocabularies for one fact, on two surfaces the
   * visitor moves between in one click.
   */
  // Copied from Hero, deliberately, rather than approximated: while a show is
  // airing the total is often unknown, and the honest count is what HAS aired —
  // "1173+", not "? EP". `nextAiringEpisode.episode` is the NEXT one, so aired
  // so far is that minus one.
  const airedSoFar = data?.nextAiringEpisode?.episode
    ? Math.max(0, data.nextAiringEpisode.episode - 1)
    : null;
  const isAiring = data?.status === "RELEASING";
  const epLabel = isAiring
    ? airedSoFar != null && data?.episodes
      ? `${airedSoFar}/${data.episodes}`
      : airedSoFar != null
      ? `${airedSoFar}+`
      : data?.episodes
      ? `${data.episodes}`
      : "N/A"
    : data?.episodes
    ? `${data.episodes}`
    : "N/A";
  const durLabel = data?.duration ? `EP · ${data.duration}min` : "EP";

  const playLabel =
    entry?.status === "COMPLETED"
      ? t("preview.rewatch")
      : entry?.status === "CURRENT" ||
        entry?.status === "REPEATING" ||
        entry?.status === "PAUSED"
      ? t("preview.continue")
      : t("preview.watchNow");

  const onFav = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!token) {
      notify.error(t("preview.signInForFavourites"));
      return;
    }
    await toggleFavourite(id, token);
  };

  return (
    <div
      className="flex min-h-0 w-full flex-1 flex-col px-4 pb-4 font-karla"
      style={surface ? { background: surface } : undefined}
    >
      <Link
        href={`/en/anime/${id}`}
        title={title}
        className="inline-block w-full truncate pt-2.5 font-outfit text-[17px] font-bold leading-tight text-white"
      >
        {title || " "}
      </Link>

      <div className="mt-2.5 flex flex-row">
        <Link
          href={animeHref(id, "watch")}
          className="flex grow items-center justify-center gap-2 font-outfit text-[11px] font-bold uppercase tracking-[0.12em] text-white transition-opacity hover:opacity-90"
          style={{
            borderRadius: 11,
            padding: "9px 14px",
            background:
              "linear-gradient(135deg, var(--brand-primary, #ff3b5c) 0%, color-mix(in srgb, var(--brand-primary, #e8294b) 82%, #000) 100%)",
            boxShadow:
              "0 10px 24px -12px color-mix(in srgb, var(--brand-primary, #ff3b5c) 70%, transparent), inset 0 1px 0 rgba(255,255,255,0.2)",
          }}
        >
          <MdPlayArrow size={16} />
          {playLabel}
        </Link>

        {/* Left of the heart and wearing a real button's outline, unlike the
            two bare glyphs after it. It leads somewhere — a whole page —
            while they toggle a state in place, and a control that navigates
            should not look like a control that ticks a box. Same radius and
            padding as the CTA beside it, in the neutral treatment the info
            page gives its secondary actions. */}
        <Link
          href={`/en/anime/${id}`}
          aria-label={t("preview.moreInfo")}
          title={t("preview.moreInfo")}
          className="ml-2 flex items-center justify-center text-white/85 transition-colors hover:text-white"
          style={{
            borderRadius: 11,
            padding: "9px 11px",
            background: "rgba(255,255,255,0.05)",
            border: "1px solid rgba(255,255,255,0.14)",
          }}
        >
          <MdInfoOutline size={18} />
        </Link>

        <button
          type="button"
          onClick={onFav}
          aria-label={t(fav ? "anime.removeFromFavourites" : "anime.addToFavourites")}
          title={t(fav ? "anime.removeFromFavourites" : "anime.addToFavourites")}
          className="as-preview-iconbtn ml-2"
          data-on={fav ? "true" : "false"}
        >
          {/* The info page's heart, path for path — same silhouette in both
              places or the same action reads as two different features. */}
          <svg
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill={fav ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth={2}
            style={{ transition: "fill .2s ease" }}
          >
            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
          </svg>
        </button>

        <button
          type="button"
          onClick={onOpenList}
          aria-label={t("preview.editList")}
          title={t("preview.editList")}
          className="as-preview-iconbtn ml-1"
          // Filled while the anime IS on a list, hollow otherwise — the
          // bookmark says its own state, so the button needs no label.
          style={entry?.status ? { color: "#ffffff" } : undefined}
        >
          {/* Material "bookmark" / "bookmark_border", 24px grid. */}
          <svg width="18" height="18" viewBox="0 -960 960 960" fill="currentColor">
            {entry?.status ? (
              <path d="M200-120v-640q0-33 23.5-56.5T280-840h400q33 0 56.5 23.5T760-760v640L480-240 200-120Z" />
            ) : (
              <path d="M200-120v-640q0-33 23.5-56.5T280-840h400q33 0 56.5 23.5T760-760v640L480-240 200-120Zm80-122 200-86 200 86v-518H280v518Zm0-518h400-400Z" />
            )}
          </svg>
        </button>

      </div>

      {/* The info page's stats row and chips, at card scale — same icons,
          same colours, same wording, and the same order (score, favourites,
          episodes). A preview OF a page that phrases its facts differently
          is two designs for one thing.

          The whole block is one link to that page: these are the numbers
          you read to decide, so reading them is the moment you'd want more,
          and a 300 px strip is a far easier target than any button on it. */}
      <Link
        href={`/en/anime/${id}`}
        title={t("preview.moreInfo")}
        className="block pb-1 pt-3 transition-opacity hover:opacity-90"
      >
        <div className="flex items-center justify-center gap-4">
          {data?.averageScore != null && (
            <>
              <div className="flex flex-col items-center gap-1 text-center">
                <div className="flex items-center gap-1.5">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="#f6c544">
                    <polygon points="12 2 15 9 22 9 17 14 19 21 12 17 5 21 7 14 2 9 9 9" />
                  </svg>
                  {/* AniList scores out of 100, the info page shows /10. */}
                  <span className="display text-[15px] font-bold leading-none text-[#f6c544]">
                    {(data.averageScore / 10).toFixed(2)}
                  </span>
                  <span className="text-[10px] font-medium text-white/45">/10</span>
                </div>
                <div className="text-[8.5px] font-semibold tracking-[0.1em] text-white/40">
                  {data.ratingRank
                    ? t("anime.rated", { rank: data.ratingRank }).toUpperCase()
                    : t("anime.average").toUpperCase()}
                </div>
              </div>
              <div className="h-7 w-px bg-white/10" />
            </>
          )}

          {data?.favourites != null && (
            <>
              <div className="flex flex-col items-center gap-1 text-center">
                <div className="flex items-center gap-1.5">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="#ff3b5c">
                    <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                  </svg>
                  <span className="display text-[15px] font-bold leading-none text-white">
                    {data.favourites.toLocaleString()}
                  </span>
                </div>
                <div className="text-[8.5px] font-semibold tracking-[0.1em] text-white/40">
                  {t("preview.favourites")}
                </div>
              </div>
              <div className="h-7 w-px bg-white/10" />
            </>
          )}

          <div className="flex flex-col items-center gap-1 text-center">
            <div className="flex items-center gap-1.5 text-white">
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
              >
                <rect x="3" y="5" width="18" height="14" rx="2" />
                <path d="m10 9 5 3-5 3z" fill="currentColor" />
              </svg>
              <span className="display text-[15px] font-bold leading-none">{epLabel}</span>
              <span className="text-[10px] font-medium text-white/45">{durLabel}</span>
            </div>
            <div className="text-[8.5px] font-semibold tracking-[0.1em] text-white/40">
              {statusLabel(t, data?.status ?? null).toUpperCase()}
            </div>
          </div>
        </div>

        {(data?.genres?.length || data?.studios?.length) && (
          <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5">
            {(data?.genres || []).slice(0, 3).map((g) => (
              <span
                key={g}
                className="rounded-full px-2 py-[3px] text-[10px] font-semibold"
                style={{
                  background:
                    "color-mix(in srgb, var(--brand-primary, #ff3b5c) 12%, transparent)",
                  border:
                    "1px solid color-mix(in srgb, var(--brand-primary, #ff3b5c) 35%, transparent)",
                  color: "color-mix(in srgb, var(--brand-primary, #ff7a91) 75%, #fff)",
                }}
              >
                {genreLabel(t, g)}
              </span>
            ))}
            {(data?.studios || []).slice(0, 1).map((s) => (
              <span
                key={s}
                className="max-w-[46%] truncate rounded-full px-2 py-[3px] text-[10px] font-semibold"
                style={{
                  background: "rgba(74,143,255,0.1)",
                  border: "1px solid rgba(74,143,255,0.3)",
                  color: "#7ec8ff",
                }}
              >
                {s}
              </span>
            ))}
          </div>
        )}
      </Link>

      {/* The synopsis fills whatever the rest of the card left it, and fades
          out where it runs out of room.

          It used to be a three-line clamp with a matching max-height, and
          that is what put an ellipsis on a card with empty space under it:
          a clamp counts LINES, so it cuts at three whether the box had room
          for four or for eight. Since the block now grows (`flex-1`), the
          honest instruction is "use the space you have".

          `safe center` is what lets it be centred without that costing
          anything when it doesn't fit: a short synopsis sits in the middle
          of the space it was given instead of hanging off the chips with a
          gap under it, and a long one falls back to starting at the top —
          plain `center` would push its first lines out of the box, hiding
          the beginning of the text to keep it symmetrical. */}
      <Link
        href={`/en/anime/${id}`}
        className="flex min-h-0 w-full flex-1 overflow-hidden text-[.72rem] leading-[1.45] text-white/50 transition-colors hover:text-white/75"
        style={{ alignItems: "safe center" }}
      >
        {description}
      </Link>
    </div>
  );
}
