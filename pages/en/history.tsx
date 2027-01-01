import Head from "next/head";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AdjustmentsHorizontalIcon } from "@heroicons/react/24/outline";
import AdaptiveDialog from "@/components/mobile/AdaptiveDialog";
import Sheet from "@/components/mobile/Sheet";
import LigneHisto, { useDuree, type Oeuvre } from "@/components/historique/LigneHisto";
import CaseRose from "@/components/shared/CaseRose";
import ChampRecherche from "@/components/shared/ChampRecherche";
import Footer from "@/components/shared/footer";
import { Navbar } from "@/components/shared/NavBar";
import PageScrollbar from "@/components/shared/PageScrollbar";
import { useTouchUI } from "@/lib/mobile/useTouchUI";
import { notify } from "@/lib/notifications/noticeStore";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";
import { HISTORY_EVENT } from "@/lib/profile/history";
import { cherche, episodesVus, filtre, parAnime, parJour, totaux, type EtatHisto, type Jour, type Ligne, type Periode, type TriHisto, type Vu } from "@/lib/profile/historique";
import { useOeuvres } from "@/lib/profile/oeuvresHisto";
import { PROGRESS_EVENT, readProgressMap, removeProgress } from "@/lib/watch/progress";

const TRIS: TriHisto[] = ["recents", "anciens", "regardes", "az"];
const ETATS: EtatHisto[] = ["tous", "afinir", "finis"];
const PERIODES: Periode[] = ["tout", "7", "30", "annee"];
/** Lignes ajoutees a chaque fois qu'on arrive en bas. */
const PAQUET = 40;
type Choix = { tri: TriHisto; etat: EtatHisto; periode: Periode };
const DEPART: Choix = { tri: "recents", etat: "tous", periode: "tout" };
/** Retenu dans l'onglet : revenir d'un episode rend la meme vue. */
const memoire = { q: "", choix: DEPART };

function Seg<T extends string>({ nom, l, v, change }: { nom: string; l: T[]; v: T; change: (v: T) => void }) {
  const { t } = useTranslation();
  return (
    <div className="as-hi-groupe">
      <span>{t(`history.${nom}.titre`)}</span>
      <div className="as-seg scrollbar-hide" role="group" aria-label={t(`history.${nom}.titre`)}>
        {l.map((x) => (
          <button key={x} type="button" aria-pressed={x === v} onClick={() => change(x)}>
            {x === v && <CaseRose />}
            {t(`history.${nom}.${x}`)}
          </button>
        ))}
      </div>
    </div>
  );
}

/** L'HISTORIQUE DE VISIONNAGE (docs/COMPOSANTS.md ; Luc, 02/01/2027), ouvert depuis le menu du profil. */
export default function Historique() {
  const { t, i18n } = useTranslation();
  const touch = useTouchUI();
  const temps = useDuree();
  const pref = useTitlePref();
  const [vus, setVus] = useState<Vu[] | null>(null);
  const [version, setVersion] = useState(0);
  const [q, setQ] = useState(memoire.q);
  const [choix, setChoix] = useState(memoire.choix);
  const [panneau, setPanneau] = useState(false);
  const [aRetirer, setARetirer] = useState<Ligne | null>(null);
  const [n, setN] = useState(PAQUET);
  const bas = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const lis = () => (setVus(episodesVus(readProgressMap())), setVersion((x) => x + 1));
    lis();
    const signaux = [PROGRESS_EVENT, HISTORY_EVENT, "aniscroll:cloudPull", "storage"];
    signaux.forEach((s) => window.addEventListener(s, lis));
    return () => signaux.forEach((s) => window.removeEventListener(s, lis));
  }, []);

  const ids = useMemo(() => [...new Set((vus ?? []).map((v) => v.aniId))], [vus]);
  const oeuvre = useOeuvres(ids, version);
  const nom = (id: number) => pickTitle(oeuvre(id).title, pref);
  const change = (c: Partial<Choix>) => (setN(PAQUET), setChoix((memoire.choix = { ...choix, ...c })));
  const ecrit = (v: string) => (setN(PAQUET), setQ((memoire.q = v)));

  const retenus = filtre(
    cherche(vus ?? [], q, (id) => {
      const o = oeuvre(id);
      return [o.title.romaji, o.title.english, o.title.native, o.recent?.aniTitle].filter((x): x is string => !!x);
    }),
    choix.etat,
    choix.periode,
  );
  const total = totaux(retenus);
  const { tri } = choix;
  const resume = tri === "regardes" || tri === "az";
  const jours: Jour[] = resume ? [] : parJour(retenus, tri === "anciens");
  const animes = resume ? parAnime(retenus, tri, nom) : [];
  const combien = resume ? animes.length : jours.reduce((s, j) => s + j.lignes.length, 0);

  const encore = combien > n;
  useEffect(() => {
    if (!encore || !bas.current) return;
    const o = new IntersectionObserver((e) => e[0].isIntersecting && setN((x) => x + PAQUET), { rootMargin: "900px" });
    o.observe(bas.current);
    return () => o.disconnect();
  }, [encore, n]);

  const l = i18n.language || "fr";
  const maintenant = new Date();
  const jour = (at: number) => {
    if (!at) return t("history.sansDate");
    const d = new Date(at);
    const ecart = Math.round((new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate()).getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86_400_000);
    if (ecart === 0 || ecart === 1) return t(ecart ? "home.groupYesterday" : "home.groupToday");
    return new Intl.DateTimeFormat(l, { weekday: "long", day: "numeric", month: "long", ...(d.getFullYear() !== maintenant.getFullYear() ? { year: "numeric" } : {}) }).format(d);
  };
  const heure = (at: number) => (at ? new Intl.DateTimeFormat(l, { hour: "2-digit", minute: "2-digit" }).format(at) : "");
  /** L'episode d'apres, seulement s'il existe a coup sur. */
  const fiche = (x: Ligne): Oeuvre => {
    const o = oeuvre(x.aniId);
    const ep = resume ? x.eps.reduce((a, b) => (b.at > a.at ? b : a)).ep : x.eps[x.eps.length - 1].ep;
    const note = o.recent && Number(o.recent.episode) === ep ? o.recent : null;
    return {
      nom: pickTitle(o.title, pref),
      affiche: o.affiche,
      image: note?.image ?? null,
      suivant: note?.nextNumber ?? (o.total && ep < o.total ? ep + 1 : null),
    };
  };
  const ligne = (x: Ligne) => <LigneHisto key={x.cle} l={x} o={fiche(x)} resume={resume} quand={resume ? jour(x.at) : heure(x.at)} retire={() => setARetirer(x)} />;

  const retire = (tout: boolean) => {
    const x = aRetirer!;
    setARetirer(null);
    removeProgress(x.aniId, tout ? undefined : x.eps.map((e) => e.ep));
    notify.success(t("history.retire"));
  };
  const deLAnime = aRetirer ? (vus ?? []).filter((v) => v.aniId === aRetirer.aniId).length : 0;
  const reglages = (
    <>
      <Seg nom="tri" l={TRIS} v={tri} change={(x) => change({ tri: x })} />
      <Seg nom="etat" l={ETATS} v={choix.etat} change={(x) => change({ etat: x })} />
      <Seg nom="periode" l={PERIODES} v={choix.periode} change={(x) => change({ periode: x })} />
    </>
  );
  const poses = Number(tri !== DEPART.tri) + Number(choix.etat !== DEPART.etat) + Number(choix.periode !== DEPART.periode);

  let place = n;
  return (
    <>
      <Head>
        <title>{`${t("nav.history")} • AniScroll`}</title>
        <meta name="robots" content="noindex" />
      </Head>
      <Navbar />
      <PageScrollbar touch />
      <main className="as-hi">
        <h1>{t("nav.history")}</h1>
        {vus && (
          <dl className="as-hi-chiffres" data-chiffres="">
            {([["episodes", total.episodes.toLocaleString(l)], ["animes", total.animes.toLocaleString(l)], ["temps", temps(total.sec)]] as const).map(([k, v]) => (
              <div key={k}>
                <dt>{t(`history.chiffres.${k}`)}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        )}
        {!!vus?.length && (
          <div className="as-hi-outils">
            <div className="as-hi-cherche">
              <ChampRecherche value={q} onChange={ecrit} label={t("home.searchHistory")} />
              {touch && (
                <button type="button" className="as-hi-filtrer" data-actif={poses || undefined} onClick={() => setPanneau(true)}>
                  <AdjustmentsHorizontalIcon className="h-5 w-5" aria-hidden />
                  {t("history.trier")}
                  {poses > 0 && <b>{poses}</b>}
                </button>
              )}
            </div>
            {!touch && <div className="as-hi-reglages">{reglages}</div>}
          </div>
        )}
        {vus?.length === 0 && (
          <div className="as-hi-vide">
            <p>{t("home.noHistory")}</p>
            <Link href="/en" className="as-bouton">{t("nav.home")}</Link>
          </div>
        )}
        {!!vus?.length && !combien && (
          <div className="as-hi-vide">
            <p>{t("history.rien")}</p>
            <button type="button" className="as-bouton as-bouton-doux" onClick={() => (ecrit(""), change(DEPART))}>{t("history.toutRevoir")}</button>
          </div>
        )}
        {jours.map((j) => {
          if (place <= 0) return null;
          const ici = j.lignes.slice(0, place);
          place -= ici.length;
          return (
            <section key={j.cle} data-jour={j.cle}>
              <h2>
                <span>{jour(j.at)}</span>
                <small>{t("home.nbEpisodes", { count: j.episodes })} · {temps(j.sec)}</small>
              </h2>
              <ul>{ici.map(ligne)}</ul>
            </section>
          );
        })}
        {resume && combien > 0 && <section><ul>{animes.slice(0, n).map(ligne)}</ul></section>}
        <div ref={bas} aria-hidden />
      </main>
      <Footer />
      <Sheet open={touch && panneau} onClose={() => setPanneau(false)} title={t("history.trier")} contentClassName="as-hi-panneau px-4 pb-4">
        {reglages}
      </Sheet>
      <AdaptiveDialog open={!!aRetirer} onClose={() => setARetirer(null)} label={t("home.removeFromHistory")} sheetTitle={t("home.removeFromHistory")} escape>
        {aRetirer && (
          <div className="as-hi-retirer">
            <h2>{t("home.removeFromHistory")}</h2>
            <p>{t("history.retirerDesc", { nom: nom(aRetirer.aniId) })}</p>
            {aRetirer.eps.length < deLAnime && (
              <button type="button" className="as-bouton" data-retire="ligne" onClick={() => retire(false)}>{t("history.retirerN", { count: aRetirer.eps.length, num: aRetirer.eps[0].ep })}</button>
            )}
            <button type="button" className={`as-bouton${aRetirer.eps.length < deLAnime ? " as-bouton-doux" : ""}`} data-retire="tout" onClick={() => retire(true)}>{t("history.retirerTout", { count: deLAnime })}</button>
            <button type="button" className="as-bouton as-bouton-doux" onClick={() => setARetirer(null)}>{t("common.cancel")}</button>
          </div>
        )}
      </AdaptiveDialog>
    </>
  );
}
