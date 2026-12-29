import { useTranslation } from "react-i18next";
import { duree, heure } from "@/lib/home/temps";
import { Affiche, Large, Note } from "./Cartes";
import Rangee, { useMaintenant } from "./Rangee";

/** SAISON TERMINEE, A ENCHAINER : le nombre d'episodes et la duree totale. */
export function Finies({ l }: { l: any[] }) {
  const { t, i18n } = useTranslation();
  return (
    <Rangee id="finies" titre={t("home.finies")} sous={t("home.finiesSous")} n={l.length}>
      {l.map((a) => (
        <Affiche key={a.id} a={a} sur={<em className="as-etiquette">{t("home.nbEpisodes", { count: a.episodes })}</em>} sous={a.duration ? t("home.dureeTotale", { duree: duree(a.episodes * a.duration, i18n.language) }) : undefined} />
      ))}
    </Rangee>
  );
}

/** UN FILM CE SOIR : l'heure a laquelle il finit, lance maintenant. */
export function Films({ l, lien }: { l: any[]; lien: string }) {
  const { t, i18n } = useTranslation();
  const m = useMaintenant();
  return (
    <Rangee id="films" titre={t("home.film")} sous={t("home.filmSous")} lien={lien} texteLien={t("home.toutVoir")} n={l.length}>
      {l.map((a) => (
        <Large
          key={a.id}
          a={a}
          sous={duree(a.duree, i18n.language)}
          sur={
            <>
              {m && <em className="as-etiquette as-etiquette-claire">{t("home.finiA", { heure: heure(m + a.duree * 60_000, i18n.language) })}</em>}
              <Note note={a.note} l={i18n.language} />
            </>
          }
        />
      ))}
    </Rangee>
  );
}
