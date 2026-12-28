import { type RefObject, useEffect, useLayoutEffect, useRef, useState, startTransition } from "react";
import { useEntranceReplay } from "@/lib/profile/useKeepAliveTabs";
import { useTranslation } from "react-i18next";

const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

/**
 * L'ENTRÉE D'UNE LISTE, comme « Répartition par statut » (StatusesBlock,
 * ListBlocks.tsx) : les lignes `[data-row]` attendent, invisibles, que le bloc
 * soit à l'écran ET que la liste n'ait plus bougé depuis un instant
 * (`settled`, null = pas encore prête) ; puis elles tombent en place l'une
 * après l'autre. L'appelant cache ses lignes et garde ses barres à zéro tant
 * que la valeur rendue est `false`. En Web Animations : le Chrome de Luc est
 * en `prefers-reduced-motion`. Servi à « Affinité de goûts » et « En cours de
 * visionnage » (08/11/2026).
 */
export function useRowsEntrance(ref: RefObject<HTMLElement | null>, settled: string | null) {
  const [seen, setSeen] = useState(false);
  const [entered, setEntered] = useState(false);
  /* Onglet quitté : retour à l'état d'avant l'entrée, rejouée au retour. */
  useEntranceReplay(() => {
    setSeen(false);
    setEntered(false);
  });
  useEffect(() => {
    const el = ref.current;
    if (seen || !el) return;
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting)) setSeen(true);
    });
    io.observe(el);
    return () => io.disconnect();
  });
  useEffect(() => {
    if (entered || !seen || settled == null) return;
    const go = setTimeout(() => setEntered(true), 80);
    return () => clearTimeout(go);
  }, [entered, seen, settled]);
  useIsoLayoutEffect(() => {
    if (!entered) return;
    const rows = ref.current?.querySelectorAll<HTMLElement>("[data-row]") ?? [];
    /* Plafonné : une longue liste ne fait pas attendre ses dernières lignes,
       qui sont de toute façon sous le pli. */
    Array.from(rows).forEach((row, i) =>
      row.animate(
        [
          { opacity: 0, transform: "translateY(-14px)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: 180, delay: Math.min(i, 15) * 20, easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" },
      ),
    );
  }, [entered]);
  return entered;
}

/**
 * UNE LONGUE BANDE RENDUE AU FIL DU DÉFILEMENT (19/12/2026, passe grosses
 * listes). « En cours de visionnage » et la vitrine montaient TOUTES leurs
 * cartes : 2 880 éléments pour 230 titres en cours, la moitié de la page, alors
 * qu'une quinzaine se voit. On rend `FIRST` cartes, puis la suite par tranches
 * quand `end` (posé après la dernière) approche du bord visible de `root`.
 * En transition : un défilement n'attend jamais le rendu.
 */
const FIRST = 24;
export function useGrowing(root: { current: HTMLElement | null }, total: number) {
  const [limit, setLimit] = useState(FIRST);
  const end = useRef<HTMLSpanElement>(null);
  const more = limit < total;
  useEffect(() => {
    const el = end.current;
    if (!more || !el || !root.current) return;
    const io = new IntersectionObserver(
      (es) => {
        if (!es.some((e) => e.isIntersecting)) return;
        io.disconnect();
        startTransition(() => setLimit((n) => n + FIRST));
      },
      { root: root.current, rootMargin: "600px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [more, limit, root]);
  return { limit, more, end };
}

/**
 * Le petit outillage partagé par les widgets du profil.
 *
 * `EmptyBlock` est le plus important des trois : c'est lui qui tient la règle
 * posée le 31/08/2026 — un bloc dont la source n'existe pas encore garde sa
 * place et DIT ce qui lui manque, au lieu d'afficher des chiffres inventés.
 */

export function EmptyBlock({ note }: { note: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-white/10 px-4 py-6 text-center">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        className="h-6 w-6 text-white/25"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v4M12 16h.01" />
      </svg>
      <p className="max-w-[26rem] font-karla text-[11px] leading-relaxed text-white/40">
        {note}
      </p>
    </div>
  );
}

/**
 * UN NOMBRE QUI MONTE jusqu'à `value` une fois `run` vrai, au rythme de
 * l'anneau de l'objectif (0,1 s de retard, 0,9 s, même courbe qui freine).
 * Avant : 0. Une valeur qui change ensuite glisse depuis la précédente.
 */
export function useCountUp(value: number, run: boolean, ms = 900, delay = 100): number {
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    /* Pas encore (ou plus : onglet quitté, cf. useEntranceReplay) : repart de
       zéro, pour remonter à nouveau. */
    if (!run) {
      from.current = 0;
      setShown(0);
      return;
    }
    const a = from.current;
    let raf = 0;
    const t0 = performance.now() + delay;
    const tick = (now: number) => {
      const k = Math.min(1, Math.max(0, (now - t0) / ms));
      const v = a + (value - a) * (1 - Math.pow(1 - k, 3));
      from.current = v;
      setShown(Math.round(v));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, run, ms, delay]);
  return shown;
}

/**
 * UN NOMBRE QUI MONTE SANS RIEN POUSSER (08/11/2026, Luc : « le contenu
 * tremble car la taille du texte change »). La valeur finale est posée,
 * invisible, dans la même case de grille : elle fixe la largeur dès la
 * première image, et les chiffres à chasse fixe (`tabular-nums`) ne bougent pas
 * en défilant.
 */
export function SteadyNumber({ value, final }: { value: number; final: number }) {
  return (
    <span className="inline-grid justify-items-end tabular-nums">
      <span className="invisible [grid-area:1/1]" aria-hidden>
        {final}
      </span>
      <span className="[grid-area:1/1]">{value}</span>
    </span>
  );
}

/**
 * Barre horizontale d'un classement. `pct` est déjà borné par l'appelant.
 *
 * Son épaisseur est une VARIABLE et pas une classe : « Répartition par statut »
 * la fait grandir avec sa carte, par requête de conteneur, et une classe
 * Tailwind ajoutée par-dessus une autre ne gagne pas — à spécificité égale
 * c'est l'ordre dans la feuille qui tranche, pas l'ordre dans l'attribut. Les
 * autres appelants ne déclarent rien et gardent les 5 px d'origine.
 */
export function Bar({ pct, color }: { pct: number; color?: string }) {
  return (
    <span
      className="block w-full overflow-hidden rounded-full bg-white/[0.07]"
      style={{ height: "var(--as-bar-h, 5px)" }}
    >
      {/* ZÉRO, C'EST UNE PISTE VIDE. Le plancher ci-dessous existe pour qu'un
          PETIT avancement se voie ; appliqué à rien, il dessinait un bout de
          barre sous « 0 / 20 », c'est-à-dire un progrès qui n'existe pas. */}
      {/* TOUJOURS MONTÉE, À LARGEUR NULLE QUAND IL N'Y A RIEN (25/10/2026) :
          c'est ce qui permet à une barre de POUSSER depuis zéro — une ligne qui
          apparaît, un réglage qui fait remonter un compte. Démontée à zéro,
          elle réapparaissait d'un coup à sa longueur finale. */}
      <span
        /* La longueur s'anime : un réglage qui change les comptes fait
           glisser les barres au lieu de les faire sauter (25/10/2026). */
        className="block h-full rounded-full transition-[width] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
        style={{
          /* Le plancher est en `%` — 2 % de la piste — mais une piste epaisse le
             rend ridicule : a 11 px de haut, ces 2 % dessinent une pastille
             ECRASEE, plus haute que large, et le petit statut a l'air casse
             plutot que petit. Le plancher est donc aussi de la hauteur de la
             barre, ce qui en fait un disque propre. Rien quand il n'y a rien. */
          minWidth: pct > 0 ? "var(--as-bar-h, 5px)" : 0,
          width: pct > 0 ? `${Math.max(2, Math.min(100, pct))}%` : "0%",
          background:
            color ||
            "linear-gradient(90deg, var(--brand-primary, #E94560), var(--brand-secondary, #FF7F57))",
        }}
      />
    </span>
  );
}

/* `Column` vivait ici — une barre et son etiquette, pour les histogrammes. Un
   seul bloc s'en servait, « Notes attribuees », et il a du apprendre les
   graduations et le survol : la barre ne peut plus etre un composant qui ignore
   l'echelle sur laquelle elle est posee. Elle est donc rendue sur place
   (ListBlocks.tsx). Rien d'autre n'en dependait. */

/** « aujourd'hui », « il y a 3 j » — la fraîcheur d'une lecture, sans librairie. */
export function useAgo(): (timestamp: number) => string {
  const { t } = useTranslation();
  return (timestamp: number) => {
    const mins = Math.max(0, Math.round((Date.now() - timestamp) / 60000));
    if (mins < 60) return t("profile.ago.minutes", { count: mins });
    const hours = Math.round(mins / 60);
    if (hours < 24) return t("profile.ago.hours", { count: hours });
    const days = Math.round(hours / 24);
    if (days < 7) return t("profile.ago.days", { count: days });
    return t("profile.ago.weeks", { count: Math.round(days / 7) });
  };
}
