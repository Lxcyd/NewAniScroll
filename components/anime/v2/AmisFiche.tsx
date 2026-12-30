import { useEffect, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { useTranslation } from "react-i18next";
import AdaptiveDialog, { DIALOG_OVERLAY_FICHE } from "@/components/mobile/AdaptiveDialog";
import FriendAvatar from "@/components/profile/FriendAvatar";
import { amisOntVu, type AmiVu } from "@/lib/friends/client";
import { DIRECT_MS } from "@/lib/friends/lecture";
import { ilYA } from "@/lib/home/temps";

type Ici = AmiVu & { ep: number; at: number; fini: boolean };

/**
 * TES AMIS ET CET ANIME (docs/COMPOSANTS.md ; Luc, 30/12/2026), sous « Partager ». Un ami : ou il en est, vers son
 * profil. Plusieurs : leurs photos, et la liste au clic. Aucun : rien. Une seule ligne, elle ne pousse rien sur PC.
 */
export default function AmisFiche({ id, seul, style }: { id: number; /** Un film : pas de numero d'episode. */ seul?: boolean; style?: CSSProperties }) {
  const { t, i18n } = useTranslation();
  const { data }: any = useSession();
  const qui: string | undefined = data?.user?.uid;
  const [l, setL] = useState<Ici[]>([]);
  const [ouvert, setOuvert] = useState(false);
  useEffect(() => {
    setL([]);
    if (!qui) return;
    let vivant = true;
    void amisOntVu(qui).then((amis) => {
      if (!vivant || !amis) return;
      setL(
        amis
          .flatMap((a) => {
            const v = a.vus.find((x) => x[0] === Number(id));
            return v ? [{ ...a, ep: v[1], at: v[2], fini: !!v[3] }] : [];
          })
          .sort((a, b) => b.at - a.at),
      );
    });
    return () => {
      vivant = false;
    };
  }, [qui, id]);
  if (!l.length) return null;

  const ligne = (a: Ici) => {
    const direct = !a.fini && Date.now() - a.at < DIRECT_MS;
    const cle = direct ? "amisDirect" : a.fini ? "amisVu" : "amisEnCours";
    return (
      <Link key={a.tag} href={a.href} className="as-amis-fiche">
        <FriendAvatar card={a} size={40} />
        <span>
          <b>{a.name}</b> {t(`anime.${cle}${seul ? "Seul" : ""}`, { num: a.ep })}
          <small data-direct={direct || undefined}>{direct ? t("anime.amisMaintenant") : ilYA(a.at, Date.now(), i18n.language)}</small>
        </span>
      </Link>
    );
  };
  return (
    <div className="as-crossfade" style={style} data-amis-fiche={l.length}>
      {l.length === 1 ? (
        ligne(l[0])
      ) : (
        <button type="button" className="as-amis-fiche" onClick={() => setOuvert(true)}>
          <span className="as-amis-photos">
            {l.slice(0, 3).map((a) => (
              <FriendAvatar key={a.tag} card={a} size={40} />
            ))}
          </span>
          <span>
            <b>{l.length === 2 ? t("anime.amisDeux", { a: l[0].name, b: l[1].name }) : t("anime.amisPlus", { a: l[0].name, count: l.length - 1 })}</b>
            <small>{t("anime.amisOu")}</small>
          </span>
        </button>
      )}
      {/* Hors de la fiche : son en-tete et ses onglets passeraient par-dessus. */}
      {createPortal(
        <AdaptiveDialog open={ouvert} onClose={() => setOuvert(false)} escape overlayClassName={DIALOG_OVERLAY_FICHE} label={t("anime.amisTitre")} sheetTitle={t("anime.amisTitre")}>
          <h2 className="mb-3 font-outfit text-xl font-semibold text-white max-lg:hidden">{t("anime.amisTitre")}</h2>
          <div className="max-h-[60vh] overflow-y-auto">{l.map(ligne)}</div>
        </AdaptiveDialog>,
        document.body,
      )}
    </div>
  );
}
