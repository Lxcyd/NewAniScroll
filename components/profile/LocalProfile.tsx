import PageScrollbar from "@/components/shared/PageScrollbar";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import Footer from "@/components/shared/footer";
import QueueSection from "@/components/list/QueueSection";
import ProfileHero, {
  heroStats,
  previewBanner,
  type HeroBanner,
  type StudioBridge,
} from "@/components/profile/ProfileHero";
import type { ListFocus } from "@/components/profile/ProfileList";
import ProfileTabs from "@/components/profile/ProfileTabs";
import { useSwipeTabs } from "@/lib/mobile/useSwipeTabs";
import ProfileAside from "@/components/profile/ProfileAside";
import ProfileOverview, { skeletonLayout } from "@/components/profile/ProfileOverview";
import ProfileStage from "@/components/profile/ProfileStage";
/* Liste, Stats, Badges : hors du chunk d'entree, precharges au repos (cf.
   components/profile/lazyTabs.ts). */
import {
  ProfileBadges,
  ProfileList,
  ProfileStatsPanel,
  preloadProfileTabs,
  preloadProfileTab,
} from "@/components/profile/lazyTabs";
import { BadgesSkeleton, GridSkeleton, ListSkeleton } from "@/components/profile/TabSkeletons";
import { KeepAlivePanel, useKeepAliveTabs } from "@/lib/profile/useKeepAliveTabs";
import { useBadgeState } from "@/lib/badges/store";
import { ecrireOnglet, lireOnglet, useVersListe } from "@/lib/profile/tabHash";
import dynamic from "next/dynamic";
import { useMountedOnce } from "@/lib/hooks/useMountedOnce";
import type { StudioAnime } from "@/components/profile/BannerStudio";
/* Full-screen editor that renders nothing while closed (~40 KB raw with its
   colour picker): fetched on the first open, then kept mounted. */
const BannerStudio = dynamic(() => import("@/components/profile/BannerStudio"), { ssr: false });

import { useLocalList } from "@/lib/list/localList";
import { useStreak } from "@/lib/stats/streak";
import { useGuestIdentity, guestTag } from "@/lib/prefs/guestIdentity";
import { entriesFromLocalEntries, statsFromEntries } from "@/lib/profile/sources";
import { studioOrder } from "@/lib/profile/favorite";
import {
  readPinnedBanner,
  useProfileBanner,
  writePinnedBanner,
} from "@/lib/profile/useProfileBanner";
import { poseSurAuto, type Dressing } from "@/lib/profile/dressing";

/**
 * The signed-out visitor's own page — the profile shell, driven by a list that
 * only exists in this browser.
 *
 * It is not called a profile, and it has no shareable URL: a guest has no row in
 * the accounts database, so there is nothing anyone else could open. It lives at
 * /en/profile/me. But it is the SAME component tree as a real profile (hero, plate,
 * favourite-anime banner, stats, grouped list), because "signed out" should mean
 * a different source of data, not a lesser page.
 */

const LOCAL_TABS = ["overview", "list", "stats", "badges"];

/** `useLayoutEffect` au navigateur, `useEffect` au serveur (qui l'ignorerait
 *  en avertissant). */
const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;
export default function LocalProfile() {
  const { t } = useTranslation();
  const identity = useGuestIdentity();
  const raw = useLocalList();
  const { current: streak, best: bestStreak } = useStreak();
  const [picker, setPicker] = useState(false);
  const studioEverOpened = useMountedOnce(picker);
  const [pinned, setPinned] = useState<Dressing | null>(null);
  /* L'onglet ouvert, miroite dans le fragment de l'adresse (`#stats`,
     `#badges`) pour qu'un rechargement retombe au bon endroit. Meme module que
     le profil d'un compte : lib/profile/tabHash.ts. */
  const [tab, setTab] = useState("overview");
  useEffect(() => preloadProfileTabs(), []);
  /* Restauration, et elle N'ECRIT RIEN : la notification de badge arrive avec
     un `#badge-<id>` que ProfileBadges doit encore lire pour surligner le bon
     jeton — le remplacer par `#badges` lui ferait perdre sa cible.

     Dans un EFFET et pas dans l'etat initial : `location` n'existe pas au rendu
     serveur, et choisir l'onglet des le premier rendu client ferait diverger
     l'hydratation. Le prix est un eclair de l'onglet Apercu, invisible en
     pratique — l'effet part avant la peinture suivante. */
  /* L'onglet de l'adresse est-il lu ? Jusque-là, aucun onglet n'est marqué
     actif : le HTML du serveur, peint avant le JavaScript, montrait la pilule
     sur « Aperçu » puis la faisait sauter sur `#list` (08/11, Luc). La lecture
     se fait AVANT la première peinture côté client (effet de mise en page). */
  const [tabReady, setTabReady] = useState(false);
  useIsoLayoutEffect(() => {
    const sync = () => setTab(lireOnglet());
    sync();
    setTabReady(true);
    window.addEventListener("hashchange", sync);
    window.addEventListener("popstate", sync);
    return () => {
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("popstate", sync);
    };
  }, []);
  /* Le seul chemin qui ECRIT dans l'adresse : un onglet choisi a la main. */
  /* Onglets visités gardés montés, squelette à la première ouverture
     (21/11/2026, cf. lib/profile/useKeepAliveTabs.ts). */
  const kt = useKeepAliveTabs(tab);
  const { markSwitch } = kt;
  const changeTab = useCallback((key: string) => {
    markSwitch();
    setTab(key);
    ecrireOnglet(key);
  }, [markSwitch]);
  const panelsRef = useRef<HTMLDivElement>(null);
  useVersListe(panelsRef, () => {
    markSwitch();
    setTab("list");
  });
  useSwipeTabs(
    panelsRef,
    LOCAL_TABS,
    tab,
    (key) => {
      changeTab(key);
      /* Le nouvel onglet commence a son debut, barre d'onglets en vue. */
      const top = (panelsRef.current?.getBoundingClientRect().top ?? 0) + window.scrollY - 140;
      if (window.scrollY > top) window.scrollTo(0, top);
    },
    !picker,
  );
  /* Lu en direct : un badge debloque pendant qu'on est sur la page doit
     apparaitre dans l'onglet sans rechargement. */
  const badgeState = useBadgeState();
  /* Une note cliquee dans l'histogramme ouvre l'onglet de la liste, filtre
     dessus -- comme sur un vrai profil (cf. pages/en/profile/[user].tsx). Sans
     le defilement : cette page-ci n'a pas d'en-tete a rattraper. */
  const [listFocus, setListFocus] = useState<ListFocus | null>(null);

  useEffect(() => setPinned(readPinnedBanner()), []);

  const entries = useMemo(() => entriesFromLocalEntries(raw), [raw]);
  const stats = useMemo(() => statsFromEntries(entries), [entries]);
  const auto = useProfileBanner(entries);
  const saved: HeroBanner = (pinned ? poseSurAuto(pinned, auto) : auto) ?? { url: null, animeId: null, title: null };
  /* Pendant l'édition, la page montre le brouillon du dock (cf. BannerStudio). */
  const [draft, setDraft] = useState<Dressing | null>(null);
  const [compact, setCompact] = useState(false);
  const studioBridge = useRef<StudioBridge>({
    remote: { current: null },
    progress: { current: null },
  }).current;
  const banner = picker && draft ? previewBanner(draft, saved) : saved;
  function openEditor() {
    changeTab("overview");
    setPicker(true);
  }
  function closeEditor() {
    setPicker(false);
    setDraft(null);
    setCompact(false);
  }

  /* Toute la liste, dans l'ordre des préférences (21/10/2026, règle de Luc :
     favori > revisionnages > note > statut, cf. `studioOrder`) — la recherche
     du studio doit pouvoir atteindre n'importe quel titre. */
  const topAnimes: StudioAnime[] = useMemo(() => {
    const titre = (e: (typeof entries)[number]) => e.title?.english || e.title?.romaji || `#${e.mediaId}`;
    return studioOrder(entries, titre)
      .map((e) => ({
        mediaId: e.mediaId,
        title: titre(e),
        cover: e.cover ?? null,
        /* Le nombre d'épisodes que la liste connaît : le compte du menu Vidéo
           quand AniList ne répond pas (21/10/2026). */
        aired: e.total ?? null,
      }));
  }, [entries]);

  function pick(next: Dressing | null) {
    setPinned(next);
    writePinnedBanner(next);
    closeEditor();
  }

  // Null until the effect has read localStorage: the generated guest name must
  // not be part of the first render, or hydration mismatches.
  const name = identity ? `${t("auth.guestWord")}#${guestTag(identity)}` : "";

  return (
    <>
      <ProfileStage scene={picker && !compact}>
      <ProfileHero
        name={name || t("nav.myList")}
        tag={identity ? guestTag(identity) : null}
        avatar={null}
        banner={banner}
        entries={entries}
        stats={heroStats(t, stats)}
        earned={badgeState.got}
        isOwner
        onEditBanner={openEditor}
        subtitle={t("profile.localOnly")}
        studio={picker ? studioBridge : null}
      />

      {/* relative z-10, and no veil over it: see the note in profile/[user].tsx. */}
      {/* PAS de `as-fade-in` ici, et c'est ce qui rend le flou des widgets
          visible. Mesure du 08/09/2026 sur dev, gradient moyen a l'interieur
          d'une carte : 15,27 avec l'animation, 13,76 sans — a papier peint
          identique (temoin hors carte : 0,92 dans les deux cas).

          La regle est celle des « backdrop root » : une animation d'opacite en
          `fill-mode: both` garde son effet indefiniment, donc ce conteneur
          restait une racine de fond bien apres ses 0,3 s. Un `backdrop-filter`
          ne floute que ce qui est peint DANS sa racine — et le papier peint
          (.as-page-plate) est peint dehors, un etage plus haut. Le filtre etait
          donc parfaitement declare, calcule a `blur(32px)`, et sans le moindre
          effet.

          Le fondu d'arrivee n'est pas perdu : le conteneur du dessus le porte
          pour toute la page, papier peint compris. */}
      <div className="relative z-10">
        <PageScrollbar touch />
        <div
          className={`mx-auto w-full max-w-screen-lg px-4 pb-16 pt-10 ${
            /* Agencement « column » : l'identité quitte le bandeau pour une
               colonne collante à gauche, le contenu passe à sa droite. */
            banner.layout === "column" ? "flex flex-col gap-6 lg:flex-row lg:items-start" : ""
          }`}
        >
          {banner.layout === "column" ? (
            <div className="w-full shrink-0 lg:w-72">
              <ProfileAside
                name={name || t("nav.myList")}
                tag={identity ? guestTag(identity) : null}
                avatar={null}
                stats={heroStats(t, stats)}
                subtitle={t("profile.localOnly")}
                avatarScale={banner.avatarScale}
                nameScale={banner.nameScale}
                badges={banner.badges}
                badgeScale={banner.badgeScale}
                earned={badgeState.got}
              />
            </div>
          ) : null}
          <div className={banner.layout === "column" ? "min-w-0 flex-1" : "contents"}>
          {streak > 0 ? (
            <div
              className="mb-6 inline-flex items-center gap-2 rounded-xl bg-white/5 px-3 py-2 ring-1 ring-white/10"
              title={t("myList.bestStreak", { count: bestStreak })}
            >
              <span className="text-xl leading-none">🔥</span>
              <div className="leading-tight">
                <div className="text-lg font-bold">{streak}</div>
                <div className="text-[10px] uppercase tracking-wide text-white/50">
                  {t("myList.streakDays", { count: streak })}
                </div>
              </div>
            </div>
          ) : null}

          <div className="mb-6">
            <ProfileTabs
              tabs={[
                { key: "overview", label: t("profile.tabs.overview") },
                { key: "list", label: t("profile.tabs.list"), count: entries.length },
                { key: "stats", label: t("profile.tabs.stats") },
                { key: "badges", label: t("profile.tabs.badges") },
              ]}
              active={tab}
              ready={tabReady}
              onChange={changeTab}
              onIntent={preloadProfileTab}
            />
          </div>

          {/* La même grille que sur un vrai profil : « déconnecté » doit
              changer la SOURCE des données, pas la page (cf. l'en-tête). Un
              visiteur sans compte est propriétaire de sa page, donc il peut la
              réorganiser — sa disposition vit sur l'appareil, et rejoindra le
              compte le jour où il en crée un (cf. lib/prefs/profileLayout.ts). */}
          {/* Au doigt : glisser d'un onglet a l'autre (docs/mobile/GESTES.md). */}
          <div ref={panelsRef}>
          {kt.skeleton("overview") ? <GridSkeleton layout={skeletonLayout(true)} /> : null}
          {kt.mounted("overview") ? (
            <KeepAlivePanel {...kt.panel("overview")}>
            <ProfileOverview
              entries={entries}
              characters={[]}
              isOwner
              earned={badgeState.got}
              onPickScore={(score, completedOnly) => {
                setListFocus({ status: completedOnly ? "COMPLETED" : "all", score });
                changeTab("list");
              }}
              editing={picker}
              onEditingChange={(on) => (on ? openEditor() : closeEditor())}
            />
            </KeepAlivePanel>
          ) : null}

          {kt.skeleton("stats") ? <GridSkeleton layout={skeletonLayout(true, "stats")} /> : null}
          {kt.mounted("stats") ? (
            <KeepAlivePanel {...kt.panel("stats")}>
              <ProfileStatsPanel entries={entries} />
            </KeepAlivePanel>
          ) : null}

          {/* Toujours `live` ici : cette page EST celle de son proprietaire, et
              un invite gagne des badges comme les autres -- ils vivent sur son
              appareil jusqu'au jour ou il cree un compte. */}
          {kt.skeleton("badges") ? <BadgesSkeleton /> : null}
          {kt.mounted("badges") ? (
            <KeepAlivePanel {...kt.panel("badges")}>
              <ProfileBadges state={badgeState} live />
            </KeepAlivePanel>
          ) : null}

          {kt.skeleton("list") ? <ListSkeleton editable /> : null}
          {kt.mounted("list") ? (
            <KeepAlivePanel {...kt.panel("list")}>
              <QueueSection />
              <ProfileList
                entries={entries}
                focus={listFocus}
                editable
                emptyAction={
                  <Link
                    href="/en/search/anime"
                    className="rounded-lg px-4 py-2 text-sm ring-1 ring-action hover:bg-action/10"
                  >
                    {t("profile.startWatching")}
                  </Link>
                }
              />
            </KeepAlivePanel>
          ) : null}

          </div>

          <p className="mt-8 text-xs text-white/40">
            {t("myList.localDesc")}{" "}
            <Link href="/en/settings" className="text-action hover:underline">
              {t("myList.manageInSettings")}
            </Link>
          </p>
          </div>
        </div>
      </div>

      <div className="relative z-10">
        <Footer />
      </div>
      </ProfileStage>

      {studioEverOpened && (
        <BannerStudio
          open={picker}
          onClose={closeEditor}
          onDraft={setDraft}
          onMini={setCompact}
          bridge={studioBridge}
          animes={topAnimes}
          entries={entries}
          earned={badgeState.got}
          value={pinned}
          auto={{
            url: auto?.url ?? null,
            source: auto?.source ?? null,
            title: auto?.title ?? null,
          }}
          identity={{
            name: name || t("nav.myList"),
            avatar: null,
            stats: heroStats(t, stats).map((s) => s.value),
          }}
          onApply={pick}
        />
      )}
    </>
  );
}
