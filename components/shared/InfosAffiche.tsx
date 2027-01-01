import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import type { Info } from "@/lib/prefs/affichePrefs";
import { useInfosAffiche } from "@/lib/prefs/affichePrefs";
import { onPreview, peekPreview } from "@/lib/preview/previewStore";
import { useVf } from "@/lib/watch/vfAffiches";
import PastilleDiffusion from "./PastilleDiffusion";

/**
 * LES INFOS SUR UNE AFFICHE, seul endroit qui les dessine (docs/COMPOSANTS.md).
 *
 * A poser dans la boite de l'image (`relative`), APRES ce que la rangee y met deja : les etiquettes
 * d'une rangee gardent leur place, les infos se decalent (`.as-infos`, styles/affiches.css).
 *
 * Les donnees : ce que la carte sait deja (`a`), sinon l'apercu (lib/preview), precharge quand
 * l'affiche arrive a l'ecran. `data-infos-manque` dit au prechargement qu'il en faut un.
 */
type Jour = { year?: number | null; month?: number | null; day?: number | null } | null;
export type Connu = {
  status?: string | null;
  averageScore?: number | null;
  note?: number | null;
  episodes?: number | null;
  eps?: number | null;
  format?: string | null;
  nextAiringEpisode?: { episode?: number | null; airingAt?: number | null } | null;
  startDate?: Jour;
  endDate?: Jour;
  /** Connu d'avance (l'exemple des parametres). */
  vf?: boolean;
};

const ETATS = new Set(["RELEASING", "NOT_YET_RELEASED", "FINISHED", "CANCELLED", "HIATUS"]);
const H48 = 48 * 3_600_000;
const SEMAINE = 7 * 86_400_000;

/* Une seule horloge pour toutes les affiches. null au premier rendu : le serveur n'a pas l'heure du visiteur. */
let heure = 0;
let horloge = 0;
const ecoutes = new Set<() => void>();
const surMinute = (cb: () => void) => {
  ecoutes.add(cb);
  if (!horloge)
    horloge = window.setInterval(() => {
      heure = Date.now();
      ecoutes.forEach((f) => f());
    }, 60_000);
  return () => {
    ecoutes.delete(cb);
    if (ecoutes.size) return;
    window.clearInterval(horloge);
    horloge = heure = 0;
  };
};
const useHeure = () => useSyncExternalStore<number | null>(surMinute, () => (heure ||= Date.now()), () => null);

/** Le dernier episode est sorti il y a moins de 48 h. AniList ne donne que le PROCHAIN : le
    precedent est une semaine avant. */
function estNouveau(status: string | null | undefined, n: Connu["nextAiringEpisode"], debut: Jour, fin: Jour, m: number): boolean {
  const recent = (ms: number) => ms <= m && m - ms < H48;
  const jour = (d: Jour) => (d?.year && d.month && d.day ? Date.UTC(d.year, d.month - 1, d.day) : NaN);
  if (n?.airingAt) {
    const quand = n.airingAt * 1000;
    if (quand <= m) return recent(quand);
    if (status !== "RELEASING" || (n.episode ?? 0) < 2) return false;
    return recent(n.episode === 2 && debut?.day ? jour(debut) : quand - SEMAINE);
  }
  return status === "FINISHED" && recent(jour(fin));
}

/** « 10 janvier », « avril 2027 » ou « 2027 » : ce qui est annonce, pas plus. */
function dateSortie(d: Jour, l: string, m: number): string | null {
  if (!d?.year) return null;
  if (!d.month) return String(d.year);
  const o: Intl.DateTimeFormatOptions = d.day
    ? { day: "numeric", month: "long", ...(d.year !== new Date(m).getFullYear() && { year: "numeric", month: "short" }) }
    : { month: "long", year: "numeric" };
  return new Intl.DateTimeFormat(l, { ...o, timeZone: "UTC" }).format(Date.UTC(d.year, d.month - 1, d.day || 1));
}

/** « 4 j », « 5 h » ou « 12 min » : une seule unite, l'etiquette est courte. */
function dans(ms: number, l: string): string {
  const min = Math.max(1, Math.round(ms / 60_000));
  const [n, unit] = min >= 1440 ? [Math.floor(min / 1440), "day"] : min >= 60 ? [Math.floor(min / 60), "hour"] : [min, "minute"];
  return new Intl.NumberFormat(l, { style: "unit", unit, unitDisplay: "short" }).format(n);
}

type Props = {
  id: number | string;
  a?: Connu;
  /** Ce que la rangee dit deja. */
  sans?: readonly Info[];
  /** Les parametres : l'info que l'on regarde ressort, les autres palissent. */
  vise?: Info | null;
  /** Ce qui n'est pas l'affiche d'un vrai anime ne demande rien. */
  exemple?: boolean;
};
const RIEN: Connu = {};

export default function InfosAffiche({ id: brut, a = RIEN, sans, vise, exemple }: Props) {
  const { t, i18n } = useTranslation();
  const l = i18n.language;
  const id = Number(brut);
  const prefs = useInfosAffiche();
  const p = useSyncExternalStore((cb) => onPreview(id, cb), () => (exemple ? null : peekPreview(id)), () => undefined);
  const m = useHeure();
  const on = (k: Info) => prefs[k] && !sans?.includes(k);
  const vf = useVf(id, p?.idMal, on("vf") && !exemple) || a.vf === true;

  /* Une entree de liste a aussi un `status` (« CURRENT ») : ce n'est pas celui de l'anime. */
  const sien = a.status && ETATS.has(a.status) ? a.status : undefined;
  const status = sien ?? p?.status;
  const noteSue = a.averageScore !== undefined ? a.averageScore : a.note;
  const epsSus = a.episodes !== undefined ? a.episodes : a.eps;
  const note = noteSue ?? p?.averageScore;
  const episodes = epsSus ?? p?.episodes;
  const suivant = a.nextAiringEpisode?.airingAt ? a.nextAiringEpisode : p?.nextAiringEpisode;
  const debut = a.startDate ?? p?.startDate ?? null;
  const fin = a.endDate ?? p?.endDate ?? null;

  const manque =
    !exemple &&
    id > 0 &&
    p === undefined &&
    ((on("pastille") && !sien) ||
      (on("note") && noteSue === undefined) ||
      (on("episodes") && epsSus === undefined) ||
      (on("prochain") && sien !== "FINISHED" && !a.nextAiringEpisode?.airingAt) ||
      (on("date") && (!sien || (sien === "NOT_YET_RELEASED" && !a.startDate))) ||
      on("nouveau") ||
      on("vf"));

  const classe = (k: Info, plus = "") => `as-info ${plus}${vise && vise !== k ? " est-pale" : ""}`;
  const bas: [Info, string][] = [];
  if (on("prochain") && m && suivant?.episode && suivant.airingAt && suivant.airingAt * 1000 > m)
    bas.push(["prochain", t("affiche.prochain", { ep: suivant.episode, temps: dans(suivant.airingAt * 1000 - m, l) })]);
  const date = on("date") && m && status === "NOT_YET_RELEASED" ? dateSortie(debut, l, m) : null;
  if (date) bas.push(["date", date]);
  if (on("episodes") && episodes) bas.push(["episodes", episodes === 1 && (a.format ?? p?.format) === "MOVIE" ? t("affiche.film") : t("home.nbEpisodes", { count: episodes })]);

  return (
    <span className="as-infos" data-infos-manque={manque ? id : undefined}>
      <span className="as-infos-hg">
        {on("pastille") && <PastilleDiffusion status={status} className={vise && vise !== "pastille" ? "est-pale" : ""} />}
        {on("nouveau") && m && estNouveau(status, suivant, debut, fin, m) && <em className={classe("nouveau", "est-rose")}>{t("affiche.nouveau")}</em>}
      </span>
      {on("note") && !!note && (
        <span className="as-infos-hd">
          <em className={classe("note", "as-note")}>{(note / 10).toLocaleString(l, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</em>
        </span>
      )}
      <span className="as-infos-bas">
        {/* Deux au plus : au-dela, on ne voit plus l'image. */}
        <span>
          {bas.slice(0, 2).map(([k, texte]) => (
            <em key={k} className={classe(k)}>{texte}</em>
          ))}
        </span>
        {on("vf") && vf && <em className={classe("vf")}>{t("affiche.vf")}</em>}
      </span>
    </span>
  );
}
