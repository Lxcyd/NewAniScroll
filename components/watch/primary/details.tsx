import { coverUrl } from "@/lib/images/cover";
import { CSSProperties, ReactNode, useEffect, useRef, useState } from "react";
import Skeleton from "react-loading-skeleton";
import { AniListInfoTypes } from "@/lib/types/info/AnilistInfoTypes";
import Link from "next/link";
import Image from "next/image";
import { useTranslation } from "react-i18next";
import { useTouchUI } from "@/lib/mobile/useTouchUI";
import {
  statusLabel,
  parseDescription,
  listLabel,
  LIST_COLORS,
  STATUS_TO_LIST,
} from "@/components/anime/v2/helpers";
import { genreLabel } from "@/lib/i18n/genreLabel";
import { useTranslatedText } from "@/lib/i18n/useTranslatedText";

/* Chips, copied VALUE FOR VALUE from the info page's hero (Hero.tsx
 * hStyles.genreChip / studioChip).
 *
 * They have to be inline styles, not Tailwind classes: `action` is declared in
 * tailwind.config.js as `var(--brand-primary, …)` — a complete colour, not the
 * channel triplet Tailwind needs to inject an alpha. So `bg-action/[0.12]` and
 * `border-action/[0.35]` compile to NOTHING at all, which is why these chips
 * came out as hard red outlines on no background instead of the soft tinted
 * pills the info page shows. color-mix() does the tinting instead, exactly as
 * the info page does it. */
const GENRE_CHIP: CSSProperties = {
  padding: "5px 11px",
  background: "color-mix(in srgb, var(--brand-primary, #ff3b5c) 12%, transparent)",
  border: "1px solid color-mix(in srgb, var(--brand-primary, #ff3b5c) 35%, transparent)",
  borderRadius: 999,
  color: "color-mix(in srgb, var(--brand-primary, #ff7a91) 75%, #fff)",
  fontSize: 12,
  fontWeight: 600,
};

const STUDIO_CHIP: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 6,
  padding: "5px 11px",
  background: "rgba(74,143,255,0.1)",
  border: "1px solid rgba(74,143,255,0.3)",
  borderRadius: 999,
  color: "#7ec8ff",
  fontSize: 12,
  fontWeight: 600,
};

type DetailsProps = {
  info: AniListInfoTypes;
  epiNumber: number;
  description: string;
  /** Statut de liste AniList ("CURRENT", "PLANNING", …) ou null hors liste. */
  listStatus: string | null;
  /** false tant que le statut n'est pas connu — le bouton affiche « … »
   *  plutot que d'annoncer « Ajouter a la liste » a tort. */
  listResolved: boolean;
  /** Ouvre l'editeur de liste, exactement comme le bouton de la page d'info. */
  onOpenListEditor: () => void;
  /** Title shown at the top of the card — the page owns it because it also
   *  knows the episode being played. */
  title?: ReactNode;
  /** Secondary action buttons (party / share / report) rendered under the
   *  add-to-list CTA. The page keeps their handlers; we only place them. */
  actions?: ReactNode;
  /** La fiche est-elle confinee a la LARGEUR DU LECTEUR plutot qu'etalee sur
   *  toute la page ? Vrai quand le chat occupe la colonne de droite, et vrai
   *  aussi sur un film / une OVA, ou la page n'a qu'une colonne. Ce drapeau
   *  s'appelait `partyOpen` : il ne nommait qu'une des deux causes, et le
   *  second cas est arrive en reglant sa grille sur la mauvaise. Voir le
   *  commentaire du rendu. */
  confined?: boolean;
};

/** La pochette : un lien a la souris, une simple image au doigt. */
function CoverLink({ touch, href, children }: { touch: boolean; href: string; children: ReactNode }) {
  if (touch) return <div className="as-pochette h-full w-full">{children}</div>;
  return (
    <Link href={href} className="block h-full w-full">
      {children}
    </Link>
  );
}

export default function Details({
  info,
  epiNumber,
  description,
  listStatus,
  listResolved,
  onOpenListEditor,
  title,
  actions,
  confined = false,
}: DetailsProps) {
  const { t, i18n } = useTranslation();
  const touch = useTouchUI();

  // Same treatment as the info page's Overview: strip the "(Source: …)" tail
  // out of the body and show it as an attribution line, rather than leaving
  // it mid-paragraph.
  const parsed = parseDescription(description);
  // Auto-translate the synopsis into the active UI language (server-cached).
  const localizedDesc = useTranslatedText(parsed.text);
  /* Au telephone et sur tablette le resume est replie, comme sur la fiche
     (23/12/2026, Luc) ; le PC le montre entier (max-lg partout). */
  const [exp, setExp] = useState(false);
  const [long, setLong] = useState(false);
  const texte = useRef<HTMLParagraphElement>(null);
  useEffect(() => setExp(false), [info?.id]);
  useEffect(() => {
    const el = texte.current;
    if (!el || exp || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setLong(el.scrollHeight > el.clientHeight + 2));
    ro.observe(el);
    return () => ro.disconnect();
  }, [localizedDesc, exp]);

  // (The effect that used to reset the "Read more" fold on episode change is
  // gone with the fold itself — there is no expansion state left to reset.)

  // "#278" — AniList's all-time RATED position. Only shown when AniList
  // actually ranks the entry; a computed rank would be a fabrication.
  const rank = info?.rankings?.find(
    (r: any) => r.type === "RATED" && r.allTime,
  )?.rank;
  const score = info?.averageScore ? (info.averageScore / 10).toFixed(2) : null;
  const studio = info?.studios?.edges?.[0]?.node?.name;

  // Bouton de liste : la MEME lecture que la page d'info (Hero.tsx) — pastille
  // coloree, libelle du statut, chevron — pour que le meme anime ne se presente
  // pas d'une facon ici et d'une autre la-bas.
  const list = (listStatus && STATUS_TO_LIST[listStatus]) || "Add to List";
  const listColor = LIST_COLORS[list] || "#8a8fa3";
  const listDisplay = listResolved ? listLabel(t, list) : "…";

  // Episode count, read exactly as the info page reads it: while a show is
  // AIRING the total alone would overstate what you can actually watch, so it
  // becomes "aired/total". `nextAiringEpisode.episode` is the NEXT one to air.
  const airedSoFar = info?.nextAiringEpisode?.episode
    ? Math.max(0, info.nextAiringEpisode.episode - 1)
    : null;
  const epLabel =
    info?.status === "RELEASING"
      ? airedSoFar != null && info?.episodes
        ? `${airedSoFar}/${info.episodes}`
        : airedSoFar != null
          ? `${airedSoFar}+`
          : info?.episodes
            ? `${info.episodes}`
            : "N/A"
      : info?.episodes
        ? `${info.episodes}`
        : "N/A";
  const durLabel = info?.duration ? `EP · ${info.duration}min` : "EP";

  return (
    // `relative z-10`: the player's ambient glow is a positioned layer that
    // overflows well past the player box. A non-positioned sibling paints
    // UNDER it, which is what veiled the add-to-list button — the glow was
    // literally on top of it. Giving the card its own positioned layer puts
    // the light back where it belongs, behind the controls.
    // `font-karla` : rien ici ne declarait de famille, donc tout ce que j'ai
    // repris de la page d'info (stats, pastilles, synopsis, boutons) tombait
    // sur la sans-serif systeme — visiblement etrangere au reste du site, qui
    // est en Karla. La page d'info a son propre Inter parce qu'elle porte ses
    // tokens ; ici c'est la police du site qui fait foi.
    //
    // A partir de `lg`, la fiche est toujours la meme figure :
    //
    //    [ jaquette | titre/stats/genres | boutons ]
    //    [ jaquette | synopsis ......................]
    //
    // Les boutons en haut a droite, le synopsis dessous sur toute la largeur
    // restante, la jaquette a cheval sur les deux rangees — donc pleine hauteur.
    // Seule la LARGEUR de l'ensemble change avec le chat :
    //
    //  pleine page — la fiche tient toute la page. La 3e colonne est « le
    //    reste » (`1fr`), c'est-a-dire exactement l'aplomb de la liste
    //    d'episodes restee en haut a droite ; les deux premieres se partagent
    //    la colonne du lecteur, d'ou le `calc()` sur la variable que la page
    //    expose. Le compte doit retirer les DEUX gouttieres, sans quoi la
    //    colonne des boutons demarre une gouttiere trop loin.
    //  CONFINEE a la colonne du lecteur — sa 3e colonne devient une largeur de
    //    boutons fixe. Deux situations y menent, et c'est pour ca que ce drapeau
    //    ne parle plus du chat : le chat ouvert (la liste d'episodes descend a
    //    droite de la fiche), et un film / une OVA (il n'y a pas de liste du
    //    tout, la grille de la page n'a qu'une colonne).
    //
    //    La variante pleine page est ARITHMETIQUEMENT fausse dans ce cas :
    //    190px + (player-col - 190px - 3.5rem) + 3.5rem de gouttieres font
    //    exactement player-col, donc la 3e colonne recoit ZERO et les boutons
    //    s'empilent en un ruban illisible au bord droit. C'est ce qu'on voyait
    //    sur un film le 30/08/2026.
    <div
      className={`as-watch-details relative z-10 flex flex-wrap gap-5 max-sm:gap-x-4 max-sm:gap-y-3 font-karla lg:grid lg:items-stretch lg:gap-x-7 lg:gap-y-4 ${
        confined
          ? "lg:grid-cols-[190px_minmax(0,1fr)_19rem]"
          : "lg:grid-cols-[190px_minmax(0,calc(var(--player-col)_-_190px_-_3.5rem))_minmax(0,1fr)]"
      }`}
    >
      {/* The box carries the size, not the <Image>. next/image renders an
          <img> with width=1000, so without a sized parent it stretches to
          the row's full width — object-cover then shows a wide band of the
          portrait cover (it reads as a banner) and the blown-up flex item
          pushes the rest of the card over the episode column. */}
      <div
        className="h-[190px] w-[132px] max-sm:h-[138px] max-sm:w-[96px] shrink-0 overflow-hidden rounded-poster shadow-poster lg:col-start-1 lg:row-start-1 lg:row-span-2 lg:h-full lg:w-full"
      >
        {info ? (
/* Au doigt, un appui long agrandit l'image ; seul le titre mene a la fiche. */
          <CoverLink touch={touch} href={`/en/anime/${info.id}`}>
            <Image
              /* La MEME image que la fiche (extraLarge, 10/12/2026) : servie
                 par le cache du navigateur en arrivant de la fiche, et nette
                 sur la colonne `lg:h-full` qu'une `medium` etirait. */
              src={info.coverImage?.extraLarge || coverUrl(info.coverImage, "card") || ""}
              alt="Anime Cover"
              width={1000}
              height={1000}
              className="h-full w-full object-cover duration-300 ease-out hover:scale-[1.03]"
            />
          </CoverLink>
        ) : (
          <Skeleton height={190} width={132} />
        )}
      </div>


      {/* Telephone (< 640 px) : `contents` — le titre se range a cote de la
          pochette, stats et genres passent dessous en pleine largeur
          (styles/mobile.css, .as-watch-info). Avant, ce bloc exigeait 300 px et
          tombait sous une pochette restee seule sur sa ligne. */}
      <div className="as-watch-info flex min-w-0 grow basis-[300px] flex-col gap-3 max-sm:contents lg:col-start-2 lg:row-start-1 lg:basis-auto">
        {title}

        {/* Stat blocks, identical to the info page's hero (Hero.tsx): same
            icons, same metric, same caption underneath. The previous version
            invented its own row — a chevron for POPULARITY where the info
            page shows a heart for FAVOURITES — so the same anime reported two
            different numbers depending on the page you were on. */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          {score && (
            <>
              <div className="flex flex-col items-center text-center">
                <div className="flex items-center gap-2">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="#f6c544">
                    <polygon points="12 2 15 9 22 9 17 14 19 21 12 17 5 21 7 14 2 9 9 9" />
                  </svg>
                  <span className="text-[22px] font-bold leading-none text-[#f6c544]">
                    {score}
                  </span>
                  <span className="text-[11.5px] font-medium text-[#8a8fa3]">/10</span>
                </div>
                <div className="mt-1.5 text-[10px] font-semibold tracking-[0.1em] text-[#5e6478]">
                  {rank ? t("anime.rated", { rank }) : t("anime.average")}
                </div>
              </div>
              <div className="h-10 w-px bg-[#252938]" />
            </>
          )}

          {info?.favourites != null && (
            <>
              <div className="flex flex-col items-center text-center">
                <div className="flex items-center gap-2">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="#ff3b5c">
                    <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                  </svg>
                  {/* Formatted against the ACTIVE UI language, never the
                      ambient one — see the long note in Hero.tsx: a bare
                      toLocaleString() makes Node and a French browser
                      disagree and costs a full hydration re-render. */}
                  <span className="text-[22px] font-bold leading-none text-[#f4f5f8]">
                    {info.favourites.toLocaleString(i18n.language)}
                  </span>
                </div>
                <div className="mt-1.5 text-[10px] font-semibold tracking-[0.1em] text-[#5e6478]">
                  {t("anime.statFavorites").toUpperCase()}
                </div>
              </div>
              <div className="h-10 w-px bg-[#252938]" />
            </>
          )}

          <div className="flex flex-col items-center text-center">
            <div className="flex items-center gap-2 text-[#c4c8d4]">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <rect x="3" y="5" width="18" height="14" rx="2" />
                <path d="m10 9 5 3-5 3z" fill="currentColor" />
              </svg>
              <span className="text-[22px] font-bold leading-none text-[#f4f5f8]">
                {epLabel}
              </span>
              <span className="text-[11.5px] font-medium text-[#8a8fa3]">{durLabel}</span>
            </div>
            {info?.status && (
              <div className="mt-1.5 text-[10px] font-semibold tracking-[0.1em] text-[#5e6478]">
                {statusLabel(t, info.status).toUpperCase()}
              </div>
            )}
          </div>
        </div>

        {/* Same chip vocabulary as the info page's hero: brand-tinted pills
            for genres, then a hairline, then the studio in blue. The order
            matters — the studio is the aside, not the headline. */}
        <div className="flex flex-wrap items-center gap-2">
          {info?.genres?.slice(0, 4).map((item, index) => (
            <span key={index} style={GENRE_CHIP}>
              {genreLabel(t, item)}
            </span>
          ))}
          {studio && (
            <>
              <span className="h-4 w-px bg-[#2f3447]" />
              <span style={STUDIO_CHIP}>{studio}</span>
            </>
          )}
        </div>

      </div>

      {/* Hauteur propre (`self-start`) : etires sur toute la fiche, les boutons
          devenaient trois paves demesures.
          Chat ferme, ils occupent la 3e colonne a l'aplomb de la liste
          d'episodes — d'ou le `lg:pl-4`, qui reprend la gouttiere que la liste
          se cree elle-meme avec son `left-4` (la grille de la page n'en a pas),
          sans quoi les boutons seraient plus larges qu'elle. Chat ouvert, ils
          sont plaques au bord droit de la fiche, la liste ayant repris cette
          gouttiere pour elle : plus rien a compenser. */}
      <aside
        className={`flex w-full flex-col gap-2.5 lg:col-start-3 lg:row-start-1 lg:self-start ${
          confined ? "" : "lg:pl-4"
        }`}
      >
        <button
          type="button"
          onClick={onOpenListEditor}
          style={{
            background: `${listColor}1a`,
            border: `1px solid ${listColor}66`,
            color: listColor,
          }}
          className="flex w-full items-center gap-3 rounded-[13px] px-5 py-[17px] text-base font-semibold transition-[filter] hover:brightness-125"
        >
          <span
            className="h-[9px] w-[9px] shrink-0 rounded-full"
            style={{
              background: listColor,
              boxShadow: `0 0 6px ${listColor}b3, 0 0 2px ${listColor}`,
            }}
          />
          <span className="flex-1 text-left">{listDisplay}</span>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>
        {actions}
      </aside>

      {/* Synopsis — info-page typography (14px / 1.65, --txt-1) on the same
          panel treatment as the rest of the card. Shown WHOLE: there is no
          "read more" fold. The page is already scrolled past the player by
          anyone reading this far, and a fold on a paragraph of four lines
          bought nothing but a click. */}
      <div
        className="w-full rounded-xl bg-as-card/60 ring-1 ring-white/[0.06] lg:col-start-2 lg:col-span-2 lg:row-start-2"
      >
        {info && (
          <div className="p-5">
            <p
              ref={texte}
              className={`m-0 text-sm leading-[1.65] text-[#c4c8d4] ${exp ? "" : "max-lg:line-clamp-4"}`}
              style={{ textWrap: "pretty" } as any}
            >
              {/* Du TEXTE, jamais du HTML : `stripHtml` decode `&lt;` apres avoir retire les
                  balises, un synopsis piege redevenait une vraie balise (31/12/2026). */}
              {localizedDesc}
            </p>
            {(long || exp) && (
              <button
                type="button"
                onClick={() => setExp((v) => !v)}
                aria-expanded={exp}
                className="-mb-3 flex min-h-[44px] items-center gap-1.5 text-[13px] font-semibold text-[#E94560] lg:hidden"
              >
                {exp ? t("anime.readLess") : t("anime.readMore")}
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} className={exp ? "rotate-180" : ""}>
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>
            )}
            {parsed.source && (
              <div className={`${long && !exp ? "max-lg:hidden " : ""}mt-2.5 text-[11px] text-[#5e6478]`}>
                <em>
                  {t("anime.source")} · {parsed.source}
                </em>
              </div>
            )}
          </div>
        )}
      </div>

    </div>
  );
}
