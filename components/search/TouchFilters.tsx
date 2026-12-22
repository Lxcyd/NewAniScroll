import { useState } from "react";
import { useTranslation } from "react-i18next";
import { optionLabel } from "@/lib/i18n/mediaLabel";
import Sheet from "@/components/mobile/Sheet";

export type FilterOption = { name: string; value: string; type?: string };
export type SearchFilters = {
  genre?: FilterOption[] | null;
  format?: FilterOption | null;
  season?: FilterOption | null;
  year?: FilterOption | null;
};

/** Les tags sont 190 : les premiers suffisent tant qu'on ne cherche pas. */
const FIRST_TAGS = 24;

/**
 * Les filtres de la recherche, au doigt : un panneau, des pastilles a la place
 * des quatre listes deroulantes du PC (memes valeurs). Un brouillon, applique en
 * sortant : chaque pastille ne relance pas une requete AniList.
 */
export default function TouchFilters({
  open,
  onClose,
  value,
  onApply,
  formats,
  seasons,
  years,
  genres,
  tags,
}: {
  open: boolean;
  onClose: () => void;
  value: SearchFilters;
  onApply: (f: SearchFilters) => void;
  formats: FilterOption[];
  seasons: FilterOption[];
  years: FilterOption[];
  genres: FilterOption[];
  tags: FilterOption[];
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<SearchFilters>(value);
  const [query, setQuery] = useState("");
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setDraft(value);
      setQuery("");
    }
  }
  const leave = () => {
    if (JSON.stringify(draft) !== JSON.stringify(value)) onApply(draft);
    onClose();
  };

  const picked = draft.genre ?? [];
  const has = (o: FilterOption) => picked.some((x) => x?.value === o.value);
  const toggle = (o: FilterOption) =>
    setDraft({ ...draft, genre: has(o) ? picked.filter((x) => x?.value !== o.value) : [...picked, o] });
  const q = query.trim().toLowerCase();
  const match = (o: FilterOption) => !q || o.name.toLowerCase().includes(q) || optionLabel(t, o).toLowerCase().includes(q);
  const shownGenres = genres.filter(match);
  // Un tag choisi reste visible, pour pouvoir l'enlever.
  const shownTags = q ? tags.filter(match) : tags.filter((o, i) => i < FIRST_TAGS || has(o));

  const chip = (o: FilterOption, on: boolean, onClick: () => void) => (
    <button key={o.value} type="button" aria-pressed={on} onClick={onClick} className="as-chip">
      {optionLabel(t, o)}
    </button>
  );
  const single = (key: "format" | "season" | "year", label: string, options: FilterOption[], row = false) => (
    <section>
      <h3 className="as-chip-label">{label}</h3>
      <div className={row ? "as-chips as-chips-row" : "as-chips"}>
        {options.map((o) => {
          const on = draft[key]?.value === o.value;
          return chip(o, on, () => setDraft({ ...draft, [key]: on ? undefined : o }));
        })}
      </div>
    </section>
  );

  return (
    <Sheet
      open={open}
      onClose={leave}
      title={t("search.filters")}
      contentClassName="flex flex-col gap-6 px-5 pb-5"
      footer={
        <div className="flex gap-3">
          <button type="button" className="as-sheet-btn" onClick={() => setDraft({})}>
            {t("listMenu.reset")}
          </button>
          <button type="button" className="as-sheet-btn is-main" onClick={leave}>
            {t("search.showResults")}
          </button>
        </div>
      }
    >
      {single("format", t("search.format"), formats)}
      {single("season", t("search.season"), seasons)}
      {single("year", t("search.year"), years, true)}
      <section>
        <h3 className="as-chip-label">{t("search.genres")}</h3>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("search.searchGenre")}
          aria-label={t("search.searchGenre")}
          className="mb-3 h-11 w-full rounded-xl bg-white/[0.07] px-4 text-white outline-none placeholder:text-white/40"
        />
        <div className="as-chips">{shownGenres.map((o) => chip(o, has(o), () => toggle(o)))}</div>
        {shownTags.length ? <h3 className="as-chip-label mt-5">Tags</h3> : null}
        <div className="as-chips">{shownTags.map((o) => chip(o, has(o), () => toggle(o)))}</div>
        {!shownGenres.length && !shownTags.length ? <p className="py-3 text-sm text-white/50">{t("search.noResults")}</p> : null}
      </section>
    </Sheet>
  );
}
