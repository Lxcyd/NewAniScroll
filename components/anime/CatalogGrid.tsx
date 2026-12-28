/**
 * The paged "browse a catalog sort" page — /en/anime/popular and
 * /en/anime/trending.
 *
 * Those two files were 147 and 145 lines of the same code: same fetch loop
 * against /api/v2/catalog/[sort], same infinite scroll, same grid, same
 * skeleton, same "Load More" past page 5. Everything that actually differed
 * fits in the props below (the sort key, the heading, the meta description) —
 * plus one stray `mt-5` on trending's Load More button, which was drift, not
 * intent, and is gone.
 */

import { ChevronLeftIcon } from "@heroicons/react/24/solid";
import Head from "next/head";
import Image from "next/image";
import Link from "next/link";
import { Fragment, useEffect, useState } from "react";
import Skeleton from "react-loading-skeleton";
import { useTranslation } from "react-i18next";

import Footer from "@/components/shared/footer";
import MobileNav from "@/components/shared/MobileNav";
import { useInfiniteScroll } from "@/lib/hooks/useInfiniteScroll";
import { cardSrcSet, coverUrl } from "@/lib/images/cover";
import { animeHref, useClickTarget } from "@/lib/prefs/clickTarget";
import { previewAnchor } from "@/lib/preview/anchor";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";

/** Pages past this need an explicit click, so scrolling can't page forever. */
const AUTO_PAGES = 5;

type Props = {
  /** Catalog sort — the [sort] segment of /api/v2/catalog/[sort]. */
  sort: "popular" | "trending";
  /** i18n key for the page heading. */
  headingKey: string;
  /** <meta name="title"> value. */
  metaTitle: string;
  /** <meta name="description"> value. */
  metaDescription: string;
};

export default function CatalogGrid({
  sort,
  headingKey,
  metaTitle,
  metaDescription,
}: Props) {
  const titlePref = useTitlePref();
  const clickTarget = useClickTarget();
  const { t } = useTranslation();
  const [data, setData] = useState<any[] | null>(null);
  const [page, setPage] = useState(1);
  const [nextPage, setNextPage] = useState(true);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    const fetchData = async () => {
      // Server-cached endpoint (1h Redis TTL) — see /api/v2/catalog/[sort].ts.
      // N concurrent visitors share a single AniList round-trip instead of each
      // browser burning its own AniList rate-limit quota.
      const res = await fetch(`/api/v2/catalog/${sort}?page=${page}`);
      const get = await res.json();
      const media = get?.media || [];
      if (media.length === 0) {
        setNextPage(false);
      } else if (page > 1) {
        setData((prevData) => [...(prevData ?? []), ...media]);
        setNextPage(!!get?.hasNextPage);
      } else {
        setData(media);
        setNextPage(!!get?.hasNextPage);
      }
      setLoading(false);
    };
    fetchData();
  }, [page, sort]);

  useInfiniteScroll(
    () => setPage((prevPage) => prevPage + 1),
    page <= AUTO_PAGES && !!nextPage,
  );

  return (
    <Fragment>
      <Head>
        <title>AniScroll • Beta</title>
        <meta name="title" content={metaTitle} />
        <meta name="description" content={metaDescription} />
      </Head>
      <MobileNav />
      <main className="as-bleed flex flex-col gap-2 items-center min-h-screen w-screen px-2 relative pb-10">
        <div className="as-fixed-head z-50 bg-primary pt-[calc(1.25rem+env(safe-area-inset-top))] pb-3 shadow-md shadow-primary w-full fixed top-0 px-3">
          <Link href="/en" className="as-back flex gap-2 items-center font-karla">
            <ChevronLeftIcon className="w-5 h-5" />
            <h1 className="text-xl">{t(headingKey)}</h1>
          </Link>
        </div>
        <div className="as-catalogue grid grid-cols-2 xs:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-6 gap-3 max-w-6xl pt-[calc(4rem+env(safe-area-inset-top))] lg:pt-16">
          {data?.map((i, index) => (
            <div
              key={index}
              /* Les cartes arrivent toutes cote client (page 1 comprise) : en
                 cascade, par lot (plan fluidite, 07/12/2026). */
              className="as-stagger flex flex-col items-center w-[150px] lg:w-[180px]"
              style={{ ["--i" as any]: index % 24 }}
              {...previewAnchor(i.id)}
            >
              <Link
                href={animeHref(i.id, clickTarget)}
                className="p-2"
                title={pickTitle(i.title, titlePref)}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  loading="lazy"
                  decoding="async"
                  src={coverUrl(i.coverImage, "card") || ""}
                  srcSet={cardSrcSet(i.coverImage)}
                  alt={pickTitle(i.title, titlePref)}
                  width={500}
                  height={500}
                  className="w-[140px] h-[190px] lg:w-[170px] lg:h-[230px] object-cover rounded hover:scale-105 scale-100 transition-transform duration-200 ease-out"
                />
              </Link>
              <Link
                href={animeHref(i.id, clickTarget)}
                className="w-full px-2"
                title={pickTitle(i.title, titlePref)}
              >
                <h1 className="font-karla font-bold xl:text-base text-[15px] line-clamp-2">
                  {i.status === "RELEASING" ? (
                    <span className="dots bg-green-500" />
                  ) : i.status === "NOT_YET_RELEASED" ? (
                    <span className="dots bg-red-500" />
                  ) : null}
                  {pickTitle(i.title, titlePref)}
                </h1>
              </Link>
            </div>
          ))}

          {loading &&
            [1, 2, 4, 5, 6, 7, 8].map((item) => (
              <div
                key={item}
                className="flex flex-col items-center w-[150px] lg:w-[180px]"
              >
                <div className="w-full p-2">
                  <Skeleton className="w-[140px] h-[190px] lg:w-[170px] lg:h-[230px] rounded" />
                </div>
                <div className="w-full px-2">
                  <Skeleton width={80} height={20} />
                </div>
              </div>
            ))}
        </div>
        {!loading && page > AUTO_PAGES && nextPage && (
          <button
            onClick={() => setPage((p) => p + 1)}
            className="bg-secondary xl:w-[30%] w-[80%] h-10 rounded-md"
          >
            Load More
          </button>
        )}
      </main>
      <Footer />
    </Fragment>
  );
}
