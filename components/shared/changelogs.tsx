import { getLang } from "@/lib/i18n/languagePref";
import { useTouchUI } from "@/lib/mobile/useTouchUI";
import Sheet from "@/components/mobile/Sheet";
import { Dialog, Transition } from "@headlessui/react";
import Link from "next/link";
import { Fragment, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

// localStorage key holding the set of changelog SIGNATURES the user has already
// dismissed. The popup's content lives in its own per-language markdown files
// (changelog/popup.fr.md / popup.en.md), served by /api/v2/changelog-popup.
//
// The auto-display trigger is a content hash of the whole file, NOT just the
// version line. So ANY edit to a popup file — fixing a typo, adding a line,
// bumping the version — re-shows the popup to returning visitors. You no longer
// have to bump the version to make a change visible. (Previously this keyed off
// the version string alone, so editing the body without bumping the version
// left returning users seeing nothing.)
//
// We store a *set* of dismissed signatures (one per content the user closed),
// so switching UI language shows that language's text once, then both stay
// dismissed. (The full CHANGELOG.md + its navbar button are separate.)
const SEEN_KEY = "changelog-seen-signatures";

/** Tiny stable string hash (djb2 → unsigned base36). Detects "file changed". */
function hashStr(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/** Parse a popup.*.md: first line = version, then optional `---`, then the body
 *  (paragraphs separated by blank lines). `sig` is a content hash of the whole
 *  normalised file — the auto-display trigger. */
function parsePopup(
  md: string,
): { version: string; body: string; sig: string; images: PopupImage[] } | null {
  const text = md.replace(/\r\n/g, "\n").trim();
  if (!text) return null;
  // Hash the whole normalised file so any change (not only the version line)
  // re-triggers the popup.
  const sig = hashStr(text);
  const lines = text.split("\n");
  // First line is the version. Tolerate a leading markdown heading marker
  // (`#`, `##`, …) so the file reads nicely on its own and an edit like
  // "## v0.0.2" doesn't leak the hashes into the version / title.
  const version = (lines.shift() || "").replace(/^#+\s*/, "").trim();
  if (!version) return null;
  // Drop a leading `---` separator if present (optional).
  if ((lines[0] || "").trim() === "---") lines.shift();
  /* LES IMAGES (16/11, Luc) : toute ligne `![légende](url)` sort du texte et
     rejoint le carrousel affiché à la fin, dans l'ordre du fichier. */
  const images: PopupImage[] = [];
  const kept = lines.filter((l) => {
    const m = /^\s*!\[([^\]]*)\]\(([^)\s]+)\)\s*$/.exec(l);
    if (m) images.push({ alt: m[1], src: m[2] });
    return !m;
  });
  const body = kept.join("\n").trim();
  return { version, body, sig, images };
}

type PopupImage = { alt: string; src: string };

/** Une vidéo du carrousel : repart du début quand on arrive dessus, en pause
 *  quand on la quitte. Rien n'est téléchargé avant qu'elle soit affichée. */
/* La page d'abord (25/11/2026, passe vitesse) : la popup s'ouvre a la premiere
   visite, pendant que la page se charge, et sa premiere video (2,7 Mo) passait
   avant l'image principale — mesure sur mobile en 4G lente, la moitie des
   octets de la page. Rien n'est demande avant `load` puis un moment de repos.
   Et sur la page de LECTURE, pas avant la premiere image du lecteur (27/11/2026) :
   `load` y tombe pendant que le premier segment arrive, et les 2,7 Mo de la
   video lui prenaient sa bande passante (banc player-timeline, profil neuf :
   apercu.mp4 en meme temps que seg-1, sur les quatre serveurs). Plafond 10 s :
   un lecteur en panne ne garde pas la popup vide indefiniment. */
function usePageChargee(): boolean {
  const [pret, setPret] = useState(false);
  useEffect(() => {
    let fini = false;
    let idle: number | undefined;
    let guet: number | undefined;
    const w = window as any;
    const repos = () => {
      if (fini) return;
      if (typeof w.requestIdleCallback === "function") idle = w.requestIdleCallback(() => !fini && setPret(true), { timeout: 2000 });
      else idle = window.setTimeout(() => !fini && setPret(true), 300);
    };
    const ok = () => {
      if (fini) return;
      if (!/\/anime\/watch\//.test(location.pathname)) return repos();
      const debut = Date.now();
      const attendre = () => {
        if (fini) return;
        const v = document.querySelector("[data-media-player] video") as HTMLVideoElement | null;
        if ((v && v.readyState >= 2) || Date.now() - debut > 10_000) return repos();
        guet = window.setTimeout(attendre, 400);
      };
      attendre();
    };
    if (document.readyState === "complete") ok();
    else window.addEventListener("load", ok, { once: true });
    return () => {
      fini = true;
      window.removeEventListener("load", ok);
      if (guet != null) window.clearTimeout(guet);
      if (idle != null) {
        if (typeof w.cancelIdleCallback === "function") w.cancelIdleCallback(idle);
        window.clearTimeout(idle);
      }
    };
  }, []);
  return pret;
}

function CarouselVideo({ src, label, active }: { src: string; label: string; active: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const pageChargee = usePageChargee();
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (active && pageChargee) setSeen(true);
    const v = ref.current;
    if (!v) return;
    if (active && seen) {
      v.currentTime = 0;
      v.play().catch(() => {});
    } else v.pause();
  }, [active, seen, pageChargee]);
  return (
    <video
      ref={ref}
      src={seen ? src : undefined}
      aria-label={label}
      muted
      loop
      playsInline
      preload={seen ? "auto" : "none"}
      className="pointer-events-none block aspect-video h-full w-full object-contain"
    />
  );
}

/**
 * Le carrousel des images de la popup : une image à la fois, flèches gauche et
 * droite, points dessous (celui de l'image affichée allongé), glisser du doigt
 * ou de la souris, flèches du clavier. Les images sont sur une même rangée
 * (étirée à la plus haute), donc la popup ne change pas de taille en passant.
 */
function PopupCarousel({ images }: { images: PopupImage[] }) {
  const [i, setI] = useState(0);
  const [drag, setDrag] = useState(0);
  const start = useRef<{ x: number; w: number } | null>(null);
  const n = images.length;
  const go = (k: number) => setI(Math.max(0, Math.min(n - 1, k)));

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    start.current = { x: e.clientX, w: e.currentTarget.clientWidth };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!start.current) return;
    const d = e.clientX - start.current.x;
    /* Pas de glisser au-delà des bords : rien avant la première, rien après
       la dernière (16/11, Luc). */
    setDrag((i === 0 && d > 0) || (i === n - 1 && d < 0) ? 0 : d);
  };
  const onUp = () => {
    const s = start.current;
    start.current = null;
    if (s && Math.abs(drag) > Math.min(60, s.w / 5)) go(i + (drag < 0 ? 1 : -1));
    setDrag(0);
  };

  const arrow = (dir: -1 | 1) => {
    const off = dir < 0 ? i === 0 : i === n - 1;
    return (
      <button
        type="button"
        aria-label={dir < 0 ? "Previous" : "Next"}
        disabled={off}
        onClick={() => go(i + dir)}
        /* Pas de contour de focus bleu du navigateur (16/11, Luc) : l'accent du
           site au survol et au clavier. */
        className={`absolute top-1/2 ${dir < 0 ? "left-2" : "right-2"} z-10 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white outline-none backdrop-blur transition hover:bg-action focus-visible:bg-action disabled:pointer-events-none disabled:opacity-0`}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d={dir < 0 ? "m15 18-6-6 6-6" : "m9 18 6-6-6-6"} />
        </svg>
      </button>
    );
  };

  return (
    <div
      className="mt-3 outline-none"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") { e.preventDefault(); go(i - 1); }
        if (e.key === "ArrowRight") { e.preventDefault(); go(i + 1); }
      }}
    >
      <div className="relative overflow-hidden rounded-lg bg-black/30 ring-1 ring-white/10">
        <div
          className="flex touch-pan-y select-none"
          style={{
            transform: `translateX(calc(${-i * 100}% + ${drag}px))`,
            transition: drag ? "none" : "transform 300ms ease-out",
          }}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
        >
          {images.map((im, k) => (
            <div key={k} className="relative w-full shrink-0">
              {/* Une VIDÉO (.mp4/.webm) se lit muette en boucle, et seulement
                  quand elle est affichée (17/11, Luc : « des mini vidéos »). */}
              {/\.(mp4|webm)(\?|$)/i.test(im.src) ? (
                <CarouselVideo src={im.src} label={im.alt} active={k === i} />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={im.src}
                  alt={im.alt}
                  draggable={false}
                  loading={k === 0 ? "eager" : "lazy"}
                  className="block h-full w-full object-contain"
                />
              )}
            </div>
          ))}
        </div>
        {n > 1 ? arrow(-1) : null}
        {n > 1 ? arrow(1) : null}
      </div>
      {images[i]?.alt ? <p className="mt-2 text-center text-xs text-gray-400">{images[i].alt}</p> : null}
      {n > 1 ? (
        <div className="mt-2 flex justify-center gap-1.5">
          {images.map((_, k) => (
            <button
              key={k}
              type="button"
              aria-label={`${k + 1} / ${n}`}
              aria-current={k === i}
              onClick={() => go(k)}
              className={`h-2 rounded-full outline-none transition-[background-color,box-shadow] focus-visible:ring-2 focus-visible:ring-action/60 ${k === i ? "w-5 bg-action" : "w-2 bg-white/25 hover:bg-white/45"}`}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** Read the dismissed-signature set from localStorage (comma-separated). */
function readSeenSet(): Set<string> {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    return new Set(raw ? raw.split(",").filter(Boolean) : []);
  } catch {
    return new Set();
  }
}

/** Render a paragraph with **bold** spans turned into <strong>. */
function renderBold(text: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const re = /\*\*([^*]+)\*\*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let key = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(
      <strong key={key++} className="font-semibold text-gray-100">
        {m[1]}
      </strong>,
    );
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/* Les deux popups de la release, demandes UNE fois par onglet.
 *
 * Ce composant se remonte a chaque navigation et son effet se rejoue a chaque
 * changement de langue ; sans cette memoire, chaque page de lecture partait en
 * quatre requetes pour deux fichiers markdown identiques (mesure : 4x
 * `/api/v2/changelog-popup` sur un seul chargement). Elles arrivaient toutes en
 * HIT au CDN, donc invisibles — mais quatre allers-retours pour un contenu qui
 * ne change qu'a la release, c'est quatre de trop.
 *
 * La promesse est mise en cache, pas seulement le resultat : deux montages
 * simultanes partagent le meme vol au lieu d'en lancer deux.
 *
 * Ce que ca coute : une release publiee pendant qu'un onglet est ouvert n'y
 * apparait qu'au rechargement. C'etait deja vrai a la minute pres (la route a
 * son propre `s-maxage`), et le popup se congedie par signature, donc une
 * arrivee tardive ne fait rien perdre. */
let popupsEnVol: Promise<{ l: string; parsed: PopupParse }[]> | null = null;

type PopupParse = ReturnType<typeof parsePopup>;

/* `?changelog` dans l'adresse ROUVRE la popup, même déjà vue, et relit les
   fichiers sans le cache du navigateur (une heure) : pour la relire après
   l'avoir modifiée (16/11, Luc). */
const forcee = () => {
  try {
    return new URLSearchParams(window.location.search).has("changelog");
  } catch {
    return false;
  }
};

function chargePopups(): Promise<{ l: string; parsed: PopupParse }[]> {
  if (popupsEnVol) return popupsEnVol;
  const force = forcee();
  const LANGS = ["en", "fr"] as const;
  popupsEnVol = Promise.all(
    LANGS.map((l) =>
      /* No cache-buster, no no-store: a unique `t=` made every one of these a
         fresh function invocation for a static markdown file — the CDN could
         never serve it. The route's own s-maxage handles freshness. */
      fetch(`/api/v2/changelog-popup?lang=${l}`, force ? { cache: "no-store" } : undefined)
        .then((r) => (r.ok ? r.text() : Promise.reject(r.status)))
        .then((md) => ({ l: l as string, parsed: parsePopup(md) }))
        .catch(() => ({ l: l as string, parsed: null })),
    ),
  ).catch((e) => {
    // Un echec ne doit pas figer le cache sur une promesse rejetee : le prochain
    // montage a le droit de reessayer.
    popupsEnVol = null;
    throw e;
  });
  return popupsEnVol;
}

export default function ChangeLogs() {
  const { t, i18n } = useTranslation();
  const touch = useTouchUI();
  let [isOpen, setIsOpen] = useState(false);
  let [version, setVersion] = useState<string | null>(null);
  let [body, setBody] = useState<string>("");
  const [images, setImages] = useState<PopupImage[]>([]);
  // Content signature of the currently-shown popup, used to record dismissal.
  let [sig, setSig] = useState<string | null>(null);
  let completeButtonRef = useRef(null);
  // Signatures of THIS release across every language (en + fr). Dismissing in
  // one language records all of them, so switching UI language afterwards does
  // NOT re-show the same release's popup in the other language. We still key off
  // a content hash per language (so editing a popup file re-triggers it), but a
  // single dismiss covers the whole release. See SEEN_KEY notes above.
  const allSigsRef = useRef<Set<string>>(new Set());

  const lang = i18n.language?.startsWith("fr") ? "fr" : "en";

  function markSeen(sigs: string[]) {
    try {
      const seen = readSeenSet();
      for (const s of sigs) if (s) seen.add(s);
      localStorage.setItem(SEEN_KEY, Array.from(seen).join(","));
    } catch {
      /* storage unavailable — popup will just show again next load */
    }
  }

  function closeModal() {
    // Record every language's signature for this release, not just the one
    // currently shown, so a language switch doesn't re-open it.
    const sigs = Array.from(allSigsRef.current);
    if (sig) sigs.push(sig);
    markSeen(sigs);
    setIsOpen(false);
  }

  // Load EVERY language's popup once on mount to collect all signatures for the
  // current release. This lets a single dismiss cover all languages, and lets
  // us decide visibility against the active language's content.
  useEffect(() => {
    let cancelled = false;
    chargePopups().then((results) => {
      if (cancelled) return;
      const sigs = new Set<string>();
      let active: ReturnType<typeof parsePopup> = null;
      for (const { l, parsed } of results) {
        if (parsed) {
          sigs.add(parsed.sig);
          if (l === lang) active = parsed;
        }
      }
      allSigsRef.current = sigs;
      /* PAS D'OUVERTURE AVANT LA BASCULE DE LANGUE (20/11/2026). Le premier
         rendu est toujours anglais (I18nProvider bascule deux images plus
         tard) : la popup s'ouvrait en anglais puis remplacait son texte par le
         francais, plus long — le panneau grandissait sous les yeux, 0,29 de
         CLS mesure sur mobile a chaque premiere visite. On attend que la
         langue active soit la langue visee ; l'effet se rejoue a la bascule
         ([lang]) et ouvre alors, directement dans la bonne langue. */
      if (lang !== getLang()) return;
      if (active) {
        setVersion(active.version);
        setBody(active.body);
        setImages(active.images);
        setSig(active.sig);
      }
      // Show only if NONE of this release's signatures have been dismissed yet.
      const seen = readSeenSet();
      const alreadySeen = Array.from(sigs).some((s) => seen.has(s));
      if (active && (!alreadySeen || forcee())) setIsOpen(true);
    }).catch(() => {
      /* `chargePopups` remet son cache a null puis relance en cas d'echec, pour
         qu'un montage ulterieur puisse reessayer. Sans ce catch, ce rejet
         n'aurait aucun gestionnaire : rejet non gere en console, sur un
         composant monte partout. Le popup est un confort, il s'abstient. */
    });
    return () => {
      cancelled = true;
    };
  }, [lang]);

  // Titre et corps ecrits une fois, pour la fenetre du PC et le panneau du bas.
  const titre = (
    <div className="flex justify-between items-center gap-2">
      <p className="text-xl">{t("changelog.title")}</p>
      <div className="flex gap-2 items-center">
        {/* Discord Icon */}
        <Link
          href="https://discord.gg/CbrFwstYfC"
          target="_blank"
          rel="noreferrer"
          className="w-6 h-6 hover:opacity-75"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            preserveAspectRatio="xMidYMid"
            viewBox="0 -28.5 256 256"
          >
            <path
              fill="#fff"
              d="M216.856 16.597A208.502 208.502 0 00164.042 0c-2.275 4.113-4.933 9.645-6.766 14.046-19.692-2.961-39.203-2.961-58.533 0-1.832-4.4-4.55-9.933-6.846-14.046a207.809 207.809 0 00-52.855 16.638C5.618 67.147-3.443 116.4 1.087 164.956c22.169 16.555 43.653 26.612 64.775 33.193A161.094 161.094 0 0079.735 175.3a136.413 136.413 0 01-21.846-10.632 108.636 108.636 0 005.356-4.237c42.122 19.702 87.89 19.702 129.51 0a131.66 131.66 0 005.355 4.237 136.07 136.07 0 01-21.886 10.653c4.006 8.02 8.638 15.67 13.873 22.848 21.142-6.58 42.646-16.637 64.815-33.213 5.316-56.288-9.08-105.09-38.056-148.36zM85.474 135.095c-12.645 0-23.015-11.805-23.015-26.18s10.149-26.2 23.015-26.2c12.867 0 23.236 11.804 23.015 26.2.02 14.375-10.148 26.18-23.015 26.18zm85.051 0c-12.645 0-23.014-11.805-23.014-26.18s10.148-26.2 23.014-26.2c12.867 0 23.236 11.804 23.015 26.2 0 14.375-10.148 26.18-23.015 26.18z"
            ></path>
          </svg>
        </Link>
      </div>
    </div>
  );
  const corps = (
    <>
      <div className="mt-4">
        <p className="text-sm text-gray-400">{t("changelog.intro")}</p>
      </div>

      {/* Title + body come from the per-language popup markdown
          (CHANGELOG_POPUP.<lang>.md): first line = version (the
          title), the rest = paragraphs separated by blank lines. */}
      <ChangelogsVersions
        notes={null}
        version={version || ""}
        pre={true}
      >
        {body.split(/\n\s*\n/).map((para, index) => (
          <p key={index} className="mb-2 last:mb-0">
            {renderBold(para.replace(/\n/g, " ").trim())}
          </p>
        ))}
      </ChangelogsVersions>

      {images.length ? <PopupCarousel images={images} /> : null}
    </>
  );

  if (touch)
    return (
      <Sheet
        open={isOpen}
        onClose={closeModal}
        title={titre}
        contentClassName="px-5 pb-3"
        footer={
          <button type="button" onClick={closeModal} className="min-h-[46px] w-full rounded-xl bg-action text-[15px] font-semibold text-white active:brightness-90">
            {t("changelog.gotIt")}
          </button>
        }
      >
        {corps}
      </Sheet>
    );

  return (
    <>
      <Transition appear show={isOpen} as={Fragment}>
        <Dialog
          as="div"
          // Must sit above the navbar (z-[9999]) and the mobile nav FAB
          // (z-[1000]) — at z-50 those were peeking through the overlay.
          className="relative z-[10000]"
          onClose={closeModal}
          initialFocus={completeButtonRef}
        >
          <Transition.Child
            as={Fragment}
            enter="ease-out duration-300"
            enterFrom="opacity-0"
            enterTo="opacity-100"
            leave="ease-in duration-200"
            leaveFrom="opacity-100"
            leaveTo="opacity-0"
          >
            <div className="fixed inset-0 bg-black/25" />
          </Transition.Child>

          <div className="fixed inset-0 overflow-y-auto">
            <div className="flex min-h-full items-center justify-center p-4 text-center">
              <Transition.Child
                as={Fragment}
                enter="ease-out duration-300"
                enterFrom="opacity-0 scale-95"
                enterTo="opacity-100 scale-100"
                leave="ease-in duration-200"
                leaveFrom="opacity-100 scale-100"
                leaveTo="opacity-0 scale-95"
              >
                <Dialog.Panel className={`w-full ${images.length ? "max-w-2xl" : "max-w-lg"} transform overflow-hidden rounded bg-secondary p-6 text-left align-middle shadow-xl transition-all`}>
                  <Dialog.Title
                    as="h3"
                    className="text-lg font-medium leading-6 text-gray-100"
                  >
                    {titre}
                  </Dialog.Title>
                  {corps}

                  <div className="flex items-center gap-2 mt-4">
                    <div className="flex-1" />
                    <button
                      type="button"
                      className="inline-flex justify-center rounded-md border border-transparent bg-action/10 px-4 py-2 text-sm font-medium text-action/90 hover:bg-action/20 focus:outline-none"
                      onClick={closeModal}
                      ref={completeButtonRef}
                    >
                      {t("changelog.gotIt")}
                    </button>
                  </div>
                </Dialog.Panel>
              </Transition.Child>
            </div>
          </div>
        </Dialog>
      </Transition>
    </>
  );
}

type ChangelogsVersionsProps = {
  version?: string;
  pre: boolean;
  notes?: string | null;
  highlights?: boolean;
  children: React.ReactNode;
};

export function ChangelogsVersions({
  version,
  pre,
  notes,
  highlights,
  children
}: ChangelogsVersionsProps) {
  return (
    <>
      <div className="my-2 flex items-center gap-2">
        <div className="flex-1 h-[1px] bg-gradient-to-r from-white/5 to-white/40" />
        <p className="relative flex shrink-0 items-center font-bold font-inter text-sm text-center">
          <span>{version}</span>
          {pre && (
            <span className="flex text-xs font-light font-roboto ml-1 italic">
              pre
            </span>
          )}
        </p>
        <div className="flex-1 h-[1px] bg-gradient-to-l from-white/5 to-white/40" />
      </div>

      <div className="flex flex-col gap-2 text-sm py-2 text-gray-200">
        <div>
          {notes && (
            <p className="inline-block italic mb-2 text-gray-400">*{notes}</p>
          )}
          {children}
        </div>
      </div>
    </>
  );
}
