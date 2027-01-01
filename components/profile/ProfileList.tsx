import { LISTE_MOOPA, useCustomListNames } from "@/lib/anilist/customLists";
import { memo, startTransition, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useListFields } from "@/lib/profile/listFields";
import Sheet from "@/components/mobile/Sheet";
import { useTouchUI } from "@/lib/mobile/useTouchUI";
import ViewSwitch, { VIEWS, type View } from "./ViewSwitch";
import LienLeger from "@/components/mobile/LienLeger";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { HeartIcon } from "@/components/profile/HeartIcon";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";
import { animeHref, useClickTarget } from "@/lib/prefs/clickTarget";
import {
  customListColor,
  listLabel,
  prettyFormat,
  STATUS_TO_LIST,
  LIST_COLORS,
} from "@/components/anime/v2/helpers";
import { lastAired } from "@/lib/profile/aired";
import { scoreBucket } from "@/lib/profile/insights";
import {
  activeCount,
  applyFilters,
  boundsOf,
  freshFilters,
  sortEntries,
  SORT_KEYS,
  type ListFilters,
  type SortKey,
} from "@/lib/profile/listFilter";
import ListSortFilter, { Chevron } from "@/components/profile/ListSortFilter";
import { useFenetres } from "@/components/profile/listeFenetre";
import { affichesNettes, petiteAffiche } from "@/lib/mobile/affichesNettes";
import { useDataSaver } from "@/lib/prefs/dataSaver";
import ListManager from "@/components/profile/ListManager";
import RandomReveal from "@/components/profile/RandomReveal";
import { CUSTOM_STATUS, EMPTY_REGISTRY, orderCustom, useListRegistry } from "@/lib/profile/listRegistry";
import type { ProfileEntry } from "@/lib/profile/types";
import { useShowAdult } from "@/lib/prefs/adultPrefs";

/**
 * L'onglet Liste d'un profil : la BARRE UNIQUE de la version de référence
 * (08/11/2026, Luc) — tri & filtres, recherche, menus Statut et Listes, choix
 * de vue (cartes, grille, compacte) — puis la liste, triée, sans barre de
 * progression (retirée à sa demande).
 *
 * Source-agnostic on purpose — it is handed already-normalised entries
 * (lib/profile/types.ts), so the AniList profile, an AniScroll account's
 * profile and the local /me profile all render through this one component and
 * cannot drift apart.
 */

/**
 * Les lignes rendues TOUT DE SUITE ; le reste suit dans une transition.
 *
 * Mesuré au CDP sur dev (682 titres) : ouvrir l'onglet rendait les 682 lignes
 * d'un bloc, une tâche longue de ~140 ms. Le clic ne répondait donc à rien
 * pendant ce temps — la pilule des onglets ne partait qu'après — puis tout
 * arrivait d'un coup. Quarante lignes remplissent l'écran ; les autres sont
 * rendues par React en tranches qu'il interrompt pour laisser passer le reste.
 */
const FIRST_ROWS = 40;
/* PLUS DE RENDU COMPLET (12/11/2026, Luc : « grosse opti ») : la transition
   ci-dessus finissait quand même par monter les 690 lignes, et changer de vue
   les démontait toutes pour en remonter 690 autres — un commit que React ne sait
   pas découper. La liste grandit maintenant par tranches, quand une sentinelle
   arrive à ~1,5 écran du bas. Changer de vue ne coûte plus que 40 lignes. */
const CHUNK = 80;

/* L'ordre et les noms de l'éditeur de liste (components/listEditor.tsx) : le
   menu Statut doit se lire comme celui où l'on CHOISIT le statut (08/11, Luc). */
const STATUS_ORDER = ["CURRENT", "REPEATING", "COMPLETED", "PLANNING", "PAUSED", "DROPPED"];
const STATUS_KEY: Record<string, string> = {
  CURRENT: "listEditor.watching",
  REPEATING: "listEditor.repeating",
  COMPLETED: "listEditor.completed",
  PLANNING: "listEditor.planToWatch",
  PAUSED: "listEditor.paused",
  DROPPED: "listEditor.dropped",
};

/* La vue et le tri sont des préférences de l'appareil, pas du profil : on les
   retrouve d'un profil à l'autre. Lus après le montage, sans quoi le rendu
   serveur et le premier rendu client divergeraient. */
const VIEW_KEY = "as-profile-list-view";
/* « 2 » depuis le tri « Par liste » devenu le défaut (16/11, Luc) : le tri
   retenu avant (presque toujours « Mis à jour », l'ancien défaut) l'aurait
   masqué. */
const SORT_KEY = "as-profile-list-sort2";

/**
 * SUR QUOI LA LISTE S'OUVRE, quand on n'y arrive pas par l'onglet mais par un
 * clic ailleurs — une colonne de l'histogramme des notes.
 *
 * Un objet et pas deux props : il est REJOUÉ à chaque fois que l'appelant en
 * pose un nouveau (c'est son identité qui le dit), y compris quand la note
 * demandée est la même que la précédente. Deux props séparées auraient laissé
 * un second clic sur la même colonne sans effet.
 */
export type ListFocus = { status?: string | null; score?: number | null };

export default function ProfileList({
  entries: allEntries,
  emptyAction,
  focus,
  editable = false,
  fieldsFrom = null,
}: {
  entries: ProfileEntry[];
  /** Le profil dont il faut charger les champs du filtre, que la page n'envoie
   *  plus (lib/profile/listFields.ts) ; `null` = les entrées les portent. */
  fieldsFrom?: string | null;
  /** Son propre profil : le « + » (gestionnaire de listes) et le registre de
   *  CET appareil (ordre et couleurs des statuts, listes AniScroll). Sur le
   *  profil d'un autre, le registre du visiteur n'a rien à faire. */
  editable?: boolean;
  /** Rendered under the "nothing here" message (a link to go and watch). */
  emptyAction?: React.ReactNode;
  focus?: ListFocus | null;
}) {
  const { t } = useTranslation();
  /* LE RÉGLAGE -18 DU VISITEUR gouverne toute liste, la sienne comme celle
     d'un autre (14/11, Luc) : réglage éteint, les titres adultes n'existent
     pas ici (ni cartes, ni compteurs, ni filtres), pour que personne ne tombe
     dessus par mégarde. Éteint par défaut tant que le navigateur n'a pas lu. */
  const showAdult = useShowAdult();
  const withFields = useListFields(allEntries, fieldsFrom);
  const entries = useMemo(
    () => (showAdult ? withFields : withFields.filter((e) => !e.isAdult)),
    [withFields, showAdult],
  );
  const titlePref = useTitlePref();
  const touch = useTouchUI();
  const clickTarget = useClickTarget();
  const [status, setStatus] = useState(focus?.status || "all");
  const [list, setList] = useState<string>("");
  const [score, setScore] = useState<number | null>(focus?.score ?? null);
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  /* LE BOUTON ET LA LISTE NE CHANGENT PAS DANS LE MEME RENDU (12/11, Luc) :
     `pickedView` bouge tout de suite (carré qui glisse, squelette de la
     nouvelle vue), `view` suit en différé, interruptible. */
  /* Vue et tri enregistrés lus DÈS LA CRÉATION (21/11/2026) : relus dans un
     effet, ils faisaient trier les ~700 titres deux fois à l'ouverture de
     l'onglet. Sans risque d'hydratation : ce composant n'est jamais rendu par
     le serveur (chargé à part, cf. lazyTabs.ts). */
  const [pickedView, setView] = useState<View>(() => {
    try {
      const v = localStorage.getItem(VIEW_KEY) as View | null;
      if (v && VIEWS.includes(v)) return v;
    } catch {}
    return "cards";
  });
  const view = useDeferredValue(pickedView);
  const [menu, setMenu] = useState<"" | "status" | "list">("");
  /* LES MENUS STATUT / LISTES (20/11/2026, Luc) : vers le bas s'il y a la
     place sous le champ ; sinon vers le haut, si la place y est entre le champ
     et la barre de navigation fixe (64 px). Décidé au montage, avant
     l'affichage. Les deux menus partent TOUJOURS du même côté (21/11, Luc) :
     la place se juge sur le plus long des deux, plafonné à 320 px en CSS. */
  const placeMenu = (el: HTMLDivElement | null) => {
    if (!el) return;
    const field = el.parentElement?.getBoundingClientRect();
    if (!field) return;
    const statuses = (editable ? reg.statusOrder : STATUS_ORDER).filter((s) => statusCounts[s] || customStatusOf(s)).length;
    const rows = 1 + Math.max(statuses, localLists.length + anilistLists.length);
    const row = ((el.firstElementChild as HTMLElement | null)?.offsetHeight ?? 35) + 2;
    const h = Math.min(320, rows * row + 14) + 12;
    const below = window.innerHeight - field.bottom >= h;
    el.classList.toggle("is-up", !below && field.top - 64 >= h);
  };
  const [panel, setPanel] = useState(false);
  const [manager, setManager] = useState(false);
  const liveReg = useListRegistry();
  const reg = editable ? liveReg : EMPTY_REGISTRY;
  /* LE TITRE TIRÉ AU HASARD S'OUVRE EN FICHE (20/11/2026, Luc, proposition
     01 de l'artefact) : défiler jusqu'à lui obligeait à remonter de loin sur
     une grande liste. La liste ne bouge plus ; « Relancer » tire dans les
     mêmes résultats. */
  const [reveal, setReveal] = useState<{ entry: ProfileEntry; pool: ProfileEntry[]; next: ProfileEntry[] } | null>(null);
  /* LES PROCHAINS TIRAGES SONT PRÉPARÉS (20/11/2026, Luc) : trois titres
     d'avance dont l'affiche est déjà chargée, et le premier tirage choisi
     dès le survol du dé, pour que l'image soit là à l'ouverture. */
  const prepared = useRef<ProfileEntry | null>(null);

  const bounds = useMemo(() => boundsOf(entries), [entries]);
  const [filters, setFilters] = useState<ListFilters>(() => {
    const f = freshFilters(bounds);
    try {
      const s = JSON.parse(localStorage.getItem(SORT_KEY) || "null");
      if (s && SORT_KEYS.includes(s.sort)) return { ...f, sort: s.sort as SortKey, desc: !!s.desc };
    } catch {}
    return f;
  });
  /* Les bornes suivent la liste (le plus long titre fixe le max des épisodes) :
     une sélection encore pleine reste pleine. */
  const prevBounds = useRef(bounds);
  useEffect(() => {
    const prev = prevBounds.current;
    prevBounds.current = bounds;
    if (prev === bounds) return;
    setFilters((f) => ({
      ...f,
      ranges: {
        ...f.ranges,
        episodes: f.ranges.episodes[1] >= prev.episodes[1]
          ? [f.ranges.episodes[0], bounds.episodes[1]]
          : [f.ranges.episodes[0], Math.min(f.ranges.episodes[1], bounds.episodes[1])],
      },
    }));
  }, [bounds]);

  /* Le contenu n'entre en fondu qu'après un CHANGEMENT de disposition, pas au
     chargement de la page (20/11/2026, Luc). */
  const [viewSwitched, setViewSwitched] = useState(false);
  const chooseView = (v: View) => {
    if (v !== pickedView) setViewSwitched(true);
    setView(v);
    try { localStorage.setItem(VIEW_KEY, v); } catch {}
  };
  const changeFilters = (f: ListFilters) => {
    setFilters(f);
    try { localStorage.setItem(SORT_KEY, JSON.stringify({ sort: f.sort, desc: f.desc })); } catch {}
  };

  useEffect(() => {
    if (!focus) return;
    setStatus(focus.status || "all");
    setScore(focus.score ?? null);
  }, [focus]);

  // Un clic hors des menus Statut / Listes les referme.
  useEffect(() => {
    if (!menu || touch) return; // au doigt, un panneau : il se ferme lui-meme
    const close = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest?.("[data-list-dd]")) setMenu("");
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setMenu("");
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [menu, touch]);

  const titleOf = useCallback((e: ProfileEntry) => pickTitle(e.title, titlePref), [titlePref]);

  /* LA NOTE FILTRE AVANT TOUT LE RESTE, donc les compteurs des menus et l'état
     vide décrivent tous la même sélection. Le palier vient de `scoreBucket`,
     partagé avec l'histogramme : un 6,7 tombe ici dans la colonne où il était
     dessiné là-bas. */
  const base = useMemo(
    () => (score == null ? entries : entries.filter((e) => e.score && scoreBucket(e.score) === score)),
    [entries, score],
  );

  const statusCounts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const e of base) c[e.status || "PLANNING"] = (c[e.status || "PLANNING"] || 0) + 1;
    // Les statuts perso du registre (`c:<nom>`), comptés sur la liste affichée.
    const ids = new Set(base.map((e) => e.mediaId));
    for (const s of reg.statuses) c[CUSTOM_STATUS + s.name] = s.ids.filter((id) => ids.has(id)).length;
    return c;
  }, [base, reg.statuses]);
  const customStatusOf = useCallback(
    (s: string | null) =>
      s && s.startsWith(CUSTOM_STATUS) ? reg.statuses.find((x) => CUSTOM_STATUS + x.name === s) ?? null : null,
    [reg.statuses],
  );
  const activeCustomStatus = customStatusOf(status);
  /* L'ordre du tri « Par liste » : celui du menu Statut, sans les statuts
     perso (une entrée n'en porte qu'un, celui d'AniList). */
  const statusOrder = useMemo(
    () => (editable ? reg.statusOrder : STATUS_ORDER).filter((s) => !s.startsWith(CUSTOM_STATUS)),
    [editable, reg.statusOrder],
  );
  /* Les listes perso d'AniList : lues sur les entrées, plus celles, vides, que
     l'éditeur propose aussi (24/12/2026, Luc). */
  const nomsAniList = useCustomListNames(editable);
  const anilistLists = useMemo(() => {
    const c = new Map<string, number>();
    for (const e of base) for (const n of e.customLists ?? []) c.set(n, (c.get(n) || 0) + 1);
    for (const n of nomsAniList ?? []) if (!c.has(n) && n !== LISTE_MOOPA) c.set(n, 0);
    return [...c.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [base, nomsAniList]);
  /* Les listes créées dans AniScroll (registre), dans l'ordre du gestionnaire,
     comptées sur la liste affichée. Une liste AniList du même nom l'emporte. */
  const localLists = useMemo(() => {
    const ids = new Set(base.map((e) => e.mediaId));
    return reg.lists
      .filter((l) => !anilistLists.some(([n]) => n === l.name))
      .map((l) => ({ ...l, count: l.ids.filter((id) => ids.has(id)).length }));
  }, [reg.lists, base, anilistLists]);
  const listColor = (n: string) =>
    localLists.find((l) => l.name === n)?.color || reg.anilistColors[n] || customListColor(n);

  // Une liste perso disparue (autre profil, filtre de note) ne filtre plus rien.
  const activeLocal = localLists.find((l) => l.name === list) || null;
  const activeList = list && (activeLocal || anilistLists.some(([n]) => n === list)) ? list : "";

  /* Les titres de la sélection AVANT tri & filtres : le panneau y compte son
     brouillon (« Voir N résultats ») sans toucher à la liste derrière. */
  /* Le champ suit la frappe ; filtrer et trier ~700 titres passe après. */
  const searched = useDeferredValue(query);
  const pre = useMemo(() => {
    const q = searched.trim().toLowerCase();
    return base.filter(
      (e) =>
        (status === "all" ||
          (activeCustomStatus ? activeCustomStatus.ids.includes(e.mediaId) : (e.status || "PLANNING") === status)) &&
        (!activeList ||
          (activeLocal ? activeLocal.ids.includes(e.mediaId) : e.customLists?.includes(activeList))) &&
        /* Seul le titre AFFICHÉ, selon le réglage de langue (21/11/2026, Luc) :
           « juui » ne doit pas sortir Lookism par son romaji caché. */
        (!q || titleOf(e).toLowerCase().includes(q)),
    );
  }, [base, status, activeCustomStatus, activeList, activeLocal, searched, titleOf]);
  const shown = useMemo(
    () => sortEntries(applyFilters(pre, filters, bounds), filters, titleOf, statusOrder),
    [pre, filters, bounds, titleOf, statusOrder],
  );

  /* Combien de lignes pour CETTE sélection. La clé change avec elle : une
     nouvelle sélection (ou vue) repart de quarante lignes, sans rendu de remise
     à zéro. Le titre tiré au hasard est toujours rendu, même loin. */
  const viewKey = `${status}|${activeList}|${score ?? ""}|${searched}|${JSON.stringify(filters)}|${view}`;
  const [grown, setGrown] = useState<{ key: string; n: number }>({ key: "", n: FIRST_ROWS });
  const limit = grown.key === viewKey ? grown.n : FIRST_ROWS;
  const rows = useMemo(
    () => (touch || shown.length <= limit ? shown : shown.slice(0, limit)),
    [shown, limit, touch],
  );
  const more = rows.length < shown.length;
  /* LA PLACE DES LIGNES À VENIR (27/11/2026, Luc : la barre de la page se
     retaillait à chaque tranche). Sous les lignes rendues, un bloc vide a la
     hauteur estimée des lignes restantes (hauteur moyenne d'une ligne rendue,
     colonnes comprises) : la page a d'emblée presque sa taille finale. C'est
     ce bloc qui déclenche la tranche suivante dès qu'il approche de l'écran —
     même quand on tire la barre d'un coup jusqu'en bas, la tranche est alors
     taillée pour couvrir l'écran. */
  const bodyEl = useRef<HTMLDivElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const fenetre = useFenetres(touch, bodyEl, viewKey);
  const dataSaver = useDataSaver();
  const nettes = useRef<ReturnType<typeof affichesNettes> | null>(null);
  const perRow = useRef(0);
  useLayoutEffect(() => {
    const b = bodyEl.current;
    const s = sentinel.current;
    if (!b || !s) return;
    const size = () => {
      if (rows.length) perRow.current = b.offsetHeight / rows.length;
      s.style.height = `${Math.round(perRow.current * (shown.length - rows.length))}px`;
    };
    size();
    const ro = new ResizeObserver(size);
    ro.observe(b);
    return () => ro.disconnect();
  }, [rows.length, shown.length, view]);
  useEffect(() => {
    const el = sentinel.current;
    if (!more || !el) return;
    const io = new IntersectionObserver(
      (es) => {
        const x = es.find((e) => e.isIntersecting);
        if (!x) return;
        io.disconnect();
        /* Jusqu'au bas de la zone guettée, au moins une tranche. */
        const need = x.rootBounds ? x.rootBounds.bottom - x.boundingClientRect.top : 0;
        const add = Math.max(CHUNK, perRow.current ? Math.ceil(need / perRow.current) : 0);
        startTransition(() => setGrown({ key: viewKey, n: rows.length + add }));
      },
      /* Guetté à ~3 écrans (1500 px avant le 27/11/2026) : avec la place
         réservée, on peut défiler vite dans du vide ; les lignes doivent être
         là avant d'y arriver. */
      { rootMargin: "0px 0px 3000px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [more, viewKey, rows.length]);

  const nFilters = activeCount(filters, bounds);

  const clearAll = () => {
    setStatus("all");
    setList("");
    setScore(null);
    setQuery("");
    changeFilters({ ...freshFilters(bounds), sort: filters.sort, desc: filters.desc });
  };

  const statusColor = useCallback(
    (s: string | null) =>
      customStatusOf(s)?.color || reg.statusColors[s || "PLANNING"] || LIST_COLORS[STATUS_TO_LIST[s || "PLANNING"]] || "#6b7280",
    [customStatusOf, reg.statusColors],
  );
  const statusName = useCallback(
    (s: string | null) => {
      const cs = customStatusOf(s);
      if (cs) return cs.name;
      const k = STATUS_KEY[s || "PLANNING"];
      return k ? t(k) : listLabel(t, STATUS_TO_LIST[s || ""] || s || "");
    },
    [customStatusOf, t],
  );

  /* LES LIGNES SONT MEMOISEES (10/11/2026) : ouvrir un menu ou changer un
     champ re-rendait les six cents lignes. Elles ne se refont plus que si la
     vue, la selection ou ce qu'elles lisent change. */
  const grouped = filters.sort === "status";
  /* Combien de titres par statut dans la sélection ENTIÈRE : l'intertitre
     donne le total même quand la liste n'a encore rendu que 40 lignes. */
  const groupCounts = useMemo(() => {
    const c: Record<string, number> = {};
    if (grouped) for (const e of shown) c[e.status || "PLANNING"] = (c[e.status || "PLANNING"] || 0) + 1;
    return c;
  }, [grouped, shown]);
  const body = useMemo(() => {
    const panel = (toutes: ProfileEntry[], nom = "liste") => {
      const f = fenetre(nom, toutes.length);
      const rows = f.fin - f.debut < toutes.length ? toutes.slice(f.debut, f.fin) : toutes;
      const rangs = touch ? { "data-rangs": nom, "data-total": toutes.length } : null;
      const cale = (h: number) =>
        h > 0 ? <div data-cale="" aria-hidden className="as-list-cale" style={{ height: h, ["--pas" as string]: `${f.pas!.haut}px` }} /> : null;
      /* Le flou du profil, a la taille de l'ecran et plus de la liste (styles/mobile.css). */
      const voile = touch ? <div data-cale="" aria-hidden className="as-voile"><i /></div> : null;
      return (
view === "grid" ? (
        /* Un fond translucide (teinte et flou du profil) sous TOUTE la grille,
           comme les autres surfaces (08/11, Luc) : les titres ne se lisent plus
           à même l'illustration. */
        /* 8 AFFICHES PAR LIGNE AU PLUS (20/11, Luc) : la case ne descend pas
           sous le huitième de la largeur (7 gouttières de 0,875rem retirées),
           ni sous 112 px — en dessous, la grille perd des colonnes. */
        <div className="as-stat-card grid grid-cols-[repeat(auto-fill,minmax(max(112px,calc((100%_-_7*0.875rem)/8)),1fr))] gap-3.5 rounded-2xl p-3.5 ring-1 ring-white/[0.07] sm:p-4" {...rangs}>
          {voile}
          {cale(f.haut)}
          {rows.map((e) => (
            <Case
              key={e.mediaId}
              entry={e}
              color={statusColor(e.status)}
              statusName={statusName(e.status)}
              href={animeHref(e.mediaId, clickTarget)}
              title={titleOf(e)}
              progress={progressText(e, t)}
              touch={touch}
              eco={dataSaver}
            />
          ))}
          {cale(f.bas)}
        </div>
      ) : view === "compact" ? (
        <div className="as-stat-card overflow-hidden rounded-xl ring-1 ring-white/[0.07]" {...rangs}>
          {voile}
          {cale(f.haut)}
          {rows.map((e) => (
            <Ligne
              key={e.mediaId}
              entry={e}
              color={statusColor(e.status)}
              statusName={statusName(e.status)}
              href={animeHref(e.mediaId, clickTarget)}
              title={titleOf(e)}
              progress={progressText(e, t)}
              touch={touch}
            />
          ))}
          {cale(f.bas)}
        </div>
      ) : (
        /* UN SEUL panneau flou pour toute la liste, comme la vue compacte, plus
           une carte par anime (12/11, Luc). Un seul `backdrop-filter` aussi. */
        <div className="as-stat-card flex flex-col overflow-hidden rounded-2xl ring-1 ring-white/[0.07]" {...rangs}>
          {voile}
          {cale(f.haut)}
          {rows.map((e) => (
            <Row
              key={e.mediaId}
              entry={e}
              color={statusColor(e.status)}
              statusName={statusName(e.status)}
              href={animeHref(e.mediaId, clickTarget)}
              title={titleOf(e)}
              progress={progressText(e, t)}
              touch={touch}
              eco={dataSaver}
            />
          ))}
          {cale(f.bas)}
        </div>
      )
      );
    };
    if (!grouped) return panel(rows);
    /* Tri « Par liste » : un intertitre par statut, puis son propre panneau
       (16/11, Luc). Les lignes arrivent déjà rangées par statut. */
    const groups: ProfileEntry[][] = [];
    for (const e of rows) {
      const last = groups[groups.length - 1];
      if (last && (last[0].status || "PLANNING") === (e.status || "PLANNING")) last.push(e);
      else groups.push([e]);
    }
    return (
      <div className="flex flex-col gap-7">
        {groups.map((g) => {
          const s = g[0].status || "PLANNING";
          return (
            <section key={s} className="flex flex-col gap-3">
              <h3 className="flex items-center gap-2.5 px-1 text-[17px] font-bold">
                <span className="as-glow-dot !h-[11px] !w-[11px]" style={{ ["--c" as string]: statusColor(s) } as React.CSSProperties} />
                {statusName(s)}
                <span className="text-[14px] font-semibold tabular-nums text-white/40">{groupCounts[s] ?? g.length}</span>
              </h3>
              {panel(g, s)}
            </section>
          );
        })}
      </div>
    );
  }, [view, rows, grouped, groupCounts, clickTarget, titleOf, statusColor, statusName, t, touch, dataSaver, fenetre]);

  useEffect(() => {
    if (!touch || dataSaver) return;
    const n = affichesNettes(() => bodyEl.current);
    nettes.current = n;
    return n.arrete;
  }, [touch, dataSaver]);
  useEffect(() => nettes.current?.revois(), [body]);

  if (entries.length === 0) {
    return (
      <div className="flex flex-col items-center gap-5 py-20 text-center">
        <p className="text-lg font-bold">{t("myList.empty")}</p>
        {emptyAction}
      </div>
    );
  }

  /* Statut et Listes : menu sous le champ sur PC, panneau du bas au doigt. */
  const dropdown = (key: "status" | "list", title: string, items: React.ReactNode) =>
    touch ? (
      <Sheet open={menu === key} onClose={() => setMenu("")} title={title} contentClassName="as-touch-list px-3 pb-4">
        {items}
      </Sheet>
    ) : menu === key ? (
      <div className="as-list-menu" ref={placeMenu}>{items}</div>
    ) : null;

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-2">
        {editable ? (
          <button
            type="button"
            onClick={() => setManager(true)}
            aria-label={t("listMenu.manager.manage")}
            title={t("listMenu.manager.manage")}
            className="as-list-ib as-stat-card relative"
          >
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => setPanel(true)}
          aria-label={t("listMenu.sortFilter")}
          title={t("listMenu.sortFilter")}
          className={`as-list-ib as-stat-card relative ${nFilters ? "is-on" : ""}`}
        >
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
          {nFilters ? <span className="as-list-ib-badge">{nFilters}</span> : null}
        </button>

        <label className="as-list-field as-stat-card min-w-0 flex-[3_1_220px] cursor-text focus-within:!border-action">
          {/* La loupe pleine des autres icônes du site (20/11/2026, Luc). */}
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" className="shrink-0 text-white/40"><path d="M9.5,16q-2.72,0-4.61-1.89Q3,12.23 3,9.5Q3,6.77 4.89,4.89T9.5,3t4.61,1.89T16,9.5q0,1.1-0.35,2.07T14.7,13.3l5.6,5.6q0.28,0.28 0.28,0.7q0,0.42-0.28,0.7q-0.27,0.27-0.7,0.27T18.9,20.3l-5.6-5.6q-0.75,0.6-1.72,0.95T9.5,16Zm0-2q1.88,0 3.19-1.31T14,9.5T12.69,6.31T9.5,5T6.31,6.31T5,9.5t1.31,3.19T9.5,14Z" /></svg>
          <input
            ref={searchRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Escape" && query) { e.stopPropagation(); setQuery(""); } }}
            placeholder={t("listMenu.search")}
            aria-label={t("listMenu.search")}
            className="min-w-0 flex-1 bg-transparent text-[15px] text-white outline-none placeholder:text-white/35"
          />
          {/* La croix qui vide le champ, et le garde actif (12/11, Luc). */}
          {query ? (
            <button
              type="button"
              onClick={(e) => { e.preventDefault(); setQuery(""); searchRef.current?.focus(); }}
              aria-label={t("listMenu.clearSearch")}
              title={t("listMenu.clearSearch")}
              className="-mr-1 grid h-7 w-7 shrink-0 place-items-center rounded-full text-white/45 transition-colors hover:bg-white/10 hover:text-white"
            >
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
            </button>
          ) : null}
        </label>

        {/* LA NOTE EN COURS, détachable : on arrive ici avec un filtre qu'on n'a
            pas posé sur cet onglet (l'histogramme des notes). Sans elle, une
            liste de six titres passerait pour la liste entière. En OR, la
            couleur des notes partout ailleurs. */}
        {score != null ? (
          <button
            type="button"
            onClick={() => setScore(null)}
            title={t("myList.clearScore")}
            className="inline-flex h-[42px] items-center gap-2 rounded-[12px] bg-as-score/15 px-3 text-sm font-medium text-as-score ring-1 ring-as-score/40 transition-colors hover:bg-as-score/25"
          >
            <span>★ {String(score).replace(".", ",")}</span>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" className="h-3 w-3"><line x1="5" y1="5" x2="19" y2="19" /><line x1="19" y1="5" x2="5" y2="19" /></svg>
          </button>
        ) : null}

        {/* Menu Statut */}
        <div data-list-dd className="relative min-w-0 flex-[2_1_150px] max-sm:basis-[92px]">
          <button
            type="button"
            aria-expanded={menu === "status"}
            onClick={() => setMenu(menu === "status" ? "" : "status")}
            className={`as-list-field as-stat-card w-full justify-between font-semibold ${status !== "all" ? "is-set is-tinted" : ""}`}
            style={status !== "all" ? ({ ["--c" as string]: statusColor(status) } as React.CSSProperties) : undefined}
          >
            <span className="flex min-w-0 items-center gap-2 truncate">
              {status !== "all" ? <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: statusColor(status) }} /> : null}
              <span className="truncate">{status === "all" ? t("listMenu.status") : statusName(status)}</span>
            </span>
            <Chevron className="shrink-0 opacity-50" />
          </button>
          {dropdown("status", t("listMenu.status"), (
            <>
              <MenuItem on={status === "all"} onClick={() => { setStatus("all"); setMenu(""); }} label={t("listMenu.allStatuses")} count={base.length} />
              {(editable ? reg.statusOrder : STATUS_ORDER).filter((s) => statusCounts[s] || customStatusOf(s)).map((s) => (
                <MenuItem key={s} on={status === s} onClick={() => { setStatus(s); setMenu(""); }} color={statusColor(s)} label={statusName(s)} count={statusCounts[s]} />
              ))}
            </>
          ))}
        </div>

        {/* Menu Listes perso */}
        <div data-list-dd className="relative min-w-0 flex-[2_1_150px] max-sm:basis-[92px]">
          <button
            type="button"
            aria-expanded={menu === "list"}
            onClick={() => setMenu(menu === "list" ? "" : "list")}
            className={`as-list-field as-stat-card w-full justify-between font-semibold ${activeList ? "is-set is-tinted" : ""}`}
            style={activeList ? ({ ["--c" as string]: listColor(activeList) } as React.CSSProperties) : undefined}
          >
            <span className="flex min-w-0 items-center gap-2 truncate">
              {activeList ? <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: listColor(activeList) }} /> : null}
              <span className="truncate">{activeList || t("listMenu.lists")}</span>
            </span>
            <Chevron className="shrink-0 opacity-50" />
          </button>
          {dropdown("list", t("listMenu.lists"), (
            <>
              <MenuItem on={!activeList} onClick={() => { setList(""); setMenu(""); }} label={t("listMenu.allEntries")} count={base.length} />
              {localLists.length || anilistLists.length ? (
                /* Dans l'ordre réglé au gestionnaire (registre `customOrder`). */
                orderCustom(
                  [
                    ...localLists.map((l) => ({ name: l.name, count: l.count })),
                    ...anilistLists.map(([n, c]) => ({ name: n, count: c })),
                  ],
                  (x) => x.name,
                  reg.customOrder,
                ).map((x) => (
                  <MenuItem key={x.name} on={activeList === x.name} onClick={() => { setList(x.name); setMenu(""); }} color={listColor(x.name)} label={x.name} count={x.count} />
                ))
              ) : (
                <p className="px-2.5 py-2 text-xs text-white/40">{t("listMenu.noCustomLists")}</p>
              )}
            </>
          ))}
        </div>

        {/* Choix de vue */}
        <ViewSwitch value={pickedView} onChange={chooseView} />
      </div>

      {shown.length === 0 ? (
        /* Sur la plaque des cartes (21/11/2026, Luc) : posé à nu, le texte
           devenait illisible sur un fond de profil clair ou chargé. */
        <div className="flex justify-center py-10">
          <div className="as-stat-card flex w-full max-w-md flex-col items-center gap-2 rounded-[14px] border border-white/[0.12] px-6 py-7 text-center">
            <p className="font-bold text-white">
              {score != null && base.length === 0
                ? t("myList.noneAtScore", { score: String(score).replace(".", ",") })
                : t("listMenu.nothing")}
            </p>
            <p className="text-sm text-white/75">{t("listMenu.nothingHint")}</p>
            {/* Le dégradé de « Voir N résultats », le survol de « Regarder ». */}
            <button type="button" onClick={clearAll} className="as-sfp-apply as-list-clear mt-3 px-6" style={{ flex: "none" }}>
              {t("listMenu.clearAll")}
            </button>
          </div>
        </div>
      ) : (
        /* CHANGEMENT DE DISPOSITION SANS VIDE (20/11/2026, Luc) : plus de
           squelette entre les deux vues (contenu effacé, squelette en fondu,
           puis la vue en fondu : deux fondus et un écran vide). L'ancienne
           vue reste affichée, assombrie, le temps que React rende la nouvelle
           en différé ; la nouvelle s'éclaire ensuite. */
        <div key={view} className={`${viewSwitched ? "as-list-viewin" : ""}${pickedView !== view ? " is-pending" : ""}`}>
          <div ref={bodyEl}>{body}</div>
          {/* `overflow-anchor: none` : Chrome s'ancrait sur ce bloc et, à
              chaque tranche insérée au-dessus, le suivait — la page filait
              d'elle-même jusqu'en bas (mesuré le 27/11/2026). */}
          {more ? <div ref={sentinel} aria-hidden style={{ overflowAnchor: "none" }} /> : null}
        </div>
      )}

      {editable ? (
        <ListManager
          open={manager}
          onClose={() => setManager(false)}
          statusCounts={statusCounts}
          anilistLists={anilistLists}
          localCounts={Object.fromEntries(localLists.map((l) => [l.name, l.count]))}
        />
      ) : null}

      <ListSortFilter
        open={panel}
        onClose={() => setPanel(false)}
        entries={base}
        filters={filters}
        bounds={bounds}
        onChange={changeFilters}
        pool={pre}
        search={query.trim()}
        onClearSearch={() => setQuery("")}
        onRandomPrepare={(f) => {
          const res = applyFilters(pre, f, bounds);
          if (prepared.current && res.some((x) => x.mediaId === prepared.current!.mediaId)) return;
          prepared.current = drawFrom(res, new Set());
          preloadCover(prepared.current);
        }}
        onRandom={(f) => {
          /* Le tirage applique le brouillon : la liste derrière montre les
             mêmes résultats que ceux d'où sort le titre. */
          changeFilters(f);
          const res = applyFilters(pre, f, bounds);
          if (!res.length) return null;
          const p = prepared.current;
          prepared.current = null;
          const e = p && res.some((x) => x.mediaId === p.mediaId) ? p : drawFrom(res, new Set())!;
          setReveal({ entry: e, pool: res, next: queueFrom(res, e, []) });
          return titleOf(e);
        }}
      />

      <RandomReveal
        entry={reveal?.entry ?? null}
        title={reveal ? titleOf(reveal.entry) : ""}
        statusName={reveal ? statusName(reveal.entry.status) : ""}
        color={reveal ? statusColor(reveal.entry.status) : "#fff"}
        progress={reveal ? progressText(reveal.entry, t) : ""}
        onReroll={() => {
          if (!reveal) return;
          const [e, ...rest] = reveal.next.length ? reveal.next : [drawFrom(reveal.pool, new Set([reveal.entry.mediaId]))!];
          setReveal({ entry: e, pool: reveal.pool, next: queueFrom(reveal.pool, e, rest) });
        }}
        onClose={() => setReveal(null)}
      />
    </>
  );
}

/* LES ÉPISODES COMME PARTOUT SUR LE SITE (08/11, Luc) : la règle du bloc
   « En cours de visionnage » (ListBlocks), mêmes clés de traduction —
   « ép. 6 / 12 » ; sans total, la borne est le dernier épisode SORTI suivi
   d'un « + » (« ép. 1109 / 1150+ ») ; sinon « ép. 4 ». */
/* Le tracé occupe 4→20 sur les deux axes : la boîte `4 4 16 16` le fait remplir
   sa case, comme le faisait le `redo` de Font Awesome. */
/* `Row`, `Case` : aussi dans les explications des parametres (components/settings/aides). */
function RewatchIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="4 4 16 16" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M12,20q-3.35,0-5.68-2.32T4,12T6.33,6.32T12,4q1.73,0 3.3,0.71Q16.88,5.43 18,6.75V5q0-0.43 0.29-0.71T19,4t0.71,0.29T20,5v5q0,0.42-0.29,0.71T19,11H14q-0.42,0-0.71-0.29Q13,10.43 13,10q0-0.43 0.29-0.71T14,9h3.2q-0.8-1.4-2.19-2.2T12,6Q9.5,6 7.75,7.75T6,12t1.75,4.25T12,18q1.7,0 3.11-0.86q1.41-0.86 2.19-2.31q0.2-0.35 0.56-0.49t0.74-0.01q0.4,0.13 0.57,0.53T19.15,15.6q-1.03,2-2.93,3.2T12,20Z" />
    </svg>
  );
}

export function progressText(e: ProfileEntry, t: TFunction) {
  if (e.total) return t("profile.blocks.season.progress", { progress: e.progress, total: e.total });
  const out = lastAired(e, Date.now());
  const aired = out && out >= e.progress ? out : null;
  return aired
    ? t("profile.blocks.season.progressAiring", { progress: e.progress, aired })
    : t("profile.blocks.season.progressOpen", { progress: e.progress });
}

/* Une option des menus Statut / Listes, comme `.lf-dd-option` de la référence
   (08/11, Luc) : pastille fixe (une pastille qui brille veut dire
   « diffusion », Luc, 01/01/2027), coche à droite pour
   la sélection, pas de compteur. */
function MenuItem({
  on,
  onClick,
  label,
  color,
}: {
  on: boolean;
  onClick: () => void;
  label: string;
  count?: number;
  color?: string;
}) {
  const c = color || "rgba(255,255,255,.6)";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`as-list-opt${on ? " is-on" : ""}`}
      style={{ ["--c" as string]: color || "#fff" } as React.CSSProperties}
    >
      <span className="as-glow-dot" style={{ ["--c" as string]: c } as React.CSSProperties} />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {on ? (
        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-white/70" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
      ) : null}
    </button>
  );
}

type LigneProps = { entry: ProfileEntry; color: string; statusName: string; href: string; title: string; progress: ReactNode; touch: boolean };

/* Au doigt : la petite affiche, prete avant qu'on arrive dessus ; la nette suit a l'arret
   (lib/mobile/affichesNettes.ts). Economie de donnees : seulement celles qu'on voit. */
function source(cover: string, touch: boolean, eco: boolean) {
  const petite = petiteAffiche(cover);
  if (!touch || eco) return { src: touch ? petite : cover, loading: "lazy" as const, decoding: "async" as const };
  return {
    src: petite,
    "data-petite": petite,
    "data-nette": cover,
    decoding: "sync" as const,
    onError: (ev: React.SyntheticEvent<HTMLImageElement>) => {
      if (ev.currentTarget.src !== cover) ev.currentTarget.src = cover;
    },
  };
}

/* memo : la liste qui grandit ou defile ne recalcule que les lignes qui arrivent. */
export const Case = memo(function Case({
  entry: e,
  color,
  statusName,
  href,
  title,
  progress,
  touch,
  eco,
}: LigneProps & { eco: boolean }) {
  return (
    <LienLeger
      touch={touch}
      href={href}
      className="as-list-card group flex min-w-0 flex-col gap-1.5"
    >
      {/* Le cœur hors du cadre de l'affiche, qui coupe ce qui dépasse. */}
      <span className="relative block">
        <span className="relative block aspect-[2/3] overflow-hidden rounded-[10px] bg-white/10">
          {/* Un <img> nu : `next/image` est en `unoptimized` ici, il ne
              faisait qu'ajouter un composant par case (12/11). */}
          {e.cover ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img {...source(e.cover, touch, eco)} alt="" className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]" />
          ) : null}
        </span>
        {e.favourite ? <HeartIcon className="absolute right-1.5 top-1.5 h-4 w-4 text-action drop-shadow" /> : null}
      </span>
      {/* Le statut à GAUCHE DU TITRE, la pastille du menu Statut à
          l'identique (08/11, Luc). */}
      <span className="flex min-w-0 items-center gap-2" title={statusName}>
        <span className="as-glow-dot !h-2 !w-2" style={{ ["--c" as string]: color } as React.CSSProperties} />
        <span className="as-hover-title truncate text-[13px] font-semibold">{title}</span>
      </span>
      {/* La note sort de l'affiche : en bas à droite, sur la ligne de la
          méta (08/11, Luc). */}
      <span className="flex min-w-0 items-center gap-2 text-[11px] tabular-nums text-white/40">
        <span className="min-w-0 flex-1 truncate">
          {progress}{e.format ? ` · ${prettyFormat(e.format)}` : ""}
        </span>
        {e.score ? <span className="shrink-0 font-bold text-as-score">★ {e.score}</span> : null}
      </span>
    </LienLeger>
  );
});

const Ligne = memo(function Ligne({
  entry: e,
  color,
  statusName,
  href,
  title,
  progress,
  touch,
}: LigneProps) {
  return (
    <LienLeger
      touch={touch}
      href={href}
      className={`as-list-row as-list-row-compact group grid grid-cols-[10px_minmax(0,1fr)_40px_96px] items-center gap-3 px-3 py-2 text-sm shadow-[inset_0_-1px_0_rgba(255,255,255,0.04)] transition-[background-color] last:shadow-none hover:bg-white/[0.06] sm:grid-cols-[10px_minmax(0,1fr)_110px_130px_40px_110px]`}
    >
      <span className="h-2 w-2 rounded-full" style={{ background: color }} title={statusName} />
      <span className="as-hover-title truncate font-medium">{title}</span>
      <span className="hidden truncate text-xs text-white/40 sm:block">{[e.format && prettyFormat(e.format), e.year].filter(Boolean).join(" · ")}</span>
      <span className="hidden truncate text-xs text-white/40 sm:block">{e.studio ?? ""}</span>
      <span className="text-center text-xs font-bold tabular-nums text-as-score">{e.score || "–"}</span>
      <span className="truncate text-center text-xs tabular-nums text-white/50">{progress}</span>
    </LienLeger>
  );
});

export const Row = memo(function Row({
  entry,
  color,
  statusName,
  href,
  title,
  progress,
  touch,
  eco,
}: LigneProps & { eco: boolean }) {
  const sub = [entry.format && prettyFormat(entry.format), entry.year, entry.studio].filter(Boolean).join(" · ");
  return (
    <LienLeger
      touch={touch}
      href={href}
      /* `as-list-row` : une ligne hors de l'écran n'est ni mise en page ni
         peinte (cf. globals.css). */
      /* Plus grande depuis le 08/11 (Luc) : affiche 56×80, titre en 16 px. */
      className={`as-list-row group flex items-center gap-4 py-2 pl-2 pr-4 shadow-[inset_0_-1px_0_rgba(255,255,255,0.04)] transition-colors last:shadow-none hover:bg-white/[0.06]`}
    >
      {entry.cover && touch ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img {...source(entry.cover, touch, eco)} alt="" width={56} height={80} className="h-20 w-14 shrink-0 rounded-lg object-cover" />
      ) : entry.cover ? (
        /* L'affiche « large » d'AniList (230 px) reduite a 56 px sortait floue et
           crenelee (12/11, Luc) : la « medium » (100 px) en 1x, la large en 2x. */
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={entry.cover.replace("/cover/large/", "/cover/medium/")}
          srcSet={entry.cover.includes("/cover/large/") ? `${entry.cover.replace("/cover/large/", "/cover/medium/")} 1x, ${entry.cover} 2x` : undefined}
          alt=""
          width={56}
          height={80}
          loading="lazy"
          decoding="async"
          className="h-20 w-14 shrink-0 rounded-lg object-cover"
        />
      ) : (
        <div className="h-20 w-14 shrink-0 rounded-lg bg-white/10" />
      )}

      {/* Disposition n° 02 de l'artefact des lignes, retenue par Luc le 08/11 :
          le statut passe SOUS le titre, en pastille, devant la méta — sans le
          liseré coloré à gauche. La droite ne garde que les chiffres. */}
      <div className="min-w-0 flex-1">
        <p className="as-hover-title as-row-title truncate text-base font-semibold">{title}</p>
        <div className="mt-1.5 flex min-w-0 items-center gap-2">
          <span
            className="shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold"
            style={{ color, background: `${color}24`, boxShadow: `inset 0 0 0 1px ${color}66` }}
          >
            {statusName}
          </span>
          {sub ? <span className="truncate text-[13px] text-white/40">{sub}</span> : null}
        </div>
      </div>
      {entry.repeat ? (
        /* L'icone des revisionnages choisie par Luc le 15/11 (remplace `redo` de Font Awesome). */
        /* A l'echelle de la case des episodes (text-sm, 32 px de haut), 12/11 Luc. */
        <span className="flex shrink-0 items-center gap-1.5 text-sm font-semibold tabular-nums text-white/75" title={`×${entry.repeat}`}>
          <RewatchIcon className="h-3.5 w-3.5" />
          {entry.repeat}
        </span>
      ) : null}
      {entry.favourite ? <HeartIcon className="h-[18px] w-[18px] shrink-0 text-action" /> : null}
      {/* Les épisodes dans une case, centrés, jumelle neutre de celle de la note (08/11, Luc). */}
      <span className="as-row-ep min-w-[5.5rem] shrink-0 whitespace-nowrap rounded-lg bg-white/[0.07] px-2.5 py-1.5 text-center text-sm font-semibold tabular-nums text-white/75 ring-1 ring-white/[0.08]">
        {progress}
      </span>
      {entry.score ? (
        <span className="w-12 shrink-0 rounded-lg bg-as-score/10 py-1.5 text-center text-sm font-bold text-as-score">{entry.score}</span>
      ) : (
        <span className="w-12 shrink-0 max-sm:hidden" />
      )}
    </LienLeger>
  );
});

/* Un titre au hasard parmi `pool`, hors `skip` (tout `pool` si rien d'autre). */
function drawFrom(pool: ProfileEntry[], skip: Set<number>): ProfileEntry | null {
  const left = pool.filter((x) => !skip.has(x.mediaId));
  const from = left.length ? left : pool;
  return from.length ? from[Math.floor(Math.random() * from.length)] : null;
}

/* La file des trois prochains tirages après `cur`, complétée au hasard, sans
   doublon ; chaque affiche est chargée d'avance. */
function queueFrom(pool: ProfileEntry[], cur: ProfileEntry, kept: ProfileEntry[]): ProfileEntry[] {
  const q = kept.slice(0, 3);
  const skip = new Set([cur.mediaId, ...q.map((x) => x.mediaId)]);
  while (q.length < 3 && skip.size < pool.length) {
    const e = drawFrom(pool, skip)!;
    skip.add(e.mediaId);
    q.push(e);
  }
  q.forEach(preloadCover);
  return q;
}

function preloadCover(e: ProfileEntry | null) {
  if (!e?.cover || typeof window === "undefined") return;
  const img = new Image();
  img.decoding = "async";
  img.src = e.cover;
}
