import { useEffect, useRef, useState } from "react";
import { DEMANDE_EVENT, prendsDemande } from "@/lib/notifications/mene";
import { useTranslation } from "react-i18next";
import { isTouchUI } from "@/lib/mobile/useTouchUI";
import {
  FRIENDS_ERROR_EVENT,
  friendAction,
  stateWith,
  watchFriends,
  type FriendError,
  type FriendState,
} from "@/lib/friends/client";

/** Le dernier refus du serveur (cf. friendAction), affiché 4 s. */
export function useFriendError(): string | null {
  const { t } = useTranslation();
  const [why, setWhy] = useState<FriendError | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const on = (e: Event) => {
      setWhy((e as CustomEvent<FriendError>).detail);
      clearTimeout(timer);
      timer = setTimeout(() => setWhy(null), 4000);
    };
    window.addEventListener(FRIENDS_ERROR_EVENT, on);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(FRIENDS_ERROR_EVENT, on);
    };
  }, []);
  if (!why) return null;
  return t(why === "throttled" ? "profile.friends.errThrottled" : why === "full" ? "profile.friends.errFull" : "profile.friends.errFailed");
}

export function FriendErrorNote() {
  const msg = useFriendError();
  return msg ? (
    <p role="status" className="font-karla text-[12px] font-semibold text-amber-300/90">
      {msg}
    </p>
  ) : null;
}

/**
 * Le bouton d'ami sur le profil d'un autre (03/11/2026, Luc), à la place du
 * « Pour toi » du propriétaire. Absent pour un invité (pas de compte, pas
 * d'amis) et sur un profil sans compte AniScroll (pas de tag).
 *
 *   rien       → « Ajouter en ami »
 *   envoyée    → « Demande envoyée » (un clic l'annule)
 *   reçue      → « Accepter » et « Refuser »
 *   amis       → « Amis » (au survol : « Retirer », un clic le fait)
 *   bloqué     → « Débloquer »
 *
 * À côté (29/11/2026) : « Bloquer », discret, en deux clics.
 */
export default function FriendButton({ tag, recue }: { tag: string; /** Profil privé : seulement pour répondre à sa demande. */ recue?: boolean }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<FriendState | "none" | "self" | "guest" | null>(null);

  useEffect(() => {
    let alive = true;
    const load = () =>
      void stateWith(tag).then((s) => {
        if (alive) setState(s);
      });
    /* Relu au retour sur l'onglet du navigateur, sans sondage : ce bouton est
       sur CHAQUE profil visité, et un appel toutes les 30 s par visiteur
       connecté coûterait des invocations Vercel pour presque rien. */
    const stop = watchFriends(load, 0);
    return () => {
      alive = false;
      stop();
    };
  }, [tag]);

  /* Venu d'une alerte (lib/notifications/mene.ts) : on montre ou repondre. */
  const attend = state === "in";
  useEffect(() => {
    if (!attend) return;
    const montre = () => {
      const el = ref.current;
      if (!el || !prendsDemande()) return;
      const r = el.getBoundingClientRect();
      if (r.top < 80 || r.bottom > window.innerHeight - 110) el.scrollIntoView({ block: "center", behavior: "smooth" });
      const vif = "0 0 0 6px rgba(255,255,255,.28)";
      const eteint = "0 0 0 6px rgba(255,255,255,0)";
      el.querySelector("[data-reponds]")?.animate([{ boxShadow: eteint }, { boxShadow: vif, offset: 0.15 }, { boxShadow: vif, offset: 0.7 }, { boxShadow: eteint }], { duration: 2400, delay: 350, easing: "ease-in-out" });
    };
    montre();
    window.addEventListener(DEMANDE_EVENT, montre);
    return () => window.removeEventListener(DEMANDE_EVENT, montre);
  }, [attend]);

  if (!state || state === "self" || state === "guest" || (recue && state !== "in" && state !== "friend")) return null;
  return (
    <div ref={ref} className="flex flex-col items-start gap-1.5">
      <div className="flex items-center gap-2">
        <Buttons state={state} setState={setState} tag={tag} />
        {state !== "blocked" ? <BlockButton tag={tag} onState={setState} /> : null}
      </div>
      <FriendErrorNote />
    </div>
  );
}

function Buttons({
  state,
  setState,
  tag,
}: {
  state: FriendState | "none";
  setState: (s: FriendState | "none") => void;
  tag: string;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [armed, setArmed] = useState(false);
  /* La confirmation se désarme seule : au doigt, pointerleave suit chaque
     tap et l'annulait aussitôt — « Retirer » était impossible sur mobile. */
  useEffect(() => {
    if (!armed) return;
    const id = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(id);
  }, [armed]);

  /* OPTIMISTE (20/11/2026) : le bouton montre tout de suite l'etat attendu,
     le serveur corrige ensuite (une demande croisee devient « ami » d'un
     coup) ; un echec remet l'etat d'avant. `busy` empeche le double clic. */
  const run = async (action: "request" | "accept" | "remove" | "unblock") => {
    const prev = state;
    setBusy(true);
    setArmed(false);
    setState(action === "request" ? "out" : action === "accept" ? "friend" : "none");
    const next = await friendAction(tag, action);
    setState(next ?? prev);
    setBusy(false);
  };

  const base =
    "inline-flex items-center gap-2 rounded-full px-5 py-2.5 font-karla text-sm font-bold transition-[transform,background-color,color] disabled:opacity-60";
  const primary = `${base} bg-action text-white shadow-glow hover:scale-105`;
  const quiet = `${base} bg-white/[0.08] text-white/85 ring-1 ring-white/15 hover:bg-white/[0.14] hover:text-white`;

  if (state === "blocked")
    return (
      <button type="button" disabled={busy} onClick={() => run("unblock")} className={quiet}>
        <PersonIcon />
        {t("profile.friends.unblock")}
      </button>
    );

  if (state === "in")
    return (
      <div data-reponds="" className="flex items-center gap-2 rounded-full">
        <button type="button" disabled={busy} onClick={() => run("accept")} className={primary}>
          <PersonIcon plus />
          {t("profile.friends.acceptFrom")}
        </button>
        <button type="button" disabled={busy} onClick={() => run("remove")} className={quiet}>
          {t("profile.friends.decline")}
        </button>
      </div>
    );

  if (state === "out")
    return (
      <button
        type="button"
        disabled={busy}
        /* Au doigt, pas de survol pour annoncer « Annuler » : le premier appui le montre. */
        onClick={() => (isTouchUI() && !armed ? setArmed(true) : run("remove"))}
        className={`group ${quiet}`}
      >
        <PersonIcon />
        <span className={armed ? "hidden" : "[@media(hover:hover)]:group-hover:hidden"}>{t("profile.friends.sent")}</span>
        <span className={armed ? "" : "hidden [@media(hover:hover)]:group-hover:inline"}>{t("profile.friends.cancel")}</span>
      </button>
    );

  if (state === "friend")
    return (
      <button
        type="button"
        disabled={busy}
        onClick={() => (armed ? run("remove") : setArmed(true))}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") setArmed(false);
        }}
        className={quiet}
      >
        <PersonIcon check />
        {armed ? t("profile.friends.confirmRemove") : t("profile.friends.isFriend")}
      </button>
    );

  return (
    <button type="button" disabled={busy} onClick={() => run("request")} className={primary}>
      <PersonIcon plus />
      {t("profile.friends.request")}
    </button>
  );
}

/* Deux clics, comme « Retirer » : le premier arme, la confirmation retombe. */
function BlockButton({ tag, onState }: { tag: string; onState: (s: FriendState | "none") => void }) {
  const { t } = useTranslation();
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const id = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(id);
  }, [armed]);
  return (
    <button
      type="button"
      disabled={busy}
      aria-label={t("profile.friends.block")}
      title={t("profile.friends.block")}
      onClick={async () => {
        if (!armed) return setArmed(true);
        setBusy(true);
        const next = await friendAction(tag, "block");
        if (next) onState(next);
        setArmed(false);
        setBusy(false);
      }}
      className={`inline-flex h-10 items-center justify-center rounded-full font-karla text-[12px] font-bold ring-1 transition-colors disabled:opacity-60 ${
        armed
          ? "bg-action px-4 text-white ring-transparent"
          : "w-10 bg-white/[0.08] text-white/55 ring-white/15 hover:bg-white/[0.14] hover:text-white"
      }`}
    >
      {armed ? (
        t("profile.friends.confirmBlock")
      ) : (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="h-4 w-4">
          <circle cx="12" cy="12" r="9" />
          <path d="m5.6 5.6 12.8 12.8" />
        </svg>
      )}
    </button>
  );
}

function PersonIcon({ plus = false, check = false }: { plus?: boolean; check?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
      <circle cx="9" cy="8" r="4" />
      <path d="M2 21a7 7 0 0 1 14 0" />
      {plus ? <path d="M19 8v6M16 11h6" /> : null}
      {check ? <path d="m16 11 2 2 4-4" /> : null}
    </svg>
  );
}
