import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import AdaptiveDialog, { DIALOG_OVERLAY_FICHE } from "@/components/mobile/AdaptiveDialog";
import { CLOSE_BTN, X_ICON } from "@/components/fiche/closeButton";
import { animesDuPersonnage, personnagesDuComedien, type Apparition, type Langue } from "@/lib/anilist/distribution";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";

export type Choisi = {
  vue: "personnages" | "voix";
  anime: number;
  perso: { id: number; nom: string; image?: string | null; role: string; principal: boolean };
  voix: { id?: number; nom: string; image?: string | null; langue: Langue } | null;
};

const initiales = (nom: string) =>
  nom.split(" ").map((w) => w[0]).join("").slice(0, 2);

function Photo({ src, nom, tot }: { src?: string | null; nom: string; tot?: boolean }) {
  return (
    <span className="as-fp-photo">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading={tot ? undefined : "lazy"} decoding="async" />
      ) : (
        initiales(nom)
      )}
    </span>
  );
}

/** Une carte par personnage double, meme s'il revient a chaque saison ; une par anime sinon. */
const cle = (a: Apparition) => (a.perso ? `p${a.perso.id}` : `a${a.id}`);

function Liste({ c, onClose }: { c: Choisi; onClose: () => void }) {
  const { t } = useTranslation();
  const pref = useTitlePref();
  const [lignes, setLignes] = useState<Apparition[]>([]);
  const [page, setPage] = useState(0); // la derniere recue
  const [suite, setSuite] = useState(true);
  const [etat, setEtat] = useState<"lit" | "pret" | "panne">("pret");
  const bas = useRef<HTMLDivElement>(null);
  const vivant = useRef(true);
  useEffect(() => {
    vivant.current = true;
    return () => {
      vivant.current = false;
    };
  }, []);

  const lis = useCallback(() => {
    setEtat("lit");
    const n = page + 1;
    const p =
      c.vue === "voix" && c.voix
        ? personnagesDuComedien({ perso: c.perso.id, anime: c.anime, langue: c.voix.langue, nom: c.voix.nom, id: c.voix.id }, n)
        : animesDuPersonnage(c.perso.id, n);
    p.then(
      (r) => {
        if (!vivant.current) return;
        setLignes((avant) => {
          const vus = new Set(avant.map(cle));
          return [...avant, ...r.lignes.filter((a) => !vus.has(cle(a)) && vus.add(cle(a)))];
        });
        setPage(n);
        setSuite(r.suite);
        setEtat("pret");
      },
      () => vivant.current && setEtat("panne"),
    );
  }, [c, page]);

  /* La suite arrive un peu avant le bas. Relance apres chaque page : une page qui n'apporte que des personnages
     deja la laisse le repere a l'ecran, sans nouvel evenement. */
  useEffect(() => {
    const el = bas.current;
    if (!el || !suite || etat !== "pret") return;
    let boite: HTMLElement | null = el.parentElement;
    while (boite && !/auto|scroll/.test(getComputedStyle(boite).overflowY)) boite = boite.parentElement;
    const o = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && lis(), { root: boite, rootMargin: "500px 0px" });
    o.observe(el);
    return () => o.disconnect();
  }, [suite, etat, lis]);

  const format = (f: string) => t(`anime.fmt.${f}`, { defaultValue: f.replace(/_/g, " ") });
  return (
    <>
      <h2 className="as-fp-titre">{t(c.vue === "voix" ? "anime.castAlso" : "anime.castIn")}</h2>
      <div className="as-fp-grille">
        {lignes.map((a) => {
          const titre = pickTitle(a.title as any, pref);
          return (
            <Link key={cle(a)} href={`/en/anime/${a.id}`} onClick={onClose} className="as-fp-carte">
              <Photo src={a.image} nom={a.perso?.nom ?? titre} />
              <b>{a.perso?.nom ?? titre}</b>
              <small>{a.perso ? titre : [a.format && format(a.format), a.annee].filter(Boolean).join(" · ")}</small>
            </Link>
          );
        })}
        {suite && etat !== "panne" && Array.from({ length: page ? 6 : 12 }, (_, i) => <span key={i} className="as-fp-attente" aria-hidden />)}
      </div>
      <div ref={bas} />
      {etat === "panne" && (
        <div className="as-fp-mot" role="alert">
          <p>{t("anime.castError")}</p>
          <button type="button" onClick={lis}>{t("common.retry")}</button>
        </div>
      )}
      {!suite && !lignes.length && <p className="as-fp-mot">{t("anime.castNone")}</p>}
    </>
  );
}

/**
 * LA FENETRE D'UN PERSONNAGE OU D'UNE VOIX (docs/COMPOSANTS.md ; Luc, 30/12/2026). En haut, toujours la meme
 * banniere, le personnage et qui le double ; a gauche, celui de la section d'ou l'on vient. Dessous, les animes du personnage, ou les autres
 * personnages du comedien.
 */
export default function FenetrePerso({ choisi: c, open, onClose }: { choisi: Choisi; open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const perso = { nom: c.perso.nom, image: c.perso.image, mot: c.perso.role, principal: c.perso.principal };
  const voix = c.voix && {
    nom: c.voix.nom,
    image: c.voix.image,
    mot: t(c.voix.langue === "FRENCH" ? "anime.castVoiceFr" : "anime.castVoiceJa"),
    principal: false,
  };
  const cotes = !voix ? [perso] : c.vue === "voix" ? [voix, perso] : [perso, voix];
  /* Hors de la fiche : son en-tete et ses onglets passeraient par-dessus. */
  return createPortal(
    <AdaptiveDialog
      open={open}
      onClose={onClose}
      escape
      label={cotes[0].nom}
      overlayClassName={`${DIALOG_OVERLAY_FICHE} as-voile-flou`}
      panelClassName="as-dialog as-fp-panneau"
      sheetClassName="pb-5"
      sheetHandle={false}
    >
      <div className="as-fp-tete" data-sheet-grip>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {c.perso.image && <img className="as-fp-fond" src={c.perso.image} alt="" />}
        {/* La section d'ou l'on vient est a gauche. */}
        {cotes.map((x, i) => (
          <Fragment key={x.nom + i}>
            {i === 0 && <Photo src={x.image} nom={x.nom} tot />}
            <div>
              <small data-principal={x.principal || undefined}>{x.mot}</small>
              <b>{x.nom}</b>
            </div>
            {i === 1 && <Photo src={x.image} nom={x.nom} tot />}
          </Fragment>
        ))}
      </div>
      <button type="button" onClick={onClose} aria-label={t("anime.close")} className={`${CLOSE_BTN} as-fp-croix`}>
        {X_ICON}
      </button>
      <div className="as-fp-corps">
        <Liste key={`${c.vue}-${c.perso.id}-${c.voix?.langue}-${c.anime}`} c={c} onClose={onClose} />
      </div>
    </AdaptiveDialog>,
    document.body,
  );
}
