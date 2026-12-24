import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSession } from "next-auth/react";
import { useTranslation } from "react-i18next";
import Sheet from "@/components/mobile/Sheet";
import { useSwipeTabs } from "@/lib/mobile/useSwipeTabs";
import { enleve, marqueLues, remets, useBoite } from "@/lib/notifications/boite";
import { etatPush, proposePush, VEUT } from "@/lib/notifications/push";
import { useNotifications } from "@/lib/notifications/useNotifications";
import ListeNotifs from "./ListeNotifs";

/**
 * LE MENU DES NOTIFICATIONS, UN SEUL (24/12/2026, Luc : « je veux garder un seul menu et pas
 * 36 000 ») : recues et historique au meme endroit, sans changer de page ni de hauteur.
 * Panneau du bas au doigt (`ClocheSheet`), volet sous la cloche sur PC (NotificationBell).
 */
const ONGLETS = ["recues", "historique"] as const;
type Onglet = (typeof ONGLETS)[number];
const ANNULE_MS = 5000;
/** La duree du depart, dans Glisse. */
const DEPART_MS = 180;

export type PropsCloche = { open: boolean; onClose: () => void; /** Allumer demande un compte. */ onAuth?: () => void };

export function useCloche({ open, onClose, onAuth }: PropsCloche): { entete: ReactNode; corps: ReactNode } {
  const { t } = useTranslation();
  const tn = (k: string, o?: object) => String(t(`notifications.${k}`, o as any));
  const { lignes } = useNotifications();
  const tout = useBoite();
  const { data: session } = useSession();
  const uid: string | undefined = (session as any)?.user?.uid;
  const [onglet, setOnglet] = useState<Onglet>("recues");
  const [neuves, setNeuves] = useState<Set<string>>(() => new Set());
  const [partent, setPartent] = useState<Set<string>>(() => new Set());
  const [annulable, setAnnulable] = useState<string[] | null>(null);
  const [proposable, setProposable] = useState(false);

  useEffect(() => {
    if (!open) return;
    setOnglet("recues");
    setNeuves(new Set());
    setAnnulable(null);
    setProposable(!!uid && ["eteint", "a-installer"].includes(etatPush(uid)));
  }, [open, uid]);
  /* Vues ici = lues : la pastille s'eteint, mais les nouvelles restent en evidence. */
  useEffect(() => {
    if (!open) return;
    const l = lignes.filter((x) => !x.n.luLe).map((x) => x.n.cle);
    if (!l.length) return;
    setNeuves((s) => new Set([...s, ...l]));
    marqueLues(l);
  }, [open, lignes]);
  useEffect(() => {
    if (!annulable) return;
    const id = window.setTimeout(() => setAnnulable(null), ANNULE_MS);
    return () => window.clearTimeout(id);
  }, [annulable]);

  const histoire = useMemo(() => tout.filter((l) => l.retire && l.n.genre !== "bienvenue").sort((a, b) => b.retire! - a.retire!), [tout]);
  const prises = useMemo(() => new Set(lignes.flatMap((l) => (l.n.oeuvre && !l.n.ami ? [l.n.oeuvre.id] : []))), [lignes]);

  const ote = (cles: string[], o: { partie?: boolean; repondue?: boolean } = {}) => {
    const va = () => {
      enleve(cles);
      setPartent((s) => new Set([...s].filter((x) => !cles.includes(x))));
      if (!o.repondue) setAnnulable(cles);
    };
    if (o.partie) return va();
    setPartent((s) => new Set([...s, ...cles]));
    window.setTimeout(va, DEPART_MS);
  };
  const active = () => {
    onClose();
    if (uid) return proposePush();
    try {
      localStorage.setItem(VEUT, String(Date.now()));
    } catch {}
    onAuth?.();
  };

  const entete = (
    <div className="font-karla" data-entete="">
      <div className="flex min-h-[44px] items-center justify-between gap-3">
        <h2 className="font-outfit text-[28px] font-bold leading-tight">{tn("title")}</h2>
        {onglet === "recues" && lignes.length > 0 && (
          <button type="button" data-efface="" onClick={() => ote(lignes.map((l) => l.n.cle))} className="min-h-[36px] shrink-0 rounded-full bg-white/10 px-3.5 text-[13.5px] font-semibold text-white/85 transition hover:bg-white/15 hover:text-white max-lg:min-h-[44px]">
            {tn("toutEffacer")}
          </button>
        )}
      </div>
      <div className="mt-2.5 grid grid-cols-2 gap-1 rounded-xl bg-white/[0.07] p-1" role="tablist">
        {ONGLETS.map((o) => (
          <button key={o} type="button" role="tab" aria-selected={onglet === o} data-onglet={o} onClick={() => setOnglet(o)} className={`min-h-[36px] rounded-lg text-[14.5px] font-semibold transition-colors max-lg:min-h-[44px] ${onglet === o ? "bg-white/15 text-white" : "text-white/60 hover:text-white"}`}>
            {tn(o)}
          </button>
        ))}
      </div>
    </div>
  );

  const vide = (onglet === "recues" ? lignes : histoire).length === 0;
  const corps = (
    <Corps onglet={onglet} setOnglet={setOnglet}>
      {onglet === "recues" && proposable && !lignes.some((l) => l.n.genre === "bienvenue") && (
        <button type="button" onClick={active} data-activer="" className="mb-3 flex min-h-[48px] w-full items-center justify-between gap-3 rounded-2xl bg-white/[0.07] px-4 py-2.5 text-left text-[14px] font-semibold transition hover:bg-white/10">
          {t("settings.notif.push.eteint")}
          <span className="shrink-0 rounded-full bg-action px-3.5 py-1.5 text-[13px] font-bold">{t("settings.notif.push.activer")}</span>
        </button>
      )}
      {vide && (
        <div className="grid flex-1 place-items-center px-6 py-10 text-center text-[15px] text-white/55">
          <div>
            <svg viewBox="0 0 24 24" fill="currentColor" className="mx-auto mb-3 h-11 w-11 text-white/20" aria-hidden="true">
              <path d="M12 22c1.1 0 2-.9 2-2h-4c0 1.1.9 2 2 2zm6-6v-5c0-3.07-1.63-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.64 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z" />
            </svg>
            {tn(onglet === "recues" ? "empty" : "historiqueVide")}
          </div>
        </div>
      )}
      {onglet === "recues" ? (
        <ListeNotifs lignes={lignes} neuves={neuves} partent={partent} onEnleve={ote} onSuivie={onClose} onActive={active} />
      ) : (
        !vide && <ListeNotifs historique lignes={histoire} prises={prises} onSuivie={onClose} />
      )}
      {annulable && onglet === "recues" && (
        <div className="as-fade-in sticky bottom-2 z-20 mt-auto flex items-center justify-between gap-3 rounded-2xl bg-[#2b2d39] py-1 pl-4 pr-1.5 text-[14px] shadow-xl ring-1 ring-white/10" role="status">
          {tn("enlevee", { count: annulable.length })}
          <button
            type="button"
            data-annule=""
            onClick={() => {
              remets(annulable);
              setAnnulable(null);
            }}
            className="min-h-[44px] rounded-lg px-3 font-bold text-action transition hover:bg-white/10"
          >
            {tn("annuler")}
          </button>
        </div>
      )}
    </Corps>
  );
  return { entete, corps };
}

/** Monte avec le panneau : le geste d'onglet s'accroche a l'element present. */
function Corps({ onglet, setOnglet, children }: { onglet: Onglet; setOnglet: (o: Onglet) => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useSwipeTabs(ref, ONGLETS, onglet, setOnglet);
  useEffect(() => {
    ref.current?.parentElement?.scrollTo(0, 0);
  }, [onglet]);
  return (
    <div ref={ref} data-cloche={onglet} className="flex flex-1 shrink-0 flex-col px-4 pb-4 font-karla lg:px-3.5">
      {children}
    </div>
  );
}

export default function ClocheSheet(props: PropsCloche) {
  const { entete, corps } = useCloche(props);
  return (
    <Sheet open={props.open} onClose={props.onClose} title={entete} fill contentClassName="flex flex-col overflow-x-hidden">
      {corps}
    </Sheet>
  );
}
