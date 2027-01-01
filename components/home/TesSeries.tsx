import { useTranslation } from "react-i18next";
import { dernieresSorties, parVisionnage, type MaListe } from "@/lib/home/maListe";
import { ilYA } from "@/lib/home/temps";
import { watchHref } from "@/lib/prefs/clickTarget";
import { profileHref } from "@/lib/profile/href";
import { formatCountdownCourt } from "@/lib/utils/getTimes";
import CaseRose from "@/components/shared/CaseRose";
import { useDensite } from "@/components/shared/Densite";
import { Affiche } from "./Cartes";
import FicheCours from "./FicheCours";
import Rangee, { useDesTablette, useMaintenant } from "./Rangee";

/** Jusque-la, pas de choix de forme : sept affiches remplissent la ligne (Luc, 01/01/2027). */
const BANNIERES = 6;

/* L'etiquette le dit deja. */
const DATES = ["dates"] as const;

/**
 * EN COURS : tout ce que tu regardes, et rien d'autre ; le dernier regarde d'abord (Luc, 01/01/2027).
 * D'office des bannieres (FicheCours) : peu d'animes, elles remplissent la largeur ; beaucoup, une seule ligne qui
 * defile, et le choix « Bannieres / Affiches » a cote du titre (Luc, 02/01/2027). Au telephone, des la deuxieme.
 */
export function EnCours({ liste, historique, user }: { liste: MaListe; historique: any[]; user: any }) {
  const { t, i18n } = useTranslation();
  const m = useMaintenant();
  const tablette = useDesTablette();
  const { suivis } = liste;
  const l = parVisionnage(suivis, historique);
  const beaucoup = l.length > (tablette ? BANNIERES : 1);
  const [choix, setChoix] = useDensite("encours");
  const bannieres = !beaucoup || choix !== 2;
  const fiche = { liste, historique, maintenant: m };
  const neufs = new Map((m ? dernieresSorties(suivis, m) : []).filter((x) => !x.vu).map((x) => [x.a.id, x]));
  return (
    <Rangee
      id="encours"
      titre={t("home.enCours")}
      {...(user && { lien: `${profileHref(user)}#current`, texteLien: t("home.toutVoir") })}
      n={l.length}
      className={bannieres ? `as-rg-cours ${beaucoup ? "" : `as-par-${l.length}`}` : undefined}
      action={
        beaucoup && (
          <div className="as-seg as-formes" role="group" aria-label={t("home.affichage")}>
            {([1, 2] as const).map((d) => {
              const choisi = bannieres === (d === 1);
              return (
                <button key={d} type="button" aria-pressed={choisi} onClick={() => setChoix(d)}>
                  {choisi && <CaseRose />}
                  <i data-forme={d} aria-hidden />
                  {t(d === 1 ? "home.bannieres" : "home.affiches")}
                </button>
              );
            })}
          </div>
        )
      }
    >
      {l.map((a) => {
        if (bannieres) return <FicheCours key={a.id} a={a} {...fiche} />;
        const neuf = neufs.get(a.id);
        if (neuf) {
          const { episode, sortLe } = neuf;
          // Le prochain a voir : le nouveau, ou celui ou tu en es reste.
          const num = Math.min(episode, a.progress + 1);
          return (
            <Affiche
              key={a.id}
              a={a}
              href={watchHref(a.id, num)}
              sous={<span className="as-retard">{num < episode ? t("home.retard", { count: episode - a.progress }) : t("home.sorti", { quand: ilYA(sortLe, m!, i18n.language) })}</span>}
              sur={
                <>
                  <em className="as-etiquette">{t("home.episodeNum", { num })}</em>
                  <u className="as-point" title={t("home.pasVu")} />
                </>
              }
            />
          );
        }
        const n = a.prochain;
        const r = n ? Math.max(0, n.episode - a.progress - 1) : 0;
        const reste = n && m ? Math.floor(n.airingAt - m / 1000) : 0;
        return (
          <Affiche
            key={a.id}
            a={a}
            sans={DATES}
            sous={
              r > 0 ? (
                <span className="as-retard">{t("home.retard", { count: r })}</span>
              ) : (
                a.progress > 0 && (a.episodes ? t("profile.blocks.season.progress", { progress: a.progress, total: a.episodes }) : t("profile.blocks.season.progressOpen", { progress: a.progress }))
              )
            }
            sur={
              reste > 0 && (
                <em className="as-etiquette">
                  {t("home.episodeNum", { num: n!.episode })} {t("home.dansTemps", { temps: formatCountdownCourt(reste, i18n.language) })}
                </em>
              )
            }
          />
        );
      })}
    </Rangee>
  );
}
