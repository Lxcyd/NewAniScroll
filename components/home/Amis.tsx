import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import FriendAvatar from "@/components/profile/FriendAvatar";
import { amisRegardent, regardentConnus, type Ami, type AmiRegarde } from "@/lib/friends/client";
import { useCacheSpoiler } from "@/lib/prefs/spoilerPrefs";
import { ilYA } from "@/lib/home/temps";
import Bloc from "./Bloc";
import { Large } from "./Cartes";
import FicheAmi, { type MaProgression } from "./FicheAmi";
import { Defile, useMaintenant } from "./Rangee";

/** Au telephone, un episode prend toute la largeur : pas de trou, donc pas de fiche, ni ses images. */
const LARGE = "(min-width: 640px)";
const ecoute = (f: () => void) => {
  const q = matchMedia(LARGE);
  q.addEventListener("change", f);
  return () => q.removeEventListener("change", f);
};

/**
 * TES AMIS REGARDENT (docs/COMPOSANTS.md) : des episodes vus par tes amis, rien d'autre ; « Tous », ou un seul
 * ami. Un seul episode : la fiche de l'anime a cote. Personne n'a rien vu : pas de bloc. Demande quand la rangee approche, au plus toutes les 5 minutes.
 */
export default function Amis({ qui, moi }: { qui: string; moi: MaProgression }) {
  const { t, i18n } = useTranslation();
  const m = useMaintenant();
  const large = useSyncExternalStore(ecoute, () => matchMedia(LARGE).matches, () => false);
  // Images d'episodes masquees sur cet appareil : la banniere de l'anime.
  const cache = useCacheSpoiler()(false);
  const [v, setV] = useState<AmiRegarde[] | null>(() => regardentConnus(qui));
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

  const vus = (m && v) || [];
  const gens = [...new Map<string, Ami>(vus.map((a) => [a.tag, a])).values()];

  // Peu de cartes : elles s'agrandissent pour remplir la largeur ; seule, elle partage avec la fiche (`as-par-1` a `as-par-4`, styles/playlists.css).
  const rangee = (id: string, l: AmiRegarde[]) => (
    <Defile id={`amis-${id}`} n={l.length} className={`as-rg-amis as-par-${Math.min(l.length, 4)}`}>
      {l.map((a) => (
        <Large
          key={`${a.tag}-${a.id}`}
          className="as-carte-ami"
          a={!cache && a.image ? { ...a, large: l.length < 3 ? a.image.replace("/t/p/w780/", "/t/p/w1280/") : a.image } : a}
          sous={
            <span className="as-ami">
              <FriendAvatar card={a} size={40} />
              <span>
                <b>{a.name}</b>, {a.direct ? <i>{t("home.enDirect")}</i> : ilYA(a.at, m!, i18n.language)}
              </span>
            </span>
          }
          sur={<em className="as-etiquette">{t("home.episodeNum", { num: a.ep })}</em>}
        />
      ))}
      {large && l.length === 1 && <FicheAmi key={`fiche-${l[0].id}`} a={l[0]} moi={moi} />}
    </Defile>
  );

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
                { id: "tous", nom: gens.length > 1 ? t("home.amisTous") : titre, rend: () => rangee("tous", vus) },
                ...(gens.length > 1 ? gens : []).map((g) => ({
                  id: g.tag,
                  nom: (
                    <span className="as-qui">
                      <FriendAvatar card={g} size={26} />
                      {g.name}
                    </span>
                  ),
                  rend: () => rangee(g.tag, vus.filter((a) => a.tag === g.tag)),
                })),
              ]
            : []
        }
      />
    </>
  );
}
