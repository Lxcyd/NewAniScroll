// @ts-nocheck

import Image from "next/image";
// `m` + LazyMotion(domAnimation): only initial/whileInView are used here — see
// the home page for why this beats `motion`.
import { cubicBezier, m, LazyMotion, domAnimation } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { CalendarIcon } from "@heroicons/react/24/solid";
import { ClockIcon } from "@heroicons/react/24/outline";
import { timeStamptoAMPM, timeStamptoHour } from "@/lib/utils/getTimes";
import {
  filterFormattedSchedule,
  filterScheduleByDay,
  sortScheduleByDay,
  transformSchedule
} from "@/lib/utils/schedulesUtils";

import { useColle } from "@/lib/mobile/useColle";
import { scheduleQuery } from "@/lib/graphql/query";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";
import { animeHref, useClickTarget } from "@/lib/prefs/clickTarget";
import PastilleDiffusion from "@/components/shared/PastilleDiffusion";
import { useInfosAffiche } from "@/lib/prefs/affichePrefs";
import { previewAnchor } from "@/lib/preview/anchor";
import { estCourt, useSansCourts } from "@/lib/prefs/programmePrefs";
import { useTranslation } from "react-i18next";
import { useSwipeTabs } from "@/lib/mobile/useSwipeTabs";
import { isTouchUI } from "@/lib/mobile/useTouchUI";

/* Map an English weekday (the logical key used for sections / filtering)
   to its translated label. */
const DAY_KEY: Record<string, string> = {
  Sunday: "days.sunday",
  Monday: "days.monday",
  Tuesday: "days.tuesday",
  Wednesday: "days.wednesday",
  Thursday: "days.thursday",
  Friday: "days.friday",
  Saturday: "days.saturday",
};

import { redis } from "@/lib/redis";
import Head from "next/head";
import { Navbar } from "@/components/shared/NavBar";
import { anilistFetch } from "@/lib/anilist/anilistFetch";

const day = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday"
];

const DAYS = ["All", ...day];

const isAired = (timestamp: number | null) => {
  if (!timestamp) return false;
  const currentTime = new Date().getTime() / 1000;
  return timestamp <= currentTime;
};

/* Ce que la page lit d'une diffusion, et rien d'autre (cf. le rendu plus bas :
   `s.id`, `s.episode`, `s.airingAt`, et de `s.media` l'id, le type, le titre et
   l'affiche). Applique a la frontiere des props ET avant l'ecriture Redis : un
   blob ecrit par un deploiement precedent, avec la fiche complete, ressort
   allege lui aussi. */
function slimSchedule(byDay: Record<string, any[]>): Record<string, any[]> {
  const out: Record<string, any[]> = {};
  for (const [dayName, list] of Object.entries(byDay)) {
    out[dayName] = (Array.isArray(list) ? list : []).map((s: any) => {
      const m = s?.media;
      return {
        id: s?.id ?? null,
        episode: s?.episode ?? null,
        airingAt: s?.airingAt ?? null,
        media: m
          ? {
              id: m.id ?? null,
              type: m.type ?? null,
              status: m.status ?? null,
              format: m.format ?? null,
              duration: m.duration ?? null,
              title: m.title
                ? {
                    romaji: m.title.romaji ?? null,
                    native: m.title.native ?? null,
                    english: m.title.english ?? null,
                  }
                : null,
              coverImage: m.coverImage
                ? {
                    extraLarge: m.coverImage.extraLarge ?? null,
                    ...(m.coverImage.large ? { large: m.coverImage.large } : {}),
                  }
                : null,
            }
          : null,
      };
    });
  }
  return out;
}

/* v2 : format et duree, pour « Cacher les formats courts ». */
const CLE_PROGRAMME = "new_schedule:v2";

const safeParse = (raw: string): any => {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

export async function getServerSideProps(ctx: any) {
  // Public, identical for every visitor — the airing schedule only shifts
  // when AniList updates airing times (and the per-episode countdowns are
  // computed client-side from absolute airingAt timestamps, so a slightly
  // stale page still renders correct counters). Edge-cache it so repeat
  // visits are served from Vercel's CDN instead of re-invoking SSR.
  ctx?.res?.setHeader?.("Cache-Control", "public, max-age=60");
  ctx?.res?.setHeader?.(
    "CDN-Cache-Control",
    "public, s-maxage=3600, stale-while-revalidate=86400",
  );
  const now = new Date();
  // Adjust for Japan timezone (add 9 hours)
  const nowJapan = new Date(now.getTime() + 9 * 60 * 60 * 1000);

  // Calculate the time until midnight of the next day in Japan timezone
  const midnightTomorrowJapan = new Date(
    nowJapan.getFullYear(),
    nowJapan.getMonth(),
    nowJapan.getDate() + 1,
    0,
    0,
    0,
    0
  );
  const timeUntilMidnightJapan = Math.round(
    (midnightTomorrowJapan.getTime() - nowJapan.getTime()) / 1000
  );

  let cachedData;

  // Check if the data is already in Redis. A dead/unreachable Redis must be
  // treated as a cache miss (fall through to AniList), never crash SSR.
  if (redis) {
    cachedData = await redis.get(CLE_PROGRAMME).catch(() => null);
  }

  // Treat an empty cached object as a miss too — an older deploy may have
  // cached `{}` after a transient AniList failure, and we don't want that
  // stale-empty entry to keep the page blank until it expires.
  const cachedParsed = cachedData ? safeParse(cachedData) : null;
  if (cachedParsed && Object.keys(cachedParsed).length > 0) {
    return {
      props: {
        schedule: slimSchedule(cachedParsed)
      }
    };
  } else {
    now.setHours(0, 0, 0, 0); // Set the time to 00:00:00.000
    const dayInSeconds = 86400; // Number of seconds in a day
    const yesterdayStart = Math.floor(now.getTime() / 1000) - dayInSeconds;
    // Calculate weekStart from yesterday's 00:00:00
    const weekStart = yesterdayStart;
    const weekEnd = weekStart + 604800;

    let page = 1;
    const airingSchedules = [];
    /* Vrai seulement si la semaine a ete lue JUSQU'AU BOUT. Une page refusee
       au milieu (429, panne, limiteur) laissait une semaine amputee que la suite
       mettait en cache jusqu'a minuit (Redis) et une heure au bord : le planning
       restait incomplet toute la journee sans que rien ne le signale. */
    let complete = false;

    // A week is 5-7 pages. The cap is a safety net, never reached in normal
    // operation: an AniList that kept answering with non-empty pages (a bug on
    // their side, or a paging change) would otherwise hold this SSR — and the
    // function's CPU — in an unbounded serial loop.
    const MAX_PAGES = 20;
    while (page <= MAX_PAGES) {
      const json = await anilistFetch({
        query: scheduleQuery,
        variables: { weekStart, weekEnd, page },
        label: `schedule:${page}`,
        // `new_schedule` keeps the assembled week until midnight (JST): a
        // per-page copy behind it was 5-7 SETs per miss that nothing read.
        cacheSuccess: false,
      });
      const pg = json?.data?.Page;
      if (!pg) break; // AniList indisponible : semaine incomplete
      const schedules = Array.isArray(pg.airingSchedules) ? pg.airingSchedules : [];
      airingSchedules.push(...schedules);
      /* `hasNextPage: false` arrete ici — la boucle demandait jusque-la une page
         VIDE de plus pour conclure, soit une requete AniList de trop par
         reconstruction. Absent (reponse inattendue), on continue comme avant :
         seule une page vide termine. */
      if (schedules.length === 0 || pg.pageInfo?.hasNextPage === false) {
        complete = true;
        break;
      }
      page++;
    }

    // Force the English locale here. Without it, Node falls back to the
    // server's system locale ("jeudi" on a French host), which doesn't match
    // the client-side day filter ["Sunday", "Monday", …]. The mismatch was
    // why selecting a day showed nothing while "All" worked.
    const timestampToDay = (timestamp: number) => {
      return new Date(timestamp * 1000).toLocaleDateString("en-US", {
        weekday: "long"
      });
    };

    const scheduleByDay: { [key: string]: any } = {};
    airingSchedules.forEach((schedule) => {
      const day = timestampToDay(schedule.airingAt);
      if (!scheduleByDay[day]) {
        scheduleByDay[day] = [];
      }
      scheduleByDay[day].push(schedule);
    });

    // Only cache a non-empty result. A transient AniList failure (429 /
    // timeout) makes the very first page return null, which breaks the loop
    // immediately and leaves `scheduleByDay` empty. Caching that empty object
    // for up to a full day (timeUntilMidnightJapan) used to poison the page:
    // every later visit read the empty cache and rendered nothing. By skipping
    // the write when empty we let the next request retry AniList instead.
    const hasData = Object.keys(scheduleByDay).length > 0;
    const slim = slimSchedule(scheduleByDay);
    /* An empty schedule must not sit at the EDGE for an hour either. Skipping
       the Redis write (below) protected the Redis blob but not the CDN copy,
       and the CDN is what actually answers visitors: during the 02/09/2026
       AniList outage an empty page was served for a full hour per edge region,
       then re-rendered empty, indefinitely. Shortening the edge TTL is the same
       decision as skipping the write, applied to the layer that serves. */
    if (!hasData || !complete) {
      ctx?.res?.setHeader?.(
        "CDN-Cache-Control",
        "public, s-maxage=120, stale-while-revalidate=300",
      );
    }
    if (redis && hasData && complete) {
      // Best-effort cache write — a failing Redis must not crash SSR.
      await redis
        .set(
          CLE_PROGRAMME,
          JSON.stringify(slim),
          "EX",
          timeUntilMidnightJapan
        )
        .catch(() => {});
    }

    return {
      props: {
        schedule: slim
      }
    };
  }
  // setSchedule(scheduleByDay);
}

export default function Schedule({ schedule: toute }: any) {
  const sansCourts = useSansCourts();
  const schedule = useMemo(
    () => (sansCourts ? Object.fromEntries(Object.entries(toute).map(([d, l]) => [d, l.filter((s) => !estCourt(s.media))])) : toute),
    [toute, sansCourts],
  );
  const titlePref = useTitlePref();
  const clickTarget = useClickTarget();
  const infos = useInfosAffiche();
  const { t, i18n } = useTranslation();
  const dayLabel = (d: string) => (DAY_KEY[d] ? t(DAY_KEY[d]) : d);
  const [filterDay, setFilterDay] = useState("All");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    async function setDay() {
      const now = new Date();
      const today = day[now.getDay()];
      setFilterDay(today);
      setLoading(false);
    }
    setDay();
  }, []);
  // Sort the schedule object by day, placing today's schedule first
  const sortedSchedule = sortScheduleByDay(schedule);
  const formattedSchedule = transformSchedule(schedule);

  // State to keep track of the next airing anime
  const [nextAiringAnime, setNextAiringAnime] = useState(null);
  // const [nextAiringBanner, setNextAiringBanner] = useState(null);

  // State to keep track of the currently airing anime
  const [currentlyAiringAnime, setCurrentlyAiringAnime] = useState(null);

  const [layout, setLayout] = useState(1);

  // Effect to update the next and currently airing anime
  useEffect(() => {
    const now = new Date().getTime() / 1000; // Current time in seconds
    let nextAiring = null;
    let currentlyAiring = null;

    for (const [, schedules] of Object.entries(sortedSchedule as object)) {
      for (const s of schedules) {
        if (s.airingAt > now) {
          if (!nextAiring) {
            nextAiring = s.id;
            // setNextAiringBanner(s.media.bannerImage);
          }
        } else if (s.airingAt + 1440 > now) {
          currentlyAiring = s.id;
        }
      }
      if (nextAiring && currentlyAiring) break;
    }

    setNextAiringAnime(nextAiring);
    setCurrentlyAiringAnime(currentlyAiring);
  }, [sortedSchedule]);

  const scrollContainerRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    // Scroll to center the active button when it changes
    if (scrollContainerRef.current) {
      const activeButton =
        scrollContainerRef.current?.querySelector(".text-action");
      if (activeButton) {
        const containerWidth = scrollContainerRef.current.clientWidth;
        const buttonLeft = (activeButton as HTMLElement).offsetLeft;
        const buttonWidth = activeButton.clientWidth;
        const scrollLeft = buttonLeft - containerWidth / 2 + buttonWidth / 2;
        scrollContainerRef.current.scrollLeft = scrollLeft;
      }
    }
  }, [filterDay]);

  /* Au doigt : glisser d'un jour a l'autre (docs/mobile/GESTES.md). Plus bas que
     la barre des jours, le nouveau jour commence a son debut. */
  const bodyRef = useRef<HTMLDivElement>(null);
  const barreRef = useRef<HTMLDivElement>(null);
  useColle(barreRef);
  const pickDay = (d) => {
    setFilterDay(d);
    if (isTouchUI() && window.scrollY > 0) window.scrollTo(0, 0);
  };
  useSwipeTabs(bodyRef, DAYS, filterDay, pickDay);

  return (
    <LazyMotion features={domAnimation}>
      <Head>
        <title>AniScroll • Beta</title>
        <meta
          name="description"
          content="AniScroll is a website where you can find all the information about your favorite anime and manga."
        />
        <meta
          name="keywords"
          content="anime, manga, aniscroll, anilist, information, schedule, airing, next, currently, airing, anime, manga"
        />
        <meta name="robots" content="index, follow" />
        <meta name="author" content="AniScroll Team" />
        <meta name="og:title" property="og:title" content="AniScroll - Schedule" />
        <meta
          name="og:description"
          property="og:description"
          content="AniScroll is a website where you can find all the information about your favorite anime and manga."
        />
        <meta property="og:type" content="website" />
        <meta property="og:image" content="/logo.png" />
        <meta
          property="og:image:alt"
          content="AniScroll is a website where you can find all the information about your favorite anime and manga."
        />
        <meta property="og:locale" content="en_US" />
        <meta property="og:site_name" content="AniScroll" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:image" content="/logo.png" />
        <meta
          name="twitter:image:alt"
          content="AniScroll is a website where you can find all the information about your favorite anime and manga."
        />
        <meta name="twitter:title" content="AniScroll - Schedule" />
        <meta
          name="twitter:description"
          content="AniScroll is a website where you can find all the information about your favorite anime and manga."
        />
      </Head>
      <Navbar scrollP={10} toTop={true} />
      <div className="w-screen">
        <div className="flex flex-col mx-auto my-10 w-full mt-[4.5rem] lg:mt-24 max-w-screen-2xl gap-10">
          <div ref={barreRef} className="as-sched-bar flex flex-col lg:flex-row gap-2 justify-between px-5">
            <ul
              ref={scrollContainerRef}
              className="flex overflow-x-scroll items-center gap-5 font-karla text-2xl font-semibold"
            >
              <button
                type="button"
                onClick={() => pickDay("All")}
                aria-pressed={filterDay === "All"}
                className={`hover:text-action transition-[color] duration-200 ease-out cursor-pointer ${
                  filterDay === "All" ? "text-action" : ""
                }`}
              >
                {t("schedule.all")}
              </button>
              {day.map((i) => (
                <button
                  key={i}
                  // id={`same_${i}`}
                  type="button"
                  onClick={() => {
                    setLoading(true);
                    pickDay(i);
                    setLoading(false);
                  }}
                  aria-pressed={filterDay === i}
                  className={`py-2 lg:py-0 outline-none hover:text-action transition-colors duration-200 ease-out cursor-pointer ${
                    filterDay === i ? "text-action" : ""
                  }`}
                >
                  {dayLabel(i)}
                </button>
              ))}
            </ul>
            <div className="as-sched-view flex gap-3">
              <ClockIcon
                role="button"
                aria-label={t("schedule.byTime")}
                aria-pressed={layout === 1}
                className={`w-6 h-6 cursor-pointer ${
                  layout === 1 ? "text-action" : "text-white"
                }`}
                onClick={() => setLayout(1)}
              />
              <CalendarIcon
                role="button"
                aria-label={t("schedule.byDay")}
                aria-pressed={layout === 2}
                className={`w-6 h-6 cursor-pointer ${
                  layout === 2 ? "text-action" : "text-white"
                }`}
                onClick={() => setLayout(2)}
              />
            </div>
          </div>

          <div ref={bodyRef} className="flex flex-col gap-10">
          {layout === 1 ? (
            !loading ? (
              Object.entries(
                filterFormattedSchedule(formattedSchedule, filterDay)
              ).map(([day, timeSlots], index) => (
                <div
                  key={`section_${day}`}
                  // id={`same_${day}`}
                  className="grid gap-5 px-5"
                >
                  <h2 className="font-bold font-outfit text-white text-2xl">
                    {dayLabel(day as string)}
                  </h2>
                  {Object.entries(timeSlots).map(([time, animeList]) => (
                    <m.div
                      initial={{
                        y: 30,
                        opacity: 0
                      }}
                      whileInView={{
                        y: 0,
                        opacity: 1
                      }}
                      transition={{
                        duration: 0.5,
                        delay: 0.2,

                        ease: cubicBezier(0.35, 0.17, 0.3, 0.86)
                      }}
                      key={time}
                      // id={`same_${time}`}
                      className="relative space-y-2"
                    >
                      <div className="ml-4 flex items-center gap-2">
                        <h3 className="text-lg text-gray-200 font-semibold">
                          {time && timeStamptoAMPM(time, i18n.language)}
                        </h3>
                        {/* {!isAired(time) && <p>Airing Next</p>} */}
                        <p
                          className={`absolute left-0 h-1.5 w-1.5 rounded-full ${
                            isAired(+time) ? "bg-action" : "bg-gray-600" // Add a class for currently airing anime
                          }`}
                        ></p>
                      </div>
                      <div className="w-full grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5 md:gap-7 grid-flow-row relative">
                        {animeList.map((s, index) => {
                          const m = s.media;
                          if (!m || !m.id) return null;
                          const cover =
                            /* 230 px de large : la vignette en fait 50. */
                            m.coverImage?.large ||
                            m.coverImage?.extraLarge ||
                            "/logo.png";
                          const mediaType = (m.type || "ANIME").toLowerCase();
                          return (
                            <>
                              <Link
                                key={m.id}
                                // id={`same_${m.id}`}
                                href={
                                  mediaType === "anime"
                                    ? animeHref(m.id, clickTarget)
                                    : `/en/${mediaType}/${m.id}`
                                }
                                className={`relative flex as-clip-bg [--clip-bg:#212127] rounded group cursor-pointer overflow-hidden ml-4`}
                              >
                                <Image
                                  src={cover}
                                  alt="image"
                                  width={300}
                                  height={300}
                                  className="w-[50px] h-[65px] object-cover shrink-0"
                                />
                                {infos.pastille && <PastilleDiffusion status={m.status} className="as-programme-pastille" />}
                                <div className="flex flex-col justify-center font-karla p-2">
                                  <h1 className="font-semibold line-clamp-1 text-sm group-hover:text-action transition-[color] duration-200 ease-out">
                                    {pickTitle(m.title, titlePref)}
                                  </h1>
                                  <p className="text-gray-400 group-hover:text-action/80 transition-[color] duration-200 ease-out">
                                    Ep {s?.episode}{" "}
                                    {timeStamptoHour(s.airingAt, i18n.language)}
                                  </p>
                                </div>
                              </Link>
                              <p
                                key={`p_${s.id}_${index}`}
                                className={`absolute translate-x-full top-1/2 -translate-y-1/2 h-full w-0.5 ${
                                  isAired(+time) ? "bg-action" : "bg-gray-600" // Add a class for currently airing anime
                                }`}
                              ></p>
                            </>
                          );
                        })}
                      </div>
                    </m.div>
                  ))}
                </div>
              ))
            ) : (
              <ScheduleSkeleton />
            )
          ) : !loading ? (
            Object.entries(filterScheduleByDay(sortedSchedule, filterDay)).map(
              ([day, schedules]) => (
                <div
                  key={`section2_${day}`}
                  // id={`same_${day}`}
                  className="flex flex-col gap-5 px-5 lg:px-10"
                >
                  <h2
                    // id={day}
                    className="font-bold font-outfit text-white text-2xl"
                  >
                    {dayLabel(day)}
                  </h2>
                  <m.div
                    initial={{
                      y: 30,
                      opacity: 0
                    }}
                    whileInView={{
                      y: 0,
                      opacity: 1
                    }}
                    transition={{
                      duration: 0.5,
                      ease: cubicBezier(0.35, 0.17, 0.3, 0.86)
                    }}
                    className="w-full grid grid-cols-[repeat(auto-fit,minmax(250px,1fr))] gap-5 sm:gap-4 grid-flow-row"
                  >
                    {schedules.map((s) => {
                      const m = s.media;
                      if (!m || !m.id) return null;
                      const cover =
                        /* 230 px de large : la vignette en fait 50. */
                        m.coverImage?.large ||
                        m.coverImage?.extraLarge ||
                        "/logo.png";

                      return (
                        <Link
                          key={m.id}
                          // id={`same_${m.id}`}
                          href={
                            (m.type || "ANIME").toLowerCase() === "anime"
                              ? animeHref(m.id, clickTarget)
                              : `/en/${(m.type || "ANIME").toLowerCase()}/${m.id}`
                          }
                          {...((m.type || "ANIME").toLowerCase() === "anime"
                            ? previewAnchor(m.id)
                            : {})}
                          className={`flex bg-secondary rounded group cursor-pointer relative ${
                            s.id === nextAiringAnime
                              ? "ring-1 ring-sky-500"
                              : "" // Add a class for next airing anime
                          } ${
                            s.id === currentlyAiringAnime
                              ? "ring-1 ring-action"
                              : "" // Add a class for currently airing anime
                          }`}
                        >
                          <p className="absolute flex top-0 right-0 -mt-1 -mr-1 justify-center items-center">
                            <span
                              className={`relative flex justify-center h-3 w-3 tooltip-container ${
                                s.id === nextAiringAnime ? "" : "hidden" // Add a className for next airing anime
                              }`}
                            >
                              {/* <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-sky-400 opacity-75"></span> */}
                              <span className="relative inline-flex rounded-full h-3 w-3 bg-sky-500"></span>
                              <span className="tooltip">{t("schedule.nextAiring")}</span>
                            </span>
                          </p>
                          <p className="absolute flex top-0 right-0 -mt-1 -mr-1 justify-center items-center">
                            <span
                              className={`relative flex justify-center h-3 w-3 tooltip-container ${
                                s.id === currentlyAiringAnime ? "" : "hidden" // Add a className for currently airing anime
                              }`}
                            >
                              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-orange-400 opacity-75"></span>
                              <span className="relative inline-flex rounded-full h-3 w-3 bg-orange-500"></span>
                              <span className="tooltip">{t("schedule.airingNow")}</span>
                            </span>
                          </p>
                          <Image
                            src={cover}
                            alt="image"
                            width={200}
                            height={200}
                            className="w-[50px] h-[65px] object-cover shrink-0 rounded-l"
                          />
                          {infos.pastille && <PastilleDiffusion status={m.status} className="as-programme-pastille" />}
                          <div className="flex flex-col justify-center font-karla p-2">
                            <h1 className="font-semibold line-clamp-1 text-sm group-hover:text-action transition-[color] duration-200 ease-out">
                              {pickTitle(m.title, titlePref)}
                            </h1>
                            <p className="text-gray-400 group-hover:text-action/80 transition-[color] duration-200 ease-out">
                              Ep {s.episode} {timeStamptoHour(s.airingAt, i18n.language)}
                            </p>
                          </div>
                        </Link>
                      );
                    })}
                  </m.div>
                </div>
              )
            )
          ) : (
            <ScheduleSkeleton />
          )}
          </div>
        </div>
      </div>
    </LazyMotion>
  );
}

/* SQUELETTE DU PLANNING (20/11/2026) : la forme de la page (titre de jour,
   rangees horaires) au lieu de « Please Wait... » au milieu d'un ecran vide.
   La mise en page ne saute plus a l'arrivee des donnees. */
function ScheduleSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-8 px-5 pt-10 lg:px-10 lg:pt-0">
      {[0, 1].map((d) => (
        <div key={d} className="flex flex-col gap-4">
          <div className="h-7 w-40 animate-pulse rounded bg-white/[0.08]" />
          {[0, 1, 2].map((r) => (
            <div key={r} className="flex items-center gap-4 rounded-md bg-white/[0.03] p-3">
              <div className="h-[84px] w-[60px] shrink-0 animate-pulse rounded bg-white/[0.08]" />
              <div className="flex flex-1 flex-col gap-2">
                <div className="h-4 w-2/3 animate-pulse rounded bg-white/[0.08]" />
                <div className="h-3 w-1/3 animate-pulse rounded bg-white/[0.06]" />
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
