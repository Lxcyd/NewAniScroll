/**
 * LES SQUELETTES DES ONGLETS DU PROFIL (21/11/2026, Luc : « fait un skeleton
 * preview […] pour que quand on switch de menu ce soit fluide »).
 *
 * Affichés le temps de la PREMIÈRE ouverture d'un onglet (code pas encore
 * chargé, ou premier rendu en cours en arrière-plan) ; ensuite l'onglet reste
 * monté et revient instantanément (pages/en/profile/[user].tsx). Mêmes cartes
 * que le vrai contenu (`as-stat-card`, donc le même flou sur l'illustration) et
 * la même pulsation que le squelette des amis (ProfileFriends).
 */

const Bone = ({ className = "", delay = 0 }: { className?: string; delay?: number }) => (
  <div className={`animate-pulse rounded-lg bg-white/[0.07] ${className}`} style={delay ? { animationDelay: `${delay}ms` } : undefined} />
);

const Card = ({ className = "", children, style }: { className?: string; children?: React.ReactNode; style?: React.CSSProperties }) => (
  <div className={`as-stat-card rounded-2xl ring-1 ring-white/[0.07] ${className}`} style={style}>{children}</div>
);

/* LE SQUELETTE RESPECTE CE QUI VA S'AFFICHER (28/11/2026, Luc : « ils
   doivent respecter ce qui sera affiché »). Vue et tri sont lus là où
   l'onglet les lit (localStorage, mêmes clés) : le squelette d'un onglet n'est
   jamais rendu au serveur (lazyTabs.ts), la lecture est donc sans risque
   d'hydratation. Mesures reprises des vrais composants : champs de 42 px
   (`.as-list-field`), sélecteur de vue de 118 px (ViewSwitch). */
type ViewKind = "cards" | "grid" | "compact";
function readView(key: string): ViewKind {
  try {
    const v = localStorage.getItem(key);
    if (v === "cards" || v === "grid" || v === "compact") return v;
  } catch {}
  return "cards";
}
/** La barre de choix de vue : trois cases de 36 px dans une plaque de 42. */
const ViewSwitchBone = () => <Card className="h-[42px] w-[118px] shrink-0 !rounded-[12px]" />;

/** Ma liste (components/profile/ProfileList.tsx) : sa barre d'outils, puis la
 *  vue choisie sous l'intertitre du premier statut. `editable` : le bouton de
 *  gestion des listes, sur son propre profil seulement. */
export function ListSkeleton({ editable = false }: { editable?: boolean }) {
  const view = readView("as-profile-list-view");
  let grouped = true;
  try {
    const s = JSON.parse(localStorage.getItem("as-profile-list-sort2") || "null");
    if (s?.sort && s.sort !== "status") grouped = false;
  } catch {}
  const panel =
    view === "grid" ? (
      <Card className="grid grid-cols-[repeat(auto-fill,minmax(max(112px,calc((100%_-_7*0.875rem)/8)),1fr))] gap-3.5 p-3.5 sm:p-4">
        {Array.from({ length: 16 }, (_, i) => (
          <div key={i} className="flex min-w-0 flex-col gap-1.5">
            <Bone className="aspect-[2/3] w-full !rounded-[10px]" delay={(i % 8) * 50} />
            <Bone className="h-3.5 w-4/5" delay={(i % 8) * 50} />
            <Bone className="h-3 w-1/2" delay={(i % 8) * 50} />
          </div>
        ))}
      </Card>
    ) : view === "compact" ? (
      <Card className="overflow-hidden !rounded-xl">
        {Array.from({ length: 12 }, (_, i) => (
          <div key={i} className="grid h-9 grid-cols-[10px_minmax(0,1fr)_40px_96px] items-center gap-3 px-3 shadow-[inset_0_-1px_0_rgba(255,255,255,0.04)] last:shadow-none sm:grid-cols-[10px_minmax(0,1fr)_110px_130px_40px_110px]">
            <Bone className="h-2 w-2 !rounded-full" delay={i * 40} />
            <Bone className="h-3.5 w-1/2" delay={i * 40} />
            <Bone className="h-3 w-3/4 max-sm:hidden" delay={i * 40} />
            <Bone className="h-3 w-2/3 max-sm:hidden" delay={i * 40} />
            <Bone className="mx-auto h-3 w-5" delay={i * 40} />
            <Bone className="mx-auto h-3 w-16" delay={i * 40} />
          </div>
        ))}
      </Card>
    ) : (
      <Card className="overflow-hidden">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="flex items-center gap-4 py-2 pl-2 pr-4 shadow-[inset_0_-1px_0_rgba(255,255,255,0.04)] last:shadow-none">
            <Bone className="h-20 w-14 shrink-0" delay={i * 60} />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <Bone className="h-4 w-1/2 max-w-[320px]" delay={i * 60} />
              <div className="flex items-center gap-2">
                <Bone className="h-5 w-16 !rounded-full" delay={i * 60} />
                <Bone className="h-3.5 w-40" delay={i * 60} />
              </div>
            </div>
            {/* La case des épisodes ; celle de la note reste vide tant qu'on ne
                sait pas si l'anime est noté — comme la vraie ligne. */}
            <Bone className="h-8 w-[5.5rem] shrink-0" delay={i * 60} />
            <span className="w-12 shrink-0" />
          </div>
        ))}
      </Card>
    );
  return (
    <div aria-hidden>
      <div className="mb-5 flex flex-wrap items-center gap-2">
        {editable ? <Card className="h-[42px] w-[42px] !rounded-[12px]" /> : null}
        <Card className="h-[42px] w-[42px] !rounded-[12px]" />
        <Card className="h-[42px] min-w-0 flex-[3_1_220px] !rounded-[12px]" />
        <Card className="h-[42px] min-w-0 flex-[2_1_150px] !rounded-[12px]" />
        <Card className="h-[42px] min-w-0 flex-[2_1_150px] !rounded-[12px]" />
        <ViewSwitchBone />
      </div>
      {grouped ? (
        <section className="flex flex-col gap-3">
          <div className="flex h-[26px] items-center gap-2.5 px-1">
            <Bone className="h-[11px] w-[11px] !rounded-full" />
            <Bone className="h-4 w-24" />
          </div>
          {panel}
        </section>
      ) : (
        panel
      )}
    </div>
  );
}

/** Aperçu et Statistiques (components/profile/WidgetGrid.tsx) : chaque bloc
 *  de la disposition à SA place — 4 colonnes, rangées de 230 px, gouttières de
 *  16 px (lib/profile/grid.ts) ; empilés sur toute la largeur sous 600 px,
 *  comme la vraie grille. Sans disposition : deux colonnes de cartes. */
export function GridSkeleton({ layout }: { layout?: { i: string; x: number; y: number; w: number; h: number }[] }) {
  if (!layout?.length) {
    return (
      <div aria-hidden className="grid gap-4 md:grid-cols-2">
        {Array.from({ length: 4 }, (_, i) => (
          <Card key={i} className="flex h-[230px] flex-col gap-3 p-5">
            <Bone className="h-4 w-32" delay={i * 70} />
            <Bone className="w-full flex-1" delay={i * 70} />
          </Card>
        ))}
      </div>
    );
  }
  const items = layout.slice().sort((a, b) => a.y - b.y || a.x - b.x);
  return (
    <div aria-hidden className="as-grid-skel grid grid-cols-1 gap-4 min-[600px]:grid-cols-4 min-[600px]:[grid-auto-rows:230px]">
      {items.map((it, n) => (
        <Card
          key={it.i}
          /* La place en grille au-dessus de 600 px ; dessous, la hauteur du bloc
             empilé. Des variables plutôt qu'un style direct : un style en
             ligne ne connaît pas les points de rupture. */
          className="flex flex-col gap-3 p-5 max-[599px]:h-[var(--h)] min-[600px]:[grid-column:var(--c)] min-[600px]:[grid-row:var(--r)]"
          style={{
            ["--c" as string]: `${it.x + 1} / span ${it.w}`,
            ["--r" as string]: `${it.y + 1} / span ${it.h}`,
            ["--h" as string]: `${it.h * 230 + (it.h - 1) * 16}px`,
          }}
        >
          <Bone className="h-4 w-32" delay={n * 70} />
          <Bone className="w-full flex-1" delay={n * 70} />
        </Card>
      ))}
    </div>
  );
}

/** Badges (components/profile/ProfileBadges.tsx) : la recherche, la rareté,
 *  les filtres et la vue ; puis le sommaire des familles à gauche et la vue
 *  choisie à droite. */
export function BadgesSkeleton() {
  const view = readView("as-profile-badges-view");
  return (
    <div aria-hidden className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Card className="h-[42px] min-w-0 flex-[3_1_220px] !rounded-[12px]" />
        <div className="flex flex-wrap items-center gap-2">
          <Card className="h-[42px] w-[240px] !rounded-[12px]" />
          <Card className="h-[42px] w-[262px] !rounded-[12px]" />
          <ViewSwitchBone />
        </div>
      </div>
      <div className="mt-2 grid items-start gap-5 lg:grid-cols-[190px_minmax(0,1fr)]">
        <Card className="min-w-0 !rounded-xl p-1.5">
          <div className="mb-1.5 flex items-baseline justify-between border-b border-white/[.08] px-2.5 pb-2 pt-1">
            <Bone className="h-6 w-20" />
          </div>
          <div className="flex gap-1 overflow-hidden lg:flex-col">
            {Array.from({ length: 9 }, (_, i) => (
              <div key={i} className="flex h-[31px] shrink-0 items-center justify-between gap-3 px-2.5 max-lg:w-28">
                <Bone className="h-3 w-20" delay={i * 40} />
                <Bone className="h-2.5 w-6 max-lg:hidden" delay={i * 40} />
              </div>
            ))}
          </div>
        </Card>
        <BadgeViewSkeleton view={view} />
      </div>
    </div>
  );
}

/** Badges, au changement de vue (24/11/2026, Luc) : la forme de la vue
 *  CHOISIE, le temps qu'elle se rende — mêmes hauteurs que ses vraies lignes
 *  (les `contain-intrinsic-size` de `.as-badge-row`, globals.css). */
export function BadgeViewSkeleton({ view }: { view: "cards" | "grid" | "compact" }) {
  const head = (
    <Card className="flex items-center gap-3 !rounded-lg py-2.5 pl-3 pr-4">
      <Bone className="h-5 w-36" />
      <Bone className="h-3 w-48 max-sm:hidden" />
    </Card>
  );
  const body =
    view === "grid" ? (
      <Card className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2 p-2.5 sm:p-3">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="flex h-[223px] flex-col items-center gap-2 rounded-xl p-2.5 ring-1 ring-white/[.06]">
            <Bone className="h-[84px] w-[84px] !rounded-full" delay={i * 50} />
            <Bone className="h-3.5 w-3/4" delay={i * 50} />
            <Bone className="h-3 w-1/2" delay={i * 50} />
            <Bone className="mt-auto h-1.5 w-full" delay={i * 50} />
          </div>
        ))}
      </Card>
    ) : view === "compact" ? (
      <Card className="overflow-hidden !rounded-xl">
        {Array.from({ length: 9 }, (_, i) => (
          <div key={i} className="flex h-[60px] items-center gap-3 px-3 shadow-[inset_0_-1px_0_rgba(255,255,255,0.04)] last:shadow-none">
            <Bone className="h-12 w-12 shrink-0 !rounded-full" delay={i * 50} />
            <Bone className="h-3.5 w-40" delay={i * 50} />
            <Bone className="ml-auto h-1.5 w-1/4" delay={i * 50} />
          </div>
        ))}
      </Card>
    ) : (
      <div className="flex flex-col gap-1.5">
        {Array.from({ length: 5 }, (_, i) => (
          <Card key={i} className="flex h-[118px] items-center gap-4 !rounded-xl p-3">
            <Bone className="h-[100px] w-[100px] shrink-0 !rounded-full" delay={i * 60} />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <Bone className="h-4 w-1/3" delay={i * 60} />
              <Bone className="h-3 w-2/3" delay={i * 60} />
              <Bone className="mt-1 h-1.5 w-full" delay={i * 60} />
            </div>
          </Card>
        ))}
      </div>
    );
  return (
    <div aria-hidden className="flex min-w-0 flex-col gap-3">
      {head}
      {body}
    </div>
  );
}

/** Amis (components/profile/ProfileFriends.tsx) : la carte et son en-tête,
 *  puis la grille de cartes de son propre chargement. */
export function FriendsSkeleton() {
  return (
    <section aria-hidden className="as-stat-card rounded-[20px] px-5 py-5 ring-1 ring-white/10 sm:px-6">
      <div className="mb-5 flex items-center gap-3">
        <Bone className="h-9 w-9 !rounded-xl" />
        <Bone className="h-5 w-24" />
      </div>
      <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="h-[72px] animate-pulse rounded-2xl bg-white/[0.05]" style={{ animationDelay: `${i * 80}ms` }} />
        ))}
      </div>
    </section>
  );
}
