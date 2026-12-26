import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { CLOSE_BTN, X_ICON } from "@/components/fiche/closeButton";
import AdaptiveDialog, { DIALOG_PANEL } from "@/components/mobile/AdaptiveDialog";
import { useClickTarget } from "@/lib/prefs/clickTarget";
import { usePorteeSpoilers } from "@/lib/prefs/spoilerPrefs";
import s from "./aide.module.css";

export type IdAide =
  | "clic" | "spoilers" | "langues" | "lecteurs" | "qualite" | "ambiance" | "economie"
  | "communs" | "vu" | "pause" | "sync" | "vf" | "suites";

/** Une affiche inventee : aucune image a telecharger. */
const Affiche = ({ n = 0, className = "" }: { n?: number; className?: string }) => <span className={`${s.affiche} ${s[`a${n}`]} ${className}`} />;
const Coche = ({ className = "" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" className={`${s.coche} ${className}`}><path d="m6 12.5 4 4 8-9" /></svg>
);
const Lecture = () => <svg viewBox="0 0 24 24" fill="currentColor" className={s.lecture}><path d="M8 5.5v13l11-6.5z" /></svg>;

function Clic() {
  const episode = useClickTarget() === "watch";
  return (
    <>
      <Affiche n={1} className={s.clicAffiche} />
      <div className={`${s.clicPage} ${episode ? s.clicEpisode : ""}`}>
        {episode ? (
          <><Lecture /><span className={s.rail}><i /></span></>
        ) : (
          <><Affiche n={1} /><span className={s.lignes}><i /><i /><i /><b /></span></>
        )}
      </div>
      <svg viewBox="0 0 24 24" className={s.souris}><path fill="#fff" stroke="#111" strokeWidth="1.2" d="M5 3l14 8-6.2 1.6L9.6 19z" /></svg>
    </>
  );
}
function Spoilers() {
  const nonvus = usePorteeSpoilers() === "nonvus";
  return (
    <div className={s.trois}>
      {[0, 1, 2].map((i) => (
        <div key={i} className={i === 0 && nonvus ? undefined : s.cache}>
          <span className={s.vignette}><Affiche n={i} />{i === 0 && <Coche />}</span>
          <span className={s.mot} />
        </div>
      ))}
    </div>
  );
}
const Ambiance = () => (
  <>
    <span className={`${s.halo} ${s.film}`} />
    <span className={`${s.ecran} ${s.film}`} />
  </>
);
const Communs = () => (
  <>
    <span className={s.pc}><i /><b /></span>
    <span className={s.envoi} />
    <span className={s.tel}><i /><b /></span>
  </>
);
function Vu() {
  const { t } = useTranslation();
  return (
    <div className={s.vu}>
      <span className={s.vuEcran}><Affiche n={2} /><Coche className={s.vuCoche} /></span>
      <span className={s.vuRail}><i /><b /></span>
      <span className={s.vuMot}>{t("settings.aide.vu.generique")}</span>
    </div>
  );
}
function Deux({ a, b, sens }: { a: string; b: string; sens: string }) {
  return (
    <div className={s.deux}>
      <div><em>{a}</em><span className={s.case} /><span className={s.case} /></div>
      <div><em>{b}</em><span className={s.case} /><span className={s.case} /></div>
      <span className={`${s.carte} ${sens}`}><Affiche n={1} /><i /></span>
    </div>
  );
}
function Pause() {
  const { t } = useTranslation();
  return <Deux a={t("settings.aide.pause.enCours")} b={t("settings.aide.pause.enPause")} sens={s.versPause} />;
}

const SCENES: Partial<Record<IdAide, () => ReactNode>> = {
  clic: Clic, spoilers: Spoilers, ambiance: Ambiance, communs: Communs, vu: Vu, pause: Pause,
  sync: () => <Deux a="AniScroll" b="AniList" sens={s.versAniList} />,
};

/** L'animation d'une explication. L'appareil demande moins de mouvement : une image fixe, et un bouton
    pour la voir quand meme (le reglage est souvent allume sans que la personne le sache). */
function Scene({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const [joue, setJoue] = useState<boolean | null>(null);
  useEffect(() => setJoue(!window.matchMedia("(prefers-reduced-motion: reduce)").matches), []);
  return (
    <div className={s.scene} data-scene={joue ? "joue" : "fixe"}>
      <div aria-hidden="true" className={s.dessin}>{children}</div>
      {joue === false && <button type="button" onClick={() => setJoue(true)} className={s.voir}><Lecture />{t("settings.aide.animation")}</button>}
    </div>
  );
}

type Point = { n?: string; d: string };
export default function AideFenetre({ id, titre, open, onClose }: { id: IdAide; titre: string; open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const points = t(`settings.aide.${id}.points`, { returnObjects: true }) as unknown as Point[];
  const Dessin = SCENES[id];
  return (
    <AdaptiveDialog open={open} onClose={onClose} label={titre} sheetTitle={titre} escape panelClassName={DIALOG_PANEL.replace("max-w-sm", "max-w-md")}>
      <div data-aide-fenetre={id} className="font-karla text-white">
        <div className="mb-4 flex items-center gap-3 max-lg:hidden">
          <h3 className="min-w-0 flex-1 text-lg font-semibold">{titre}</h3>
          <button type="button" onClick={onClose} aria-label={t("common.close")} className={`${CLOSE_BTN} shrink-0`}>{X_ICON}</button>
        </div>
        {Dessin && <Scene><Dessin /></Scene>}
        <dl className="flex flex-col gap-3">
          {(Array.isArray(points) ? points : []).map((p, i) => (
            <div key={i}>
              {p.n && <dt className="text-sm font-semibold">{p.n}</dt>}
              <dd className="text-sm leading-relaxed text-white/70">{p.d}</dd>
            </div>
          ))}
        </dl>
      </div>
    </AdaptiveDialog>
  );
}
