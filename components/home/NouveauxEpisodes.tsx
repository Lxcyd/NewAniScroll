import { useTranslation } from "react-i18next";
import { dernieresSorties, type Suivi } from "@/lib/home/maListe";
import { ilYA } from "@/lib/home/temps";
import { watchHref } from "@/lib/prefs/clickTarget";
import { Large } from "./Cartes";
import Rangee, { useMaintenant } from "./Rangee";

/** NOUVEAUX EPISODES POUR TOI : le dernier episode sorti des animes que tu suis, point rose si pas vu. */
export default function NouveauxEpisodes({ suivis }: { suivis: Suivi[] }) {
  const { t, i18n } = useTranslation();
  const m = useMaintenant();
  if (!m) return null;
  const l = dernieresSorties(suivis, m).slice(0, 15);
  const hier = new Date(m).setHours(0, 0, 0, 0) - 86_400_000;
  const depuisHier = l.filter((x) => x.sortLe >= hier).length;
  return (
    <Rangee id="nouveaux" titre={t("home.nouveauxPourToi")} sous={depuisHier ? t("home.depuisHier", { count: depuisHier }) : undefined} n={l.length}>
      {l.map(({ a, episode, sortLe, vu }) => (
        <Large
          key={a.id}
          a={a}
          href={watchHref(a.id, episode)}
          sous={ilYA(sortLe, m, i18n.language)}
          sur={
            <>
              <em className="as-etiquette">{t("home.episodeNum", { num: episode })}</em>
              {!vu && <u className="as-point" title={t("home.pasVu")} />}
            </>
          }
        />
      ))}
    </Rangee>
  );
}
