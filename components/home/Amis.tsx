import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import FriendAvatar from "@/components/profile/FriendAvatar";
import { amisRegardent, regardentConnus, type Ami, type AmiAime, type AmiRegarde, type VuParAmis } from "@/lib/friends/client";
import { useCacheSpoiler } from "@/lib/prefs/spoilerPrefs";
import { ilYA } from "@/lib/home/temps";
import Bloc from "./Bloc";
import { Large } from "./Cartes";
import { Defile, useMaintenant } from "./Rangee";

/** Les animes aimes completent la rangee jusque la, jamais au-dela. */
const PLEIN = 12;

/** Qui, sous la carte : sa photo, assez grande pour le reconnaitre. */
const Qui = ({ amis, children }: { amis: Ami[]; children: ReactNode }) => (
  <span className="as-ami">
    <span className="as-ami-photos">
      {amis.slice(0, 3).map((a) => (
        <FriendAvatar key={a.tag} card={a} size={40} />
      ))}
    </span>
    <span>{children}</span>
  </span>
);

/** Les aimes a mettre apres les episodes : ni un anime deja la, ni deux saisons sur la meme image. */
function complete(vus: AmiRegarde[], aimes: AmiAime[]) {
  const pris = new Set<unknown>(vus.map((a) => a.id));
  return aimes
    .filter((a) => {
      if (pris.has(a.id) || (a.image && pris.has(a.image))) return false;
      pris.add(a.id).add(a.image || a.id);
      return true;
    })
    .slice(0, Math.max(0, PLEIN - vus.length));
}

/**
 * TES AMIS REGARDENT (docs/COMPOSANTS.md) : leur dernier episode, puis des animes qu'ils aiment tant qu'il reste
 * de la place ; « Tous », ou un seul ami. Demande quand la rangee approche, au plus toutes les 5 minutes.
 */
export default function Amis({ qui }: { qui: string }) {
  const { t, i18n } = useTranslation();
  const m = useMaintenant();
  // Images d'episodes masquees sur cet appareil : la banniere de l'anime.
  const cache = useCacheSpoiler()(false);
  const [v, setV] = useState<VuParAmis | null>(() => regardentConnus(qui));
  const repere = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let vivant = true;
    const o = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        o.disconnect();
        void amisRegardent(qui).then((x) => vivant && x && setV(x));
      },
      { rootMargin: "1200px" },
    );
    o.observe(repere.current!);
    return () => {
      vivant = false;
      o.disconnect();
    };
  }, [qui]);

  const vus = (m && v?.amis) || [];
  const aimes = v?.aimes ?? [];
  const gens = [...new Map<string, Ami>([...vus, ...aimes.flatMap((a) => a.par)].map((a) => [a.tag, a])).values()];

  const rangee = (id: string, l: AmiRegarde[], tous: AmiAime[]) => {
    const plus = complete(l, tous);
    return (
      <Defile id={`amis-${id}`} n={l.length + plus.length} className="as-rg-amis">
        {l.map((a) => (
          <Large
            key={a.tag}
            className="as-carte-ami"
            a={!cache && a.image ? { ...a, large: a.image } : a}
            sous={
              <Qui amis={[a]}>
                <b>{a.name}</b>, {a.direct ? <i>{t("home.enDirect")}</i> : ilYA(a.at, m!, i18n.language)}
              </Qui>
            }
            sur={<em className="as-etiquette">{t("home.episodeNum", { num: a.ep })}</em>}
          />
        ))}
        {plus.map((a) => {
          const [un, deux] = a.par;
          const cle = a.par.length > 2 ? "amisAimentN" : deux ? "amisAiment2" : "amisAime";
          return (
            <Large
              key={`aime-${a.id}`}
              className="as-carte-ami"
              a={a.image ? { ...a, large: a.image } : a}
              sous={<Qui amis={a.par}>{t(`home.${cle}`, { nom: un.name, autre: deux?.name, count: a.par.length - 1 })}</Qui>}
              sur={!deux && <em className="as-etiquette">{un.favori ? t("home.amisFavori") : t("home.amisNote", { note: un.note.toLocaleString(i18n.language) })}</em>}
            />
          );
        })}
      </Defile>
    );
  };

  const titre = t("home.amisRegardent");
  return (
    <>
      <span ref={repere} />
      <Bloc
        id="amis"
        titre={titre}
        onglets={
          vus.length
            ? [
                { id: "tous", nom: gens.length > 1 ? t("home.amisTous") : titre, rend: () => rangee("tous", vus, [...aimes].sort((a, b) => b.par.length - a.par.length)) },
                ...(gens.length > 1 ? gens : []).map((g) => ({
                  id: g.tag,
                  nom: (
                    <span className="as-qui">
                      <FriendAvatar card={g} size={26} />
                      {g.name}
                    </span>
                  ),
                  rend: () =>
                    rangee(
                      g.tag,
                      vus.filter((a) => a.tag === g.tag),
                      aimes
                        .flatMap((a) => a.par.filter((p) => p.tag === g.tag).map((p) => ({ ...a, par: [p] })))
                        .sort((a, b) => Number(b.par[0].favori) - Number(a.par[0].favori) || b.par[0].note - a.par[0].note),
                    ),
                })),
              ]
            : []
        }
      />
    </>
  );
}
