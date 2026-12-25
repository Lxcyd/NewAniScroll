import { recordFlag } from "@/lib/badges/facts";
import Image from "next/image";
import dynamic from "next/dynamic";
import AniListLogo from "@/components/media/aniList";
import { pickAvatar } from "@/lib/auth/avatar";
import {
  getTitlePref,
  setTitlePref,
  TitlePref,
  useTitlePref,
} from "@/lib/prefs/titlePref";
import { getLang, setLang, Lang, LANG_EVENT } from "@/lib/i18n/languagePref";
import { useSyncPrefs, setSyncPrefs } from "@/lib/prefs/syncPrefs";
import {
  usePlayerPrefs,
  setPlayerPrefs,
  SEEK_STEP_MIN,
  SEEK_STEP_MAX,
} from "@/lib/prefs/playerPrefs";
import { useDataSaver, setDataSaver } from "@/lib/prefs/dataSaver";
import {
  useWatchProvider,
  AMBIENT_BLUR_MIN,
} from "@/lib/context/watchPageProvider";
import { CaseNombre, Curseur } from "@/components/shared/Curseur";
import { RECENT_CURSEUR, RECENT_MAX, useNotifPrefs, setNotifPrefs } from "@/lib/prefs/notifPrefs";
import { useBadgePrefs, setBadgeFx } from "@/lib/prefs/badgePrefs";
import { useClickTarget, setClickTarget, ClickTarget } from "@/lib/prefs/clickTarget";
import { setFichePopup, useFichePopup } from "@/lib/prefs/fichePopup";
import { useHideSpoilers, setHideSpoilers } from "@/lib/prefs/spoilerPrefs";
import { useShowAdult, setShowAdult } from "@/lib/prefs/adultPrefs";
import {
  usePreviewPrefs,
  setPreviewEnabled,
  setPreviewDelay,
  PREVIEW_MIN_DELAY,
  PREVIEW_MAX_DELAY,
} from "@/lib/prefs/previewPrefs";
import { useServerPref, setServerPref } from "@/lib/prefs/serverPref";
import SERVERS from "@/lib/servers";
import { useLangPrefEnabled, setLangPrefEnabled } from "@/lib/prefs/langPref";
import {
  useServerPerfEnabled,
  setServerPerfEnabled,
  clearServerPerf,
  dumpServerPerf,
} from "@/lib/watch/serverPerf";
import FenetreConfirme, { exige } from "@/components/auth/Confirme";
import { clearAllProgress } from "@/lib/watch/progress";
import { pushKinds } from "@/lib/list/cloudSync";
import { restoreDefaultSettings } from "@/lib/prefs/resetSettings";
import { useAccent, setAccent, ACCENT_PRESETS, DEFAULT_ACCENT } from "@/lib/prefs/accentColor";
/* L'import/export de liste et le moteur de synchro ne servent qu'au clic d'un
   bouton : charges a ce moment-la (`await import(...)` dans les gestionnaires),
   ils ne pesent plus sur l'ouverture de la page. */
import type { ImportResult } from "@/lib/list/importExport";
const importExport = () => import("@/lib/list/importExport");
const syncEngine = () => import("@/lib/list/syncEngine");
import { useLocalList, clearLocalList } from "@/lib/list/localList";
import type { SyncDirection } from "@/components/shared/SyncDirectionModal";
import { Fragment, useEffect, useRef, useState } from "react";
import {
  LanguageIcon,
  PlayCircleIcon,
  SwatchIcon,
  ArrowPathIcon,
  LockClosedIcon,
  ListBulletIcon,
  BellIcon,
  TrophyIcon,
  CursorArrowRaysIcon,
  WrenchScrewdriverIcon,
  UserCircleIcon,
} from "@heroicons/react/24/outline";
import { ChevronLeftIcon } from "@heroicons/react/24/outline";
import { createPortal } from "react-dom";
import { CLOSE_BTN, X_ICON } from "@/components/fiche/closeButton";
import { usePageBack } from "@/components/fiche/PageCloseButton";
import Sheet from "@/components/mobile/Sheet";
import { useTouchUI } from "@/lib/mobile/useTouchUI";
import AccountSection from "@/components/auth/AccountSection";
import ColorPicker from "@/components/shared/ColorPicker";
import { useSession, signIn, signOut } from "next-auth/react";
import { useTranslation } from "react-i18next";
import { notify } from "@/lib/notifications/noticeStore";
import { visibilityOf, visibilitySetting, type Visibility } from "@/lib/profile/visibility";

/* Trois dialogues qui rendent `null` tant qu'ils sont fermes (`if (!open)
   return null`) : la page statique a le meme HTML, et leur code arrive apres
   l'hydratation au lieu de la retarder. */
const PanneauPush = dynamic(() => import("@/components/notifications/PanneauPush"), {
  ssr: false,
  loading: () => <div className="mb-4 h-[104px] rounded-xl bg-white/5 ring-1 ring-white/10" />,
});
const EssaisNotifs = dynamic(() => import("@/components/notifications/EssaisNotifs"), { ssr: false });
const SyncDirectionModal = dynamic(
  () => import("@/components/shared/SyncDirectionModal"),
  { ssr: false },
);
const DangerConfirmModal = dynamic(
  () => import("@/components/shared/DangerConfirmModal"),
  { ssr: false },
);
const LangPreferenceModal = dynamic(
  () => import("@/components/watch/primary/LangPreferenceModal"),
  { ssr: false },
);

// The visual keyboard shortcut editor is a heavy, rarely-opened overlay —
// load it on demand (client-only) so it never weighs down the settings bundle.
const ShortcutEditor = dynamic(
  () => import("@/components/watch/primary/ShortcutEditor"),
  { ssr: false },
);

/**
 * LES REGLAGES, UNE SEULE FOIS : la page /en/settings (telephone, liens directs) et le panneau de
 * droite du PC (`panneau`, components/notifications/PanneauPC) montrent ce composant.
 *
 * Dans le panneau, la liste defile dans sa boite et les sections sont une barre en haut. Les
 * sections se cherchent dans `racine` : « profile » ou « list » existent aussi dans les pages.
 */

/* Reusable segmented switch. Three-option flavour is used by the title
   preference picker; two-option by the UI language placeholder. Kept
   inline (not extracted) because it's the only place we render this
   widget and a generic abstraction would obscure the styling intent. */
function SegmentedPicker<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string; sub?: string; disabled?: boolean }[];
  onChange: (next: T) => void;
}) {
  return (
    <div className="inline-flex rounded-lg bg-white/5 ring-1 ring-white/10 p-1 gap-1">
      {options.map((opt) => {
        const selected = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            disabled={opt.disabled}
            onClick={() => !opt.disabled && onChange(opt.value)}
            className={`px-4 py-2 rounded-md text-sm font-medium transition-colors min-w-[88px] ${
              opt.disabled
                ? "opacity-40 cursor-not-allowed"
                : selected
                ? "bg-action text-white"
                : "text-white/70 hover:text-white hover:bg-white/5"
            }`}
          >
            <div>{opt.label}</div>
            {opt.sub && (
              <div className="text-[10px] uppercase tracking-wider opacity-70 mt-0.5">
                {opt.sub}
              </div>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* A labelled on/off switch used by the AniList sync section. `disabled` greys
   it out (master toggle off) while preserving its current visual state. */
/**
 * Scores appris par lecteur, en lecture seule, plus le bouton de remise a zero.
 *
 * La liste ne se lit qu'APRES le montage : elle vient de localStorage, donc la
 * rendre pendant le rendu donnerait un contenu different au SSR et au client.
 * Seuls les lecteurs REELLEMENT mesures sont listes — afficher les onze avec
 * « (statique) » ne dirait rien de plus que lib/servers.js.
 */
function ServerPerfScores({ resetLabel }: { resetLabel: string }) {
  const [rows, setRows] = useState<Array<{ id: string; final: number; C: number }>>([]);
  const refresh = () =>
    setRows(
      dumpServerPerf()
        .filter((r) => r.measured != null)
        .sort((a, b) => b.final - a.final)
        .map((r) => ({ id: r.id, final: r.final, C: r.C })),
    );
  useEffect(refresh, []);
  const { t } = useTranslation();

  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div className="min-w-0">
        <div className="text-sm font-medium">{t("settings.player.serverPerfReset")}</div>
        <div className="text-white/50 text-xs mt-0.5">
          {t("settings.player.serverPerfResetDesc")}
        </div>
        {rows.length === 0 ? (
          <div className="text-white/35 text-xs mt-2">
            {t("settings.player.serverPerfNone")}
          </div>
        ) : (
          <ul className="mt-2 space-y-0.5 font-mono text-[11px] text-white/60">
            {rows.map((r) => (
              <li key={r.id} className="flex gap-2">
                <span className="w-44 truncate">{r.id}</span>
                <span className="tabular-nums">{r.final.toFixed(0)}</span>
                <span className="text-white/30 tabular-nums">
                  · {(r.C * 100).toFixed(0)}%
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <button
        type="button"
        onClick={() => {
          clearServerPerf();
          refresh();
        }}
        disabled={rows.length === 0}
        className="shrink-0 rounded-md bg-white/10 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-white/20 disabled:opacity-40"
      >
        {resetLabel}
      </button>
    </div>
  );
}

function Toggle({
  checked,
  onChange,
  label,
  desc,
  disabled = false,
  id,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  desc?: string;
  disabled?: boolean;
  /** Ancre `?focus=<id>` : la page y defile et la met en evidence. */
  id?: string;
}) {
  return (
    <div
      id={id ? `setting-${id}` : undefined}
      className={`flex items-start justify-between gap-4 py-3 ${id ? "-mx-3 rounded-xl px-3" : ""} ${
        disabled ? "opacity-40" : ""
      }`}
    >
      <div className="min-w-0">
        <div className="text-sm font-medium">{label}</div>
        {desc && <div className="text-white/50 text-xs mt-0.5">{desc}</div>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => !disabled && onChange(!checked)}
        className={`relative shrink-0 w-11 h-6 rounded-full transition-colors ${
          checked ? "bg-action" : "bg-white/15"
        } ${disabled ? "cursor-not-allowed" : "cursor-pointer"}`}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform ${
            checked ? "translate-x-5" : "translate-x-0"
          }`}
        />
      </button>
    </div>
  );
}

/* The settings sections, in document order. Each has a stable id (used as the
   scroll anchor + nav target) and an icon. `loggedInOnly` sections are hidden
   from the nav when signed out, mirroring the page body. */
type SectionDef = {
  id: string;
  labelKey: string;
  Icon: typeof LanguageIcon;
  loggedInOnly?: boolean;
};

const SECTIONS: SectionDef[] = [
  /* Account comes first and is shown to everyone: a signed-out visitor needs
     it too (guest name, and the way in). */
  { id: "account", labelKey: "auth.sectionTitle", Icon: UserCircleIcon },
  { id: "language", labelKey: "settings.language.title", Icon: LanguageIcon },
  { id: "browsing", labelKey: "settings.browsing.title", Icon: CursorArrowRaysIcon },
  { id: "player", labelKey: "settings.player.title", Icon: PlayCircleIcon },
  { id: "notifications", labelKey: "settings.notif.title", Icon: BellIcon },
  { id: "badges", labelKey: "settings.badges.title", Icon: TrophyIcon },
  { id: "theme", labelKey: "settings.theme.title", Icon: SwatchIcon },
  { id: "sync", labelKey: "settings.sync.title", Icon: ArrowPathIcon },
  { id: "profile", labelKey: "settings.profile.title", Icon: LockClosedIcon, loggedInOnly: true },
  { id: "list", labelKey: "settings.list.title", Icon: ListBulletIcon },
  { id: "advanced", labelKey: "settings.advanced.title", Icon: WrenchScrewdriverIcon },
];

/* Fixed left-rail navigation (Jikan-docs style): pinned to the left edge for
   the full viewport height and does NOT scroll with the page. Highlights the
   section currently in view (scroll-spy via IntersectionObserver) and
   smooth-scrolls to a section on click. Hidden below 1280 px, where it would
   sit ON TOP of the content (260 px of rail, 48rem of page): the horizontal
   bar takes over. */
const SIDEBAR_WIDTH = 260; // px — kept in sync with the content's left margin

function SettingsNav({
  sections,
  active,
  va,
}: {
  sections: SectionDef[];
  active: string;
  va: (id: string) => void;
}) {
  const { t } = useTranslation();
  const navRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const NATURAL_TOP = 176; // top-44 — resting position
    const MARGIN = 16; // breathing room above the footer
    let raf = 0;
    const measure = () => {
      raf = 0;
      const nav = navRef.current;
      if (!nav) return;
      const footer = document.querySelector("footer");
      if (!footer) {
        nav.style.transform = "translateY(0px)";
        return;
      }
      const footerTop = footer.getBoundingClientRect().top;
      // The panel rests at NATURAL_TOP; its bottom sits at NATURAL_TOP +
      // navHeight. Once the footer rises into that zone, shift the whole
      // panel up by exactly the overlap so its bottom tracks the footer
      // 1:1 — perfectly glued to the page as it scrolls.
      const overlap = NATURAL_TOP + nav.offsetHeight - (footerTop - MARGIN);
      nav.style.transform = `translateY(-${Math.max(0, overlap)}px)`;
    };
    // Write the transform straight onto the node every animation frame so the
    // panel moves in lockstep with the page — no React re-render in the loop.
    const update = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    measure();
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <nav
      ref={navRef}
      className="as-settings-rail hidden xl:flex flex-col gap-1 fixed left-[max(1rem,calc((100vw-var(--as-dock,0px)-48rem)/2-20.25rem))] top-44 z-30 overflow-y-auto"
      style={{
        width: SIDEBAR_WIDTH,
        maxHeight: "calc(100vh - 12rem)",
      }}
    >
      {sections.map(({ id, labelKey, Icon }) => {
        const selected = active === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => va(id)}
            className={`flex items-start gap-3 px-3 py-2 rounded-lg text-sm text-left transition-colors ${
              selected ? "text-action" : "text-white/60 hover:text-white hover:bg-white/5"
            }`}
          >
            <Icon className="w-5 h-5 shrink-0 mt-0.5" />
            <span>{t(labelKey)}</span>
          </button>
        );
      })}
    </nav>
  );
}

/* Le meme sommaire, en barre horizontale sous la barre du haut (< xl, la ou le
   rail de gauche est masque). La page compte une quinzaine de sections : sans
   lui, un telephone n'avait que le defilement pour aller aux Notifications.
   La puce active suit la section a l'ecran (meme `active` que le rail) et se
   ramene dans la barre quand elle en sort. */
function SettingsNavMobile({ sections, active, va, panneau }: { sections: SectionDef[]; active: string; va: (id: string) => void; panneau?: boolean }) {
  const { t } = useTranslation();
  const barRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const chip = barRef.current?.querySelector<HTMLElement>(`[data-sec="${active}"]`);
    chip?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [active]);
  return (
    <div
      ref={barRef}
      className={panneau ? "flex shrink-0 gap-1.5 overflow-x-auto scrollbar-hide border-b border-white/10 px-4 pb-3 pt-1" : "as-settings-bar xl:hidden fixed left-0 right-0 top-0 lg:top-[var(--as-nav-h)] z-[895] flex gap-2 overflow-x-auto scrollbar-hide border-b border-white/10 bg-[#0c0d10] px-4 py-2 max-lg:pt-[calc(var(--as-nav-h)+0.5rem)]"}
      data-sections=""
    >
      {!panneau && <SettingsBack />}
      {sections.map(({ id, labelKey, Icon }) => (
        <button
          key={id}
          type="button"
          data-sec={id}
          onClick={() => va(id)}
          // Sur PC, `bg-action/15` ne donne rien et l'anneau vire au bleu (tailwind.config.js).
          style={panneau && active === id ? { background: "color-mix(in srgb, var(--brand-primary, #E94560) 15%, transparent)", ["--tw-ring-color" as string]: "color-mix(in srgb, var(--brand-primary, #E94560) 40%, transparent)" } : undefined}
          className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 min-h-[36px] text-[13px] font-medium ring-1 transition-colors ${
            active === id ? "bg-action/15 text-action ring-action/40" : "text-white/70 ring-white/10"
          }`}
        >
          <Icon className="h-4 w-4" />
          {t(labelKey)}
        </button>
      ))}
    </div>
  );
}

/** Retour, colle au bord de la barre des sections (il n'y a plus de barre du haut
    sous 1024 px). */
function SettingsBack() {
  const { t } = useTranslation();
  const back = usePageBack();
  return (
    <button type="button" onClick={back} aria-label={t("common.back")} className="sticky -left-4 z-10 -my-2 -ml-4 grid shrink-0 place-items-center bg-[#0c0d10] px-2 text-white lg:hidden">
      <ChevronLeftIcon className="h-6 w-6" strokeWidth={2.2} />
    </button>
  );
}

export default function Reglages({ panneau, onClose }: { panneau?: boolean; onClose?: () => void }) {
  const racine = useRef<HTMLDivElement>(null);
  const trouve = (id: string) => racine.current?.querySelector<HTMLElement>(`[id="${id}"]`) ?? null;
  const va = (id: string) => trouve(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  /* « Reglages » : simplement ouvrir cette page. `recordFlag` n'ecrit que la
     premiere fois, donc les visites suivantes ne coutent rien -- ni ecriture,
     ni evenement, ni poussee vers le compte (cf. lib/badges/facts.ts). */
  useEffect(() => {
    recordFlag("settings");
  }, []);
  /* Hydration guard: localStorage isn't available during SSR, so on the
     first render we display the default ("en") and immediately re-read
     after mount. Without this guard the SSR HTML would always show
     "en" selected and the client would flicker into the real value. */
  const livePref = useTitlePref();
  const touch = useTouchUI();
  const [serverOpen, setServerOpen] = useState(false);
  const { t } = useTranslation();
  // Session carries a custom `user.token` (AniList access token) not present in
  // next-auth's default Session type — `any` matches the codebase convention.
  const { data: session }: any = useSession();
  const syncPrefs = useSyncPrefs();
  const playerPrefs = usePlayerPrefs();
  const dataSaver = useDataSaver();
  const { ambientBlur, setAmbientBlur } = useWatchProvider();
  const notifPrefs = useNotifPrefs();
  const badgePrefs = useBadgePrefs();
  const clickTarget = useClickTarget();
  const fichePopup = useFichePopup();
  const hideSpoilers = useHideSpoilers();
  const showAdult = useShowAdult();
  const previewPrefs = usePreviewPrefs();
  const serverPref = useServerPref();
  const serverPerfEnabled = useServerPerfEnabled();
  const accent = useAccent();
  /** Le sélecteur de couleur libre, ouvert sous la pastille arc-en-ciel. */
  const [pickerOpen, setPickerOpen] = useState(false);
  const localList = useLocalList();
  // Visual keyboard shortcut editor overlay (shared with the player).
  const [shortcutEditorOpen, setShortcutEditorOpen] = useState(false);
  // Meme popup que celle affichee au premier episode (classement des langues).
  const [langPrefOpen, setLangPrefOpen] = useState(false);
  const langPrefEnabled = useLangPrefEnabled();
  const [titlePref, setTitlePrefState] = useState<TitlePref>("en");
  const [uiLang, setUiLangState] = useState<Lang>("en");
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
    setTitlePrefState(getTitlePref());
    setUiLangState(getLang());
    const onLang = () => setUiLangState(getLang());
    window.addEventListener(LANG_EVENT, onLang);
    return () => window.removeEventListener(LANG_EVENT, onLang);
  }, []);
  // Re-sync when the live event fires (e.g. user opened settings in two
  // tabs). Doing this in a separate effect keeps the mount-time read
  // simple and avoids racing with `mounted`.
  useEffect(() => {
    if (mounted) setTitlePrefState(livePref);
  }, [livePref, mounted]);

  // ── Profile visibility (server-side, requires AniList login) ─────
  // Stored in the Prisma user `setting` JSON. When private, only the owner can
  // open /profile/<name>. We load the current value once the session resolves.
  const [visibility, setVisibility] = useState<Visibility>("public");
  const [profileSettings, setProfileSettings] = useState<any>(null);
  const [profileBusy, setProfileBusy] = useState(false);
  useEffect(() => {
    const name = session?.user?.name;
    if (!name) return;
    let cancelled = false;
    (async () => {
      try {
        const r = await fetch(`/api/user/profile?name=${encodeURIComponent(name)}`);
        if (!r.ok) return;
        const u = await r.json();
        if (cancelled) return;
        setProfileSettings(u?.setting || {});
        setVisibility(visibilityOf(u?.setting));
      } catch {
        /* best-effort — toggle just stays at its default */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [session?.user?.name]);

  const updateVisibility = async (next: Visibility) => {
    const name = session?.user?.name;
    if (!name || profileBusy || next === visibility) return;
    const before = visibility;
    setVisibility(next); // optimistic
    setProfileBusy(true);
    try {
      const settings = { ...(profileSettings || {}), ...visibilitySetting(next) };
      const r = await fetch("/api/user/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, settings }),
      });
      if (!r.ok) throw new Error("save failed");
      setProfileSettings(settings);
    } catch {
      setVisibility(before); // revert
      notify.error(t("settings.profile.saveError"));
    } finally {
      setProfileBusy(false);
    }
  };

  const updateTitlePref = (next: TitlePref) => {
    setTitlePrefState(next);
    setTitlePref(next);
  };

  const updateUiLang = (next: Lang) => {
    setUiLangState(next);
    setLang(next);
  };

  // ── Import / export state ────────────────────────────────────────
  const isLoggedIn = !!session?.user?.token;
  /* La visibilité du profil vaut pour TOUT compte, AniList ou non : un compte
     AniScroll seul a aussi des amis. */
  const hasProfile = isLoggedIn || !!session?.user?.uid;
  const [importMode, setImportMode] = useState<"merge" | "replace">("merge");
  const [aniUsername, setAniUsername] = useState("");
  const [busy, setBusy] = useState(false);
  const [malProgress, setMalProgress] = useState<{ done: number; total: number } | null>(
    null,
  );
  const fileRef = useRef<HTMLInputElement>(null);

  // ── AniList sync state ───────────────────────────────────────────
  // Enabling sync overwrites the local list with AniList, so we gate it behind
  // a confirmation dialog. Disabling needs no confirmation (local list stays).
  const [confirmSync, setConfirmSync] = useState(false);
  const [syncing, setSyncing] = useState(false);

  // ── Deferred auto-pause sweep ────────────────────────────────────
  // Turning "pause inactive anime" ON shouldn't move entries to PAUSED on the
  // spot — the user may still want to adjust the day threshold first. We mark
  // the sweep as pending and run it once, when they leave this menu (unmount).
  const pendingAutoPauseSweep = useRef(false);
  useEffect(() => {
    return () => {
      if (pendingAutoPauseSweep.current) {
        pendingAutoPauseSweep.current = false;
        syncEngine()
          .then((m) => m.runAutoPauseSweep())
          .catch(() => {});
      }
    };
  }, []);

  // ── Delete-list confirmation ─────────────────────────────────────
  const [confirmClear, setConfirmClear] = useState(false);
  const handleClearList = () => {
    clearLocalList();
    setConfirmClear(false);
    notify.success(t("settings.list.clearDone"));
  };

  // ── Advanced: clear history / restore defaults (confirmed) ───────
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const handleClearHistory = () => {
    clearAllProgress();
    // Push the erasure to the account NOW. cloudSync only listens for playback
    // ticks, so nothing would have marked these two categories dirty, and the
    // 5 s debounce is not something a destructive action should depend on
    // anyway — the visitor may well close the tab on the confirmation toast.
    // Signed out, the endpoint answers 401 and this is a no-op.
    void pushKinds(["progress", "recent"]);
    setConfirmClearHistory(false);
    notify.success(t("settings.advanced.clearHistoryDone"));
  };
  const handleRestoreDefaults = async () => {
    setConfirmReset(false);
    // On ATTEND que l'effacement soit parti au compte avant de recharger :
    // sinon la page revient chercher au compte ce qu'on vient d'effacer (c'est
    // le retour des positions de lecture signale trois fois). Sans compte,
    // c'est immediat.
    await restoreDefaultSettings();
    notify.success(t("settings.advanced.restoreDone"));
    // Reflect the reset immediately without a manual reload.
    setTimeout(() => window.location.reload(), 600);
  };

  // ── Left-nav scroll-spy ──────────────────────────────────────────
  /* `?focus=<id>` : on arrive d'un lien qui vise UN reglage (ex. la page -18
     bloquee). On y defile, on le met en evidence, on donne le focus a son
     interrupteur. */
  useEffect(() => {
    const id = panneau ? null : new URLSearchParams(window.location.search).get("focus");
    if (!id) return;
    const timer = window.setTimeout(() => {
      const el = document.getElementById(`setting-${id}`);
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.querySelector("button")?.focus({ preventScroll: true });
      el.animate(
        [
          { backgroundColor: "rgba(233,69,96,.22)", boxShadow: "0 0 0 2px rgba(233,69,96,.75), 0 0 24px rgba(233,69,96,.35)" },
          { backgroundColor: "rgba(233,69,96,.10)", boxShadow: "0 0 0 2px rgba(233,69,96,.45), 0 0 14px rgba(233,69,96,.15)", offset: 0.6 },
          { backgroundColor: "rgba(233,69,96,0)", boxShadow: "0 0 0 2px rgba(233,69,96,0), 0 0 0 rgba(233,69,96,0)" },
        ],
        { duration: 2600, easing: "ease-out" },
      );
    }, 400);
    return () => window.clearTimeout(timer);
  }, []);

  // Track which section is in view so the sticky nav can highlight it. The
  // section list adapts to login state (profile section is logged-in only).
  const navSections = SECTIONS.filter((s) => !s.loggedInOnly || hasProfile);
  const [activeSection, setActiveSection] = useState<string>(SECTIONS[0].id);
  useEffect(() => {
    const els = navSections
      .map((s) => trouve(s.id))
      .filter((el): el is HTMLElement => !!el);
    if (els.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target?.id) setActiveSection(visible[0].target.id);
      },
      // Bias the active zone toward the upper third of the viewport.
      { root: panneau ? racine.current : null, rootMargin: "-20% 0px -70% 0px", threshold: 0 },
    );
    els.forEach((el) => observer.observe(el));

    // Bottom-of-page guard: the last (short) section can never reach the
    // upper-third active zone, so the IO never marks it active. When the page
    // is scrolled to the bottom, force-select the last section.
    const onScroll = () => {
      const b = panneau ? racine.current! : document.documentElement;
      const atBottom = b.scrollTop + b.clientHeight >= b.scrollHeight - 2;
      if (atBottom) setActiveSection(navSections[navSections.length - 1].id);
    };
    const defile = panneau ? racine.current! : window;
    defile.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    return () => {
      observer.disconnect();
      defile.removeEventListener("scroll", onScroll);
    };
    // Re-run when the section set changes (login) or the list section appears.
  }, [isLoggedIn, hasProfile]); // eslint-disable-line react-hooks/exhaustive-deps

  // `replace` = hard override (used when turning sync ON, after the user
  // confirms it replaces their local list). "Resync now" leaves it false so
  // local-only progress is reconciled, not wiped.
  const runPull = async (replace = false) => {
    setSyncing(true);
    try {
      const { fullSyncFromAniList, runAutoPauseSweep } = await syncEngine();
      const r = await fullSyncFromAniList({ replace });
      if (r.ok) {
        notify.success(t("settings.sync.synced", { count: r.count }));
        // Run the auto-pause sweep immediately on the freshly-pulled list so the
        // user sees stale CURRENT entries move to PAUSED right after syncing,
        // not only on the next page load.
        await runAutoPauseSweep().catch(() => {});
      } else notify.error(t("settings.sync.syncFailed"));
    } finally {
      setSyncing(false);
    }
  };

  // Direction chosen from the modal: flip sync on, then reconcile in the picked
  // direction. "fromAniList" hard-overrides local with AniList; "toAniList"
  // pushes the local list up to AniList (adds/updates, never deletes); "off"
  // leaves sync disabled (the master toggle snaps back off).
  const chooseDirection = async (direction: SyncDirection) => {
    if (direction === "off") {
      setSyncPrefs({ enabled: false, directionChosen: true });
      setConfirmSync(false);
      return;
    }
    setSyncPrefs({ enabled: true, directionChosen: true });
    setSyncing(true);
    try {
      const { fullSyncFromAniList, fullSyncToAniList, runAutoPauseSweep } =
        await syncEngine();
      const r =
        direction === "fromAniList"
          ? await fullSyncFromAniList({ replace: true })
          : await fullSyncToAniList();
      if (r.ok) {
        notify.success(
          direction === "fromAniList"
            ? t("settings.sync.synced", { count: r.count })
            : t("settings.sync.pushed", { count: r.count }),
        );
        await runAutoPauseSweep().catch(() => {});
      } else {
        notify.error(t("settings.sync.syncFailed"));
      }
    } finally {
      setSyncing(false);
      setConfirmSync(false);
    }
  };

  /** Le mot de passe avant d'ecraser la liste ou l'historique, puis une heure tranquille. */
  const siConfirme = (f: () => void) => void exige(String(t("auth.errors.generic"))).then((ok) => ok && f());

  const handleMasterToggle = (next: boolean) => {
    if (next) {
      // Turning ON: ask which list wins the first reconcile.
      if (isLoggedIn) siConfirme(() => setConfirmSync(true));
      else setSyncPrefs({ enabled: true }); // guest: nothing to pull/overwrite
    } else {
      setSyncPrefs({ enabled: false });
    }
  };

  const handleResyncNow = () => runPull();

  // Export as MyAnimeList XML (importable by AniList). Maps AniList ids -> MAL
  // ids first; entries without a MAL mapping can't be represented and are
  // skipped (reported in the toast).
  const handleExport = async () => {
    setBusy(true);
    setMalProgress(null);
    try {
      const { downloadExportXml } = await importExport();
      const r = await downloadExportXml((done, total) =>
        setMalProgress({ done, total }),
      );
      if (r.skipped > 0) {
        notify.success(
          t("settings.list.exportDoneSkipped", {
            exported: r.exported,
            skipped: r.skipped,
          }),
        );
      } else {
        notify.success(t("settings.list.exportDone", { exported: r.exported }));
      }
    } catch {
      notify.error(t("settings.list.exportError"));
    } finally {
      setBusy(false);
      setMalProgress(null);
    }
  };

  const reportResult = (r: ImportResult) => {
    notify.success(
      t("settings.list.importDone", { imported: r.imported, total: r.total }),
    );
  };

  const handleFile = async (file: File) => {
    if (!(await exige(String(t("auth.errors.generic"))))) {
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    setBusy(true);
    setMalProgress(null);
    try {
      const { readFileText, importFromMalXml, importFromJson } =
        await importExport();
      const text = await readFileText(file);
      const isXml =
        file.name.toLowerCase().endsWith(".xml") ||
        file.name.toLowerCase().endsWith(".xml.gz") ||
        text.trimStart().startsWith("<");
      if (isXml) {
        const r = await importFromMalXml(text, importMode, (done, total) =>
          setMalProgress({ done, total }),
        );
        reportResult(r);
      } else {
        reportResult(importFromJson(text, importMode));
      }
    } catch (e: any) {
      notify.error(t("settings.list.importError"));
    } finally {
      setBusy(false);
      setMalProgress(null);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const handleUsernameImport = async () => {
    if (!aniUsername.trim() || !(await exige(String(t("auth.errors.generic"))))) return;
    setBusy(true);
    try {
      const { importFromAniListUsername } = await importExport();
      reportResult(await importFromAniListUsername(aniUsername, importMode));
    } catch (e: any) {
      notify.error(
        e?.message === "user-not-found"
          ? t("settings.list.userNotFound")
          : t("settings.list.importError"),
      );
    } finally {
      setBusy(false);
    }
  };

  const fenetres = (
    <>
      {/* Enabling sync asks WHICH list wins the first reconcile — AniList
          overwrites local, or the local list is pushed up to AniList. */}
      <SyncDirectionModal
        open={confirmSync}
        onChoose={chooseDirection}
        onCancel={() => setConfirmSync(false)}
        busy={syncing}
      />

      {/* The three irreversible actions of this page all go through the same
          dialog and the same hold-to-confirm gesture. */}
      <DangerConfirmModal
        open={confirmClear}
        title={t("settings.list.clearConfirmTitle")}
        body={t("settings.list.clearConfirmBody", { count: localList.length })}
        confirmLabel={t("settings.list.clearConfirmButton")}
        onConfirm={handleClearList}
        onCancel={() => setConfirmClear(false)}
      />

      <DangerConfirmModal
        open={confirmClearHistory}
        title={t("settings.advanced.clearHistoryConfirmTitle")}
        body={t("settings.advanced.clearHistoryConfirmBody")}
        confirmLabel={t("settings.advanced.clearHistoryButton")}
        onConfirm={handleClearHistory}
        onCancel={() => setConfirmClearHistory(false)}
      />

      <DangerConfirmModal
        open={confirmReset}
        title={t("settings.advanced.restoreConfirmTitle")}
        body={t("settings.advanced.restoreConfirmBody")}
        confirmLabel={t("settings.advanced.restoreButton")}
        onConfirm={handleRestoreDefaults}
        onCancel={() => setConfirmReset(false)}
      />
      <FenetreConfirme />

      {shortcutEditorOpen && (
        <ShortcutEditor onClose={() => setShortcutEditorOpen(false)} />
      )}
      <LangPreferenceModal
        open={langPrefOpen}
        onSave={() => setLangPrefOpen(false)}
      />
    </>
  );
  const sections = (
          <div className="divide-y divide-white/10">
          {/* ── Account (guest identity, or the AniScroll account) ─ */}
          <AccountSection />

          {/* ── Language (anime titles + interface) ──────────────── */}
          <section id="language" className="pb-10 scroll-mt-24 max-xl:scroll-mt-32">
            <h2 className="text-xl font-semibold mb-1">{t("settings.language.title")}</h2>
            <p className="text-white/60 text-sm mb-6">{t("settings.language.desc")}</p>

            <div className="mb-1 text-sm font-medium">{t("settings.animeTitleLanguage")}</div>
            <p className="text-white/60 text-xs mb-3">
              {t("settings.animeTitleLanguageDesc")}
            </p>
            <SegmentedPicker<TitlePref>
              value={titlePref}
              onChange={updateTitlePref}
              options={[
                { value: "en", label: t("language.en"), sub: t("settings.default") },
                { value: "romaji", label: "Romaji", sub: t("settings.romajiSub") },
              ]}
            />
            <p className="text-white/40 text-xs mt-3 mb-7">
              {t("settings.titleLangNote")}
            </p>

            <div className="mb-1 text-sm font-medium">{t("settings.interfaceLanguage")}</div>
            <p className="text-white/60 text-xs mb-3">
              {t("settings.interfaceLanguageDesc")}
            </p>
            <SegmentedPicker<Lang>
              value={uiLang}
              onChange={updateUiLang}
              options={[
                { value: "en", label: t("language.en") },
                { value: "fr", label: t("language.fr") },
              ]}
            />
            <p className="text-white/40 text-xs mt-3">
              {t("settings.interfaceLangNote")}
            </p>
          </section>

          {/* ── Browsing (click target, spoilers) ────────────────── */}
          <section id="browsing" className="py-10 scroll-mt-24 max-xl:scroll-mt-32">
            <h2 className="text-xl font-semibold mb-1">{t("settings.browsing.title")}</h2>
            <p className="text-white/60 text-sm mb-4">{t("settings.browsing.desc")}</p>

            <div className="mb-2 text-sm font-medium">
              {t("settings.browsing.openOn")}
            </div>
            <div className="text-white/50 text-xs mb-3">
              {t("settings.browsing.openOnDesc")}
            </div>
            <SegmentedPicker<ClickTarget>
              value={clickTarget}
              onChange={setClickTarget}
              options={[
                { value: "info", label: t("settings.browsing.infoPage") },
                { value: "watch", label: t("settings.browsing.watchPage") },
              ]}
            />

            <div className="mt-4 rounded-xl bg-white/5 ring-1 ring-white/10 px-4 divide-y divide-white/5">
              <Toggle
                label={t("settings.browsing.fichePopup")}
                desc={t("settings.browsing.fichePopupDesc")}
                checked={fichePopup}
                onChange={setFichePopup}
              />
              <Toggle
                label={t("settings.browsing.hideSpoilers")}
                desc={t("settings.browsing.hideSpoilersDesc")}
                checked={hideSpoilers}
                onChange={setHideSpoilers}
              />
              <Toggle
                id="showAdult"
                label={t("settings.browsing.showAdult")}
                desc={t("settings.browsing.showAdultDesc")}
                checked={showAdult}
                onChange={setShowAdult}
              />
              <Toggle
                label={t(touch ? "settings.browsing.holdPreview" : "settings.browsing.hoverPreview")}
                desc={t(touch ? "settings.browsing.holdPreviewDesc" : "settings.browsing.hoverPreviewDesc")}
                checked={previewPrefs.enabled}
                onChange={setPreviewEnabled}
              />
              {/* Greyed rather than removed when the preview is off: the row
                  keeps its place, so turning the switch back on doesn't make
                  the panel jump, and the setting stays visible as something
                  that exists. `disabled` does the refusing — opacity alone
                  would still take a drag. */}
              <div
                /* Au doigt, c'est l'appui long qui ouvre : pas de delai de survol. */
                hidden={touch}
                className={`${touch ? "hidden" : "flex"} items-center justify-between gap-4 py-3 ${
                  previewPrefs.enabled ? "" : "opacity-40"
                }`}
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium">
                    {t("settings.browsing.hoverDelay")}
                  </div>
                  <div className="text-white/50 text-xs mt-0.5">
                    {t("settings.browsing.hoverDelayDesc")}
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <input
                    type="range"
                    min={PREVIEW_MIN_DELAY}
                    max={PREVIEW_MAX_DELAY}
                    step={50}
                    value={previewPrefs.delay}
                    disabled={!previewPrefs.enabled}
                    onChange={(e) => {
                      const ms = parseInt(e.target.value, 10);
                      if (Number.isFinite(ms)) setPreviewDelay(ms);
                    }}
                    className="w-32 accent-action cursor-pointer disabled:cursor-not-allowed"
                  />
                  <span className="text-sm tabular-nums text-white/80 w-12 text-right">
                    {(previewPrefs.delay / 1000).toFixed(1)}s
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* ── Video player ─────────────────────────────────────── */}
          <section id="player" className="py-10 scroll-mt-24 max-xl:scroll-mt-32">
            <h2 className="text-xl font-semibold mb-1">{t("settings.player.title")}</h2>
            <p className="text-white/60 text-sm mb-4">{t("settings.player.desc")}</p>
            <div className="rounded-xl bg-white/5 ring-1 ring-white/10 px-4 divide-y divide-white/5">
              <Toggle
                label={t("settings.player.rateOnComplete")}
                desc={t("settings.player.rateOnCompleteDesc")}
                checked={playerPrefs.rateOnComplete}
                onChange={(v) => setPlayerPrefs({ rateOnComplete: v })}
              />
              <Toggle
                label={t("settings.player.forceMaxQuality")}
                desc={t("settings.player.forceMaxQualityDesc")}
                checked={playerPrefs.forceMaxQuality}
                onChange={(v) => setPlayerPrefs({ forceMaxQuality: v })}
              />
              <Toggle
                label={t("settings.player.defaultMuted")}
                desc={t("settings.player.defaultMutedDesc")}
                checked={playerPrefs.defaultMuted}
                onChange={(v) => setPlayerPrefs({ defaultMuted: v })}
              />
              <Toggle
                label={t("settings.player.snapToCurrentEpisode")}
                desc={t("settings.player.snapToCurrentEpisodeDesc")}
                checked={playerPrefs.snapToCurrentEpisode}
                onChange={(v) => setPlayerPrefs({ snapToCurrentEpisode: v })}
              />
              {/* Classement des langues (lang_pref_order) — la meme popup que
                  celle du premier episode. Elle decide quelle langue on essaie
                  d'abord; le serveur epingle ci-dessous, lui, reste prioritaire
                  quand il est renseigne.

                  L'interrupteur n'EFFACE pas le classement, il le met en
                  sommeil : eteint, la page de lecture reprend son comportement
                  historique, et rallumer retrouve l'ordre tel quel. */}
              <Toggle
                label={t("player.langPref.settingsLabel")}
                desc={t("player.langPref.settingsDesc")}
                checked={langPrefEnabled}
                onChange={setLangPrefEnabled}
              />
              <div
                className={`flex items-center justify-between gap-4 py-3 ${
                  langPrefEnabled ? "" : "opacity-40"
                }`}
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium">
                    {t("player.langPref.settingsOrderLabel")}
                  </div>
                  <div className="text-white/50 text-xs mt-0.5">
                    {t("player.langPref.settingsOrderDesc")}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!langPrefEnabled}
                  onClick={() => setLangPrefOpen(true)}
                  className="shrink-0 rounded-md bg-action px-3 py-1.5 text-sm font-medium text-white transition hover:brightness-110 disabled:cursor-not-allowed"
                >
                  {t("player.langPref.settingsButton")}
                </button>
              </div>
              {/* Default server (preferred_server). Empty = Auto (site default,
                  remembers whatever the user clicks in the player). */}
              <div className="flex items-start justify-between gap-4 py-3 max-sm:flex-col max-sm:gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium">
                    {t("settings.player.defaultServer")}
                  </div>
                  <div className="text-white/50 text-xs mt-0.5">
                    {t("settings.player.defaultServerDesc")}
                  </div>
                </div>
                {touch ? (
                  <>
                    <button type="button" className="as-set-choice" aria-haspopup="listbox" onClick={() => setServerOpen(true)}>
                      <span className="truncate">{SERVERS.find((x: { id: string }) => x.id === serverPref)?.name ?? t("settings.player.serverAuto")}</span>
                      <span aria-hidden>▾</span>
                    </button>
                    <Sheet
                      open={serverOpen}
                      onClose={() => setServerOpen(false)}
                      title={t("settings.player.defaultServer")}
                      contentClassName="as-touch-list px-3 pb-4"
                    >
                      {[{ id: "", name: t("settings.player.serverAuto"), lang: "" }, ...SERVERS].map((x: { id: string; name: string; lang: string }) => (
                        <button
                          key={x.id || "auto"}
                          type="button"
                          role="option"
                          aria-selected={serverPref === x.id}
                          className="as-list-opt"
                          onClick={() => {
                            setServerPref(x.id);
                            setServerOpen(false);
                          }}
                        >
                          <span className="min-w-0 flex-1 text-left">
                            {x.name}
                            {x.lang ? ` (${x.lang === "vf" ? "VF" : x.lang === "vo" ? "VOSTFR" : "Multi"})` : ""}
                          </span>
                          {serverPref === x.id ? <span className="text-action" aria-hidden>✓</span> : null}
                        </button>
                      ))}
                    </Sheet>
                  </>
                ) : (
                <select
                  value={serverPref}
                  onChange={(e) => setServerPref(e.target.value)}
                  className="shrink-0 max-w-[55%] bg-secondary text-white rounded-md px-2 py-1.5 text-sm ring-1 ring-white/15 focus:outline-none focus:ring-action [color-scheme:dark]"
                >
                  <option value="" className="bg-secondary text-white">
                    {t("settings.player.serverAuto")}
                  </option>
                  {SERVERS.map((s: { id: string; name: string; lang: string }) => (
                    <option key={s.id} value={s.id} className="bg-secondary text-white">
                      {s.name} ({s.lang === "vf" ? "VF" : s.lang === "vo" ? "VOSTFR" : "Multi"})
                    </option>
                  ))}
                </select>
                )}
              </div>
              {/* Classement mesure des lecteurs. Le selecteur « serveur par
                  defaut » ci-dessus reste prioritaire : ceci ne decide que de
                  l'ordre propose quand aucun choix explicite n'existe. */}
              <Toggle
                label={t("settings.player.serverPerf")}
                desc={t("settings.player.serverPerfDesc")}
                checked={serverPerfEnabled}
                onChange={setServerPerfEnabled}
              />
              {serverPerfEnabled && (
                <ServerPerfScores resetLabel={t("settings.player.serverPerfResetBtn")} />
              )}
              {/* Data saver folded into the player section (it's a playback
                  bandwidth/GPU toggle). */}
              <Toggle
                label={t("settings.dataSaver.toggle")}
                desc={t("settings.dataSaver.toggleDesc")}
                checked={dataSaver}
                onChange={setDataSaver}
              />
              {/* Flou de la lumiere d'ambiance. Le contexte du lecteur vit dans
                  _app : le lecteur relit la valeur sans recharger. */}
              <div className="flex items-center justify-between gap-4 py-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium">
                    {t("settings.player.ambientBlur")}
                  </div>
                  <div className="text-white/50 text-xs mt-0.5">
                    {t("settings.player.ambientBlurDesc")}
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <input
                    type="range"
                    min={AMBIENT_BLUR_MIN}
                    max={100}
                    step={1}
                    value={ambientBlur}
                    onChange={(e) => setAmbientBlur(e.target.value)}
                    className="w-32 accent-action cursor-pointer"
                  />
                  <span className="text-sm tabular-nums text-white/80 w-12 text-right">
                    {ambientBlur}%
                  </span>
                </div>
              </div>
              {/* Le pas des raccourcis avancer / reculer. Pose juste au-dessus
                  du bouton du clavier : c'est le meme sujet, et le nombre
                  choisi ici s'affiche sur les deux touches correspondantes de
                  l'editeur — bouger le curseur puis ouvrir le clavier montre
                  le changement au meme endroit. */}
              <div className="flex items-center justify-between gap-4 py-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium">
                    {t("settings.player.seekStep")}
                  </div>
                  <div className="text-white/50 text-xs mt-0.5">
                    {t("settings.player.seekStepDesc")}
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <input
                    type="range"
                    min={SEEK_STEP_MIN}
                    max={SEEK_STEP_MAX}
                    step={1}
                    value={playerPrefs.seekStep}
                    onChange={(e) => {
                      const s = parseInt(e.target.value, 10);
                      if (Number.isFinite(s)) setPlayerPrefs({ seekStep: s });
                    }}
                    className="w-32 accent-action cursor-pointer"
                  />
                  <span className="text-sm tabular-nums text-white/80 w-12 text-right">
                    {playerPrefs.seekStep}s
                  </span>
                </div>
              </div>
              {/* Keyboard shortcuts — opens the same visual keyboard editor the
                  player exposes, so bindings are configured in one place. */}
              <div className="flex items-center justify-between gap-4 py-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium">
                    {t("shortcuts.title")}
                  </div>
                  <div className="text-white/50 text-xs mt-0.5">
                    {t("shortcuts.settingsDesc")}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShortcutEditorOpen(true)}
                  className="shrink-0 rounded-md bg-action px-3 py-1.5 text-sm font-medium text-white transition hover:brightness-110"
                >
                  {t("shortcuts.configure")}
                </button>
              </div>
            </div>
            <p className="text-white/40 text-xs mt-3">{t("settings.player.note")}</p>
          </section>

          {/* ── Notifications ────────────────────────────────────── */}
          <section id="notifications" className="py-10 scroll-mt-24 max-xl:scroll-mt-32">
            <h2 className="text-xl font-semibold mb-1">{t("settings.notif.title")}</h2>
            <p className="text-white/60 text-sm mb-4">{t("settings.notif.desc")}</p>
            <PanneauPush />
            <EssaisNotifs />
            <div className="rounded-xl bg-white/5 ring-1 ring-white/10 px-4 divide-y divide-white/5">
              {(["newEpisode", "nextSeason", "planned", "complete", "friends", "announced", "oldSequel", "resume"] as const).map((k) => (
                <Fragment key={k}>
                  <Toggle
                    label={t(`settings.notif.${k}`)}
                    desc={t(`settings.notif.${k}Desc`)}
                    checked={notifPrefs[k]}
                    onChange={(v) => setNotifPrefs({ [k]: v })}
                  />
                  {k === "newEpisode" && notifPrefs.newEpisode && (
                    <div className="py-3" data-recent="">
                      <div className="flex items-center gap-4">
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium">{t("settings.notif.recent")}</div>
                          <div className="mt-0.5 text-xs text-white/50">{t("settings.notif.recentDesc")}</div>
                        </div>
                        <label className="flex shrink-0 items-center gap-2 text-sm text-white/70">
                          <CaseNombre
                            value={notifPrefs.recentDays}
                            bounds={[1, RECENT_MAX]}
                            zero="∞"
                            label={t("settings.notif.recent")}
                            onCommit={(v) => setNotifPrefs({ recentDays: v })}
                            className="h-9 w-14 px-2 text-[15px] max-lg:h-11 max-lg:w-16"
                          />
                          <span className="min-w-[58px]">{t("settings.notif.jours", { count: notifPrefs.recentDays, context: notifPrefs.recentDays ? undefined : "toujours" })}</span>
                        </label>
                      </div>
                      {/* Un cran apres 90 jours : toujours. Une valeur tapee plus haut reste a 90. */}
                      <Curseur
                        min={1}
                        max={RECENT_CURSEUR + 1}
                        value={notifPrefs.recentDays === 0 ? RECENT_CURSEUR + 1 : Math.min(notifPrefs.recentDays, RECENT_CURSEUR)}
                        label={t("settings.notif.recent")}
                        onChange={(v) => setNotifPrefs({ recentDays: v > RECENT_CURSEUR ? 0 : v })}
                      />
                    </div>
                  )}
                </Fragment>
              ))}
            </div>
            <p className="text-white/40 text-xs mt-3">{t("settings.notif.note")}</p>
          </section>

          {/* ── Badges ───────────────────────────────────────────────
              LE VRAI CORRECTIF À `prefers-reduced-motion`, ET C'EST POUR ÇA
              QUE CETTE SECTION EXISTE. La notification de badge a cessé de
              suivre le réglage système (cf. le bloc dédié de globals.css) :
              Windows livre « Effets d'animation » désactivé sur beaucoup de
              postes, ce qui met Chrome en `reduce` sans que personne n'ait
              jamais demandé moins d'animations à un site — et le `display:none`
              tombait sur exactement ce qui FAIT la récompense. On avait écrit
              alors que le correctif était un réglage DU SITE, distinct de celui
              du système. Le voici.

              Un second interrupteur coupait le carillon du badge ; le carillon
              a été abandonné le 23/09 et il est parti avec. */}
          <section id="badges" className="py-10 scroll-mt-24 max-xl:scroll-mt-32">
            <h2 className="text-xl font-semibold mb-1">{t("settings.badges.title")}</h2>
            <p className="text-white/60 text-sm mb-4">{t("settings.badges.desc")}</p>
            <div className="rounded-xl bg-white/5 ring-1 ring-white/10 px-4 divide-y divide-white/5">
              <Toggle
                label={t("settings.badges.fx")}
                desc={t("settings.badges.fxDesc")}
                checked={badgePrefs.fx}
                onChange={setBadgeFx}
              />
            </div>
            <p className="text-white/40 text-xs mt-3">{t("settings.badges.note")}</p>
          </section>

          {/* ── Theme (accent colour) ────────────────────────────── */}
          <section id="theme" className="py-10 scroll-mt-24 max-xl:scroll-mt-32">
            <h2 className="text-xl font-semibold mb-1">{t("settings.theme.title")}</h2>
            <p className="text-white/60 text-sm mb-4">{t("settings.theme.desc")}</p>
            <div className="relative rounded-xl bg-white/5 ring-1 ring-white/10 p-4">
              <div className="flex flex-wrap items-center gap-3">
                {ACCENT_PRESETS.map((c) => {
                  const active = accent.toLowerCase() === c.toLowerCase();
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setAccent(c)}
                      aria-label={c}
                      className={`w-9 h-9 rounded-full transition-transform hover:scale-110 ${
                        active ? "ring-2 ring-white ring-offset-2 ring-offset-secondary" : ""
                      }`}
                      style={{ background: c }}
                    />
                  );
                })}
                {/* La couleur libre. Le sélecteur du système ouvrait une
                    fenêtre grise qui ne ressemblait à rien du site et ne disait
                    pas la même chose d'un OS à l'autre — c'est le nôtre qui
                    s'ouvre ici, celui du studio de profil. */}
                <div className={panneau ? "" : "relative"}>
                  <button
                    type="button"
                    onClick={() => setPickerOpen((o) => !o)}
                    title={t("settings.theme.custom")}
                    aria-label={t("settings.theme.custom")}
                    aria-expanded={pickerOpen}
                    className={`w-9 h-9 rounded-full transition-transform hover:scale-110 ${
                      pickerOpen ? "ring-2 ring-white" : "ring-1 ring-white/20"
                    }`}
                    style={{
                      background:
                        "conic-gradient(red, orange, yellow, lime, cyan, blue, magenta, red)",
                    }}
                  />
                  {touch ? (
                    <Sheet open={pickerOpen} onClose={() => setPickerOpen(false)} title={t("settings.theme.custom")} contentClassName="px-4 pb-5">
                      <div data-no-sheet-drag>
                        <ColorPicker value={accent} onChange={setAccent} />
                      </div>
                    </Sheet>
                  ) : pickerOpen ? (
                    <>
                      <button
                        type="button"
                        aria-label={t("common.close", { defaultValue: "Close" })}
                        onClick={() => setPickerOpen(false)}
                        className={`fixed ${panneau ? "inset-y-0 left-0 right-0" : "inset-0"} z-40 cursor-default`}
                      />
                      <div className={`absolute left-1/2 ${panneau ? "top-full mt-2" : "top-11"} z-50 w-[290px] max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-2xl bg-[#15161d] p-1.5 shadow-[0_24px_60px_rgba(0,0,0,.7)] ring-1 ring-white/10`}>
                        <ColorPicker value={accent} onChange={setAccent} />
                      </div>
                    </>
                  ) : null}
                </div>
                {accent.toLowerCase() !== DEFAULT_ACCENT.toLowerCase() && (
                  <button
                    type="button"
                    onClick={() => setAccent(DEFAULT_ACCENT)}
                    className="ml-1 text-xs text-white/60 hover:text-white underline"
                  >
                    {t("settings.theme.reset")}
                  </button>
                )}
              </div>
            </div>
            <p className="text-white/40 text-xs mt-3">{t("settings.theme.note")}</p>
          </section>

          {/* ── AniList synchronisation ──────────────────────────── */}
          <section id="sync" className="py-10 scroll-mt-24 max-xl:scroll-mt-32">
            <h2 className="text-xl font-semibold mb-1">{t("settings.sync.title")}</h2>
            <p className="text-white/60 text-sm mb-4">{t("settings.sync.desc")}</p>

            {/* Connected AniList account card */}
            <div className="mb-4 rounded-xl bg-white/5 ring-1 ring-white/10 p-4 flex items-center gap-4 max-sm:flex-wrap max-sm:[&>button]:w-full">
              {isLoggedIn ? (
                <>
                  {/* Not `image.large`: that is only the AniList shape, and
                      reading it alone left this circle empty for anyone who
                      signed in with a password. */}
                  {pickAvatar(session?.user) ? (
                    <Image
                      src={pickAvatar(session?.user) as string}
                      alt={session?.user?.name || "avatar"}
                      width={48}
                      height={48}
                      className="w-12 h-12 rounded-full object-cover ring-2 ring-white/10 shrink-0"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-full bg-white/10 shrink-0" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold truncate">
                        {session?.user?.name}
                      </span>
                      <span className="scale-[55%] origin-left -ml-1">
                        <AniListLogo />
                      </span>
                    </div>
                    <div className="text-white/50 text-xs">
                      {t("settings.sync.connected")}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => signOut({ redirect: false })}
                    className="shrink-0 px-3 py-1.5 rounded-lg bg-white/10 ring-1 ring-white/10 text-sm hover:bg-white/15"
                  >
                    {t("nav.signOut")}
                  </button>
                </>
              ) : (
                <>
                  <span className="scale-[70%] origin-left shrink-0">
                    <AniListLogo />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">
                      {t("settings.sync.notConnected")}
                    </div>
                    <div className="text-white/50 text-xs">
                      {t("settings.sync.connectPrompt")}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => siConfirme(() => void signIn("AniListProvider"))}
                    className="shrink-0 px-4 py-2 rounded-lg bg-action text-white text-sm font-medium hover:opacity-90"
                  >
                    {t("nav.signInWithAniList")}
                  </button>
                </>
              )}
            </div>

            <div className="rounded-xl bg-white/5 ring-1 ring-white/10 px-4 divide-y divide-white/5">
              {/* All AniList sync settings are gated behind a connected
                  account — when not signed in they're shown but locked
                  (greyed/disabled) since they only push to AniList. */}
              <Toggle
                label={t("settings.sync.master")}
                desc={
                  isLoggedIn
                    ? t("settings.sync.masterDesc")
                    : t("settings.sync.masterDescGuest")
                }
                checked={syncPrefs.enabled}
                onChange={handleMasterToggle}
                disabled={!isLoggedIn}
              />
              {/* Auto-progress + auto-watching always apply to the LOCAL list,
                  so they stay usable when signed out (only the AniList PUSH is
                  gated by the master toggle / login — see syncEngine). */}
              <Toggle
                label={t("settings.sync.autoProgress")}
                desc={t("settings.sync.autoProgressDesc")}
                checked={syncPrefs.autoProgress}
                onChange={(v) => setSyncPrefs({ autoProgress: v })}
              />
              {/* ONE row for the whole "when does an episode count as watched"
                  decision: the description states the real rule (reaching the
                  detected ED — nothing to configure there, it comes from the
                  OP/ED detector) and the slider only sets the runtime fallback
                  used when no ending was found. Applies to the local list too,
                  so it isn't gated by login. */}
              <div className="flex items-center justify-between gap-4 py-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium">
                    {t("settings.sync.threshold")}
                  </div>
                  <div className="text-white/50 text-xs mt-0.5">
                    {t("settings.sync.thresholdDesc")}
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={Math.round(syncPrefs.syncThreshold * 100)}
                    onChange={(e) => {
                      const pct = parseInt(e.target.value, 10);
                      if (Number.isFinite(pct))
                        setSyncPrefs({ syncThreshold: pct / 100 });
                    }}
                    className="w-32 accent-action cursor-pointer"
                  />
                  <span className="text-sm tabular-nums text-white/80 w-10 text-right">
                    {Math.round(syncPrefs.syncThreshold * 100)}%
                  </span>
                </div>
              </div>
              <Toggle
                label={t("settings.sync.autoWatching")}
                desc={t("settings.sync.autoWatchingDesc")}
                checked={syncPrefs.autoWatching}
                onChange={(v) => setSyncPrefs({ autoWatching: v })}
              />
              <Toggle
                label={t("settings.sync.autoPause")}
                desc={t("settings.sync.autoPauseDesc")}
                checked={syncPrefs.autoPause}
                onChange={(v) => {
                  setSyncPrefs({ autoPause: v });
                  // Don't apply on the spot: the user may still want to tune the
                  // day threshold. Defer the sweep until they leave this menu and
                  // tell them so. Toggling back off cancels the pending sweep.
                  if (v) {
                    pendingAutoPauseSweep.current = true;
                    notify(t("settings.sync.autoPausePending"), { icon: "⏳" });
                  } else {
                    pendingAutoPauseSweep.current = false;
                  }
                }}
              />
              {/* Always shown so the delay is discoverable; disabled only until
                  the auto-pause toggle is on. The rule runs on the local list,
                  so it isn't gated by login. */}
              <div
                className={`flex items-center justify-between gap-4 py-3 ${
                  syncPrefs.autoPause ? "" : "opacity-40"
                }`}
              >
                <div className="text-sm">{t("settings.sync.autoPauseDays")}</div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={3650}
                    disabled={!syncPrefs.autoPause}
                    value={syncPrefs.autoPauseDays}
                    onChange={(e) => {
                      const v = parseInt(e.target.value, 10);
                      if (Number.isFinite(v) && v > 0)
                        setSyncPrefs({ autoPauseDays: v });
                    }}
                    className="w-20 bg-white/10 rounded-md px-2 py-1 text-sm text-center ring-1 ring-white/10 focus:outline-none focus:ring-action disabled:cursor-not-allowed"
                  />
                  <span className="text-white/50 text-sm">
                    {t("settings.sync.days")}
                  </span>
                </div>
              </div>
            </div>

            {/* Resync now — pull AniList → local on demand (only useful when
                sync is on and connected). */}
            {isLoggedIn && syncPrefs.enabled && (
              <button
                type="button"
                onClick={handleResyncNow}
                disabled={syncing}
                className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white/10 ring-1 ring-white/10 text-sm font-medium hover:bg-white/15 disabled:opacity-40"
              >
                {syncing ? t("settings.sync.syncing") : t("settings.sync.resyncNow")}
              </button>
            )}
            <p className="text-white/40 text-xs mt-3">{t("settings.sync.note")}</p>
          </section>

          {/* ── Profile visibility (any account) ─────────────────── */}
          {hasProfile && (
            <section id="profile" className="py-10 scroll-mt-24 max-xl:scroll-mt-32">
              <h2 className="text-xl font-semibold mb-1">{t("settings.profile.title")}</h2>
              <p className="text-white/60 text-sm mb-4">{t("settings.profile.desc")}</p>
              <SegmentedPicker<Visibility>
                value={visibility}
                onChange={updateVisibility}
                options={(["public", "friends", "private"] as const).map((v) => ({
                  value: v,
                  label: t(`settings.profile.visibility.${v}`),
                  disabled: profileBusy,
                }))}
              />
              <p className="text-white/60 text-sm mt-3">{t(`settings.profile.visibility.${visibility}Desc`)}</p>
              <p className="text-white/40 text-xs mt-3">{t("settings.profile.note")}</p>
            </section>
          )}

          {/* ── My list (local) ──────────────────────────────────── */}
          <section id="list" className="py-10 scroll-mt-24 max-xl:scroll-mt-32">
            <h2 className="text-xl font-semibold mb-1">{t("settings.list.title")}</h2>
            <p className="text-white/60 text-sm mb-4">
              {t("settings.list.desc", { count: localList.length })}
            </p>

            {/* Import mode */}
            <div className="mb-4">
              <SegmentedPicker<"merge" | "replace">
                value={importMode}
                onChange={setImportMode}
                options={[
                  { value: "merge", label: t("settings.list.merge") },
                  { value: "replace", label: t("settings.list.replace") },
                ]}
              />
            </div>

            <div className="flex flex-wrap gap-3 mb-4">
              <button
                type="button"
                onClick={handleExport}
                disabled={localList.length === 0 || busy}
                className="px-4 py-2 rounded-lg bg-white/10 ring-1 ring-white/10 text-sm font-medium hover:bg-white/15 disabled:opacity-40"
              >
                {t("settings.list.export")}
              </button>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={busy}
                className="px-4 py-2 rounded-lg bg-white/10 ring-1 ring-white/10 text-sm font-medium hover:bg-white/15 disabled:opacity-40"
              >
                {t("settings.list.importFile")}
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".json,.xml,.gz,application/json,application/xml,application/gzip"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFile(f);
                }}
              />
            </div>

            {/* AniList username import */}
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={aniUsername}
                onChange={(e) => setAniUsername(e.target.value)}
                placeholder={t("settings.list.anilistUserPlaceholder")}
                className="flex-1 min-w-[180px] bg-white/10 rounded-md px-3 py-2 text-sm ring-1 ring-white/10 focus:outline-none focus:ring-action"
              />
              <button
                type="button"
                onClick={handleUsernameImport}
                disabled={busy || !aniUsername.trim()}
                className="px-4 py-2 rounded-lg bg-white/10 ring-1 ring-white/10 text-sm font-medium hover:bg-white/15 disabled:opacity-40"
              >
                {t("settings.list.importUser")}
              </button>
            </div>

            {malProgress && (
              <p className="text-white/50 text-xs mt-3">
                {t("settings.list.mapping", {
                  done: malProgress.done,
                  total: malProgress.total,
                })}
              </p>
            )}
            <p className="text-white/40 text-xs mt-3">{t("settings.list.note")}</p>

            {/* Danger zone — wipe the whole local list (gated by a confirm). */}
            <div className="mt-6 pt-6 border-t border-white/10">
              <button
                type="button"
                onClick={() => siConfirme(() => setConfirmClear(true))}
                disabled={localList.length === 0}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-red-300 ring-1 ring-red-400/30 hover:bg-red-500/10 disabled:opacity-40 disabled:hover:bg-transparent"
              >
                {t("settings.list.clear")}
              </button>
            </div>
          </section>

          {/* ── Advanced (maintenance) ────────────────────────────── */}
          <section id="advanced" className="py-10 scroll-mt-24 max-xl:scroll-mt-32">
            <h2 className="text-xl font-semibold mb-1">{t("settings.advanced.title")}</h2>
            <p className="text-white/60 text-sm mb-4">{t("settings.advanced.desc")}</p>
            <div className="rounded-xl bg-white/5 ring-1 ring-white/10 divide-y divide-white/5">
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium">
                    {t("settings.advanced.clearHistory")}
                  </div>
                  <div className="text-white/50 text-xs mt-0.5">
                    {t("settings.advanced.clearHistoryDesc")}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => siConfirme(() => setConfirmClearHistory(true))}
                  className="shrink-0 px-4 py-2 rounded-lg text-sm font-medium text-red-300 ring-1 ring-red-400/30 hover:bg-red-500/10"
                >
                  {t("settings.advanced.clearHistoryButton")}
                </button>
              </div>
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium">
                    {t("settings.advanced.restore")}
                  </div>
                  <div className="text-white/50 text-xs mt-0.5">
                    {t("settings.advanced.restoreDesc")}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => siConfirme(() => setConfirmReset(true))}
                  className="shrink-0 px-4 py-2 rounded-lg text-sm font-medium text-red-300 ring-1 ring-red-400/30 hover:bg-red-500/10"
                >
                  {t("settings.advanced.restoreButton")}
                </button>
              </div>
            </div>
            <p className="text-white/40 text-xs mt-3">{t("settings.advanced.note")}</p>
          </section>
          </div>
  );

  if (panneau)
    return (
      <>
        <div className="flex shrink-0 items-center gap-2 px-4 pb-3 pt-4 font-karla">
          <h2 className="min-w-0 flex-1 truncate font-outfit text-[28px] font-bold leading-tight">{t("settings.title")}</h2>
          <button type="button" data-ferme="" onClick={onClose} aria-label={t("notifications.fermer")} title={t("notifications.fermer")} className={`${CLOSE_BTN} shrink-0`}>
            {X_ICON}
          </button>
        </div>
        <SettingsNavMobile sections={navSections} active={activeSection} va={va} panneau />
        <div ref={racine} data-defile="" data-reglages="" className="as-settings as-reglages-panneau min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-4 pb-6">
          {sections}
        </div>
        {/* Hors du panneau : une fenetre s'ouvre au milieu du site. */}
        {createPortal(fenetres, document.body)}
      </>
    );
  return (
    <>
      {fenetres}
      {/* Fixed full-height left rail (desktop). Out of normal flow, so the
          content below is pushed right by a matching margin. */}
      <SettingsNav sections={navSections} active={activeSection} va={va} />
      <SettingsNavMobile sections={navSections} active={activeSection} va={va} />

      <div ref={racine} className="as-settings as-fade-in min-h-screen py-16 md:py-0">
        <div className="max-w-screen-md w-full mx-auto px-4 pt-28 max-xl:pt-36 pb-10">
          <h1 className="text-4xl font-bold mb-2 text-center">{t("settings.title")}</h1>
          <p className="text-white/60 mb-12 text-center">
            {t("settings.storedLocally")}
          </p>
          {sections}
        </div>
      </div>
    </>
  );
}
