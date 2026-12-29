import { useEffect, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import FriendAvatar from "@/components/profile/FriendAvatar";
import { amisRegardent, regardentConnus, type AmiRegarde } from "@/lib/friends/client";
import { ilYA } from "@/lib/home/temps";
import { Affiche } from "./Cartes";
import { Defile, useMaintenant } from "./Rangee";

/** Demande quand `repere` approche de l'ecran, au plus toutes les 5 minutes. Sans compte : rien. */
export function useAmis(qui: string | undefined, repere: RefObject<HTMLElement>): AmiRegarde[] {
  const [l, setL] = useState<AmiRegarde[]>(() => (qui && regardentConnus(qui)) || []);
  useEffect(() => {
    if (!qui) return setL([]);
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
  }, [qui, repere]);
  return l;
}

/** TES AMIS REGARDENT : leur dernier episode. */
export default function Amis({ l }: { l: AmiRegarde[] }) {
  const { t, i18n } = useTranslation();
  const m = useMaintenant();
  return (
    <Defile id="amis" n={l.length}>
      {l.map((a) => (
        <Affiche
          key={a.tag}
          a={a}
          className="as-poster-ami"
          sous={
            <span className="as-ami">
              <FriendAvatar card={a} size={28} />
              <span>
                {a.name}
                <br />
                {a.direct ? <i>{t("home.enDirect")}</i> : m && ilYA(a.at, m, i18n.language)}
              </span>
            </span>
          }
          sur={<em className="as-etiquette">{t("home.episodeNum", { num: a.ep })}</em>}
        />
      ))}
    </Defile>
  );
}
