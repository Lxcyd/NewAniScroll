import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import FriendAvatar from "@/components/profile/FriendAvatar";
import { amisRegardent, regardentConnus, type AmiRegarde } from "@/lib/friends/client";
import { useCacheSpoiler } from "@/lib/prefs/spoilerPrefs";
import { ilYA } from "@/lib/home/temps";
import { Large } from "./Cartes";
import Rangee, { useMaintenant } from "./Rangee";

/** TES AMIS REGARDENT : leur dernier episode. Demande quand la rangee approche, au plus toutes les 5 minutes. */
export default function Amis({ qui }: { qui: string }) {
  const { t, i18n } = useTranslation();
  const m = useMaintenant();
  // Images d'episodes masquees sur cet appareil : la banniere de l'anime.
  const cache = useCacheSpoiler()(false);
  const [l, setL] = useState<AmiRegarde[]>(() => regardentConnus(qui) ?? []);
  const repere = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let vivant = true;
    const o = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        o.disconnect();
        void amisRegardent(qui).then((x) => vivant && x && setL(x));
      },
      { rootMargin: "1200px" },
    );
    o.observe(repere.current!);
    return () => {
      vivant = false;
      o.disconnect();
    };
  }, [qui]);
  return (
    <>
      <span ref={repere} />
      <Rangee id="amis" titre={t("home.amisRegardent")} n={m ? l.length : 0}>
        {l.map((a) => (
          <Large
            key={a.tag}
            a={!cache && a.image ? { ...a, large: a.image } : a}
            sous={
              <span className="as-ami">
                <FriendAvatar card={a} size={28} />
                <span>
                  {a.name}, {a.direct ? <i>{t("home.enDirect")}</i> : ilYA(a.at, m!, i18n.language)}
                </span>
              </span>
            }
            sur={<em className="as-etiquette">{t("home.episodeNum", { num: a.ep })}</em>}
          />
        ))}
      </Rangee>
    </>
  );
}
