import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { useTranslation } from "react-i18next";
import { friendAction, FRIENDS_ERROR_EVENT, type FriendError } from "@/lib/friends/client";
import { saveMediaListEntry } from "@/lib/list/anilistPush";
import { getLocalList, upsertLocalEntry } from "@/lib/list/localList";
import { enVf, gestes, lienDe, mots, reponse, type Geste } from "@/lib/notifications/textes";
import { setAnimeLang } from "@/lib/prefs/animeLangPref";
import type { Langue, Notif } from "@/lib/notifications/types";
import { DOUX, PLEIN } from "./CarteNotif";
import IconeNotif from "./IconeNotif";

/**
 * LES BOUTONS D'UNE CARTE : ils font ce qu'ils disent, sans quitter la cloche quand c'est
 * possible (accepter, refuser, ajouter a sa liste). La carte le confirme, puis s'en va.
 * Sur une carte d'essai, rien n'est fait pour de vrai : « Refuser » supprimerait un ami.
 */
type Props = {
  n: Notif;
  langue: Langue;
  /** Un lien suivi. */
  onSuivie: () => void;
  /** La reponse a ete lue : la carte peut partir. */
  onFini: () => void;
  /** « Activer » de l'accueil. */
  onActive?: () => void;
};
const LUE_MS = 2200;

export default function BoutonsNotif({ n, langue, onSuivie, onFini, onActive }: Props) {
  const { data } = useSession();
  const token: string | undefined = (data as any)?.user?.token;
  const { t } = useTranslation();
  const [rate, setRate] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [dit, setDit] = useState<string | null>(null);
  const fini = useRef(onFini);
  fini.current = onFini;

  /* Repondu, puis la cloche fermee aussitot : la carte part quand meme. */
  useEffect(() => {
    if (!dit) return;
    let parti = false;
    const part = () => {
      if (!parti) fini.current();
      parti = true;
    };
    const id = window.setTimeout(part, LUE_MS);
    return () => {
      window.clearTimeout(id);
      part();
    };
  }, [dit]);

  const fais = async (g: Geste) => {
    if (occupe) return;
    if (n.test) return setDit(reponse(g, n, langue));
    setOccupe(true);
    try {
      if (g === "liste") {
        const o = n.oeuvre!;
        // Deja dans la liste, ajoute d'ailleurs : ne pas defaire son statut.
        if (!getLocalList()[o.id]?.status) {
          upsertLocalEntry(o.id, { status: "PLANNING", title: { romaji: o.titre.romaji ?? undefined, english: o.titre.english ?? undefined }, coverImage: o.affiche ?? null });
          if (token) void saveMediaListEntry(token, { mediaId: o.id, status: "PLANNING" });
        }
      } else {
        setRate(null);
        const note = (e: Event) => {
          const why = (e as CustomEvent<FriendError>).detail;
          setRate(String(t(`profile.friends.${why === "throttled" ? "errThrottled" : why === "full" ? "errFull" : "errFailed"}`)));
        };
        window.addEventListener(FRIENDS_ERROR_EVENT, note);
        const r = await friendAction(n.ami!.tag, g === "accepte" ? "accept" : "remove").finally(() => window.removeEventListener(FRIENDS_ERROR_EVENT, note));
        if (!r) return;
        if (g === "accepte" && r !== "friend") return setDit(langue === "fr" ? "Cette demande n’existe plus" : "This request is gone");
      }
      setDit(reponse(g, n, langue));
    } finally {
      setOccupe(false);
    }
  };

  const m = mots(n, langue);
  const { principal, second } = gestes(n, langue);
  const vivant = "pointer-events-auto disabled:opacity-60";
  if (dit)
    return (
      <span role="status" data-dit="" className="flex min-h-[32px] items-center gap-1.5 text-[13.5px] font-bold">
        <svg viewBox="0 0 24 24" fill="none" stroke="#56D6A4" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 shrink-0" aria-hidden="true">
          <path d="m5 12.5 4.5 4.5L19 7.5" />
        </svg>
        <span>
          {dit}
          {n.test && <span className="block text-[12px] font-semibold leading-tight text-white/70">{langue === "fr" ? "Carte de test : rien n’a été fait" : "Test card: nothing was done"}</span>}
        </span>
      </span>
    );
  return (
    <>
      {principal || n.genre === "bienvenue" ? (
        <button type="button" disabled={occupe} data-geste={principal ?? "active"} onClick={() => (principal ? void fais(principal) : onActive?.())} className={`${PLEIN} ${vivant}`}>
          <IconeNotif n={n} geste={principal} />
          {m.action}
        </button>
      ) : (
        <Link href={lienDe(n)} prefetch={false} onClick={() => (n.oeuvre && enVf(n) && setAnimeLang(n.oeuvre.id, "vf"), onSuivie())} data-geste="ouvre" className={`${PLEIN} ${vivant}`}>
          <IconeNotif n={n} />
          {m.action}
        </Link>
      )}
      {second && (
        <button type="button" disabled={occupe} data-geste={second.geste} onClick={() => void fais(second.geste)} aria-label={second.mot} className={`${DOUX} ${vivant}`}>
          <IconeNotif n={n} geste={second.geste} />
          {second.court ? (
            <>
              <span className="as-mot-long">{second.mot}</span>
              <span className="as-mot-court">{second.court}</span>
            </>
          ) : (
            second.mot
          )}
        </button>
      )}
      {rate && <span role="status" className="w-full text-[12.5px] font-semibold text-amber-300">{rate}</span>}
    </>
  );
}
