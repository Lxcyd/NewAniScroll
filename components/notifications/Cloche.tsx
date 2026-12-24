import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSession } from "next-auth/react";
import { useTranslation } from "react-i18next";
import Sheet from "@/components/mobile/Sheet";
import { useSwipeTabs } from "@/lib/mobile/useSwipeTabs";
import { enleve, marqueLues, remets, useBoite, type Ligne } from "@/lib/notifications/boite";
import { etatPush, proposePush, VEUT } from "@/lib/notifications/push";
import { familleDe, FILTRES, type Filtre } from "@/lib/notifications/types";
import { useNotifications } from "@/lib/notifications/useNotifications";
import ListeNotifs from "./ListeNotifs";

/**
 * LE MENU DES NOTIFICATIONS, UN SEUL (24/12/2026, Luc : « je veux garder un seul menu et pas
 * 36 000 ») : recues et historique au meme endroit, sans changer de page ni de hauteur.
 * Panneau du bas au doigt (`ClocheSheet`), panneau de droite sur PC (PanneauPC).
 */
const ONGLETS = ["recues", "historique"] as const;
type Onglet = (typeof ONGLETS)[number];
const ANNULE_MS = 5000;
/** La duree du depart, dans Glisse. */
const DEPART_MS = 180;

export type PropsCloche = { open: boolean; onClose: () => void; /** Allumer demande un compte. */ onAuth?: () => void; /** Une carte suivie ; d'office, le menu se ferme. */ onSuivie?: () => void; /** Sa croix, a cote du titre. */ pc?: boolean };

const rien = () => {};

export function useCloche({ open, onClose, onAuth, pc, onSuivie = pc ? rien : onClose }: PropsCloche): { entete: ReactNode; corps: ReactNode } {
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
  const [filtre, setFiltre] = useState<Filtre>("tout");
  const [filtres, setFiltres] = useState(false);

  useEffect(() => {
    if (!open) return;
    setOnglet("recues");
    setFiltre("tout");
    setFiltres(false);
    setNeuves(new Set());
    setAnnulable(null);
    setProposable(!!uid && ["eteint", "a-installer", "refuse"].includes(etatPush(uid)));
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

  const montrees = onglet === "recues" ? lignes : histoire;
  const nombres = useMemo(() => {
    const m = new Map<Filtre, number>([["tout", montrees.length]]);
    for (const l of montrees) m.set(familleDe(l.n.genre) as Filtre, (m.get(familleDe(l.n.genre) as Filtre) ?? 0) + 1);
    return m;
  }, [montrees]);
  /* La derniere d'une categorie est partie, ou l'autre onglet n'en a pas : tout. */
  const actif: Filtre = nombres.get(filtre) ? filtre : "tout";
  const affichees = useMemo(() => (actif === "tout" ? montrees : montrees.filter((l: Ligne) => familleDe(l.n.genre) === actif)), [montrees, actif]);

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
    if (!pc) onClose();
    if (uid) return proposePush();
    try {
      localStorage.setItem(VEUT, String(Date.now()));
    } catch {}
    onAuth?.();
  };

  const entete = (
    <div className="font-karla" data-entete="">
      <div className="flex min-h-[44px] items-center gap-2">
        <h2 className="min-w-0 flex-1 truncate font-outfit text-[28px] font-bold leading-tight">{tn("title")}</h2>
        {onglet === "recues" && affichees.length > 0 && (
          <button type="button" data-efface="" onClick={() => ote(affichees.map((l) => l.n.cle))} className="min-h-[36px] shrink-0 rounded-full bg-white/10 px-3.5 text-[13.5px] font-semibold text-white/85 transition hover:bg-white/15 hover:text-white max-lg:min-h-[44px]">
            {tn(`effacer.${actif}`)}
          </button>
        )}
        {pc && (
          <button type="button" data-ferme="" onClick={onClose} aria-label={tn("fermer")} title={tn("fermer")} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-white/70 transition hover:bg-white/10 hover:text-white">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="h-5 w-5" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        )}
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        {/* Deux cases egales : la pastille rose glisse d'une case, sans rien mesurer. */}
        <div className="relative grid grid-cols-2 rounded-full bg-white/[0.08] p-[3px]" role="tablist">
          <span aria-hidden className="absolute inset-y-[3px] left-[3px] w-[calc(50%-3px)] rounded-full bg-action shadow-[0_2px_10px_rgba(233,69,96,.45)] transition-transform duration-[420ms] ease-[cubic-bezier(.3,1.35,.45,1)]" style={{ transform: onglet === "historique" ? "translateX(100%)" : "none" }} />
          {ONGLETS.map((o) => (
            <button key={o} type="button" role="tab" aria-selected={onglet === o} data-onglet={o} onClick={() => setOnglet(o)} className={`relative min-h-[30px] rounded-full px-3.5 text-[13.5px] font-semibold transition-colors duration-200 after:absolute after:inset-x-0 after:-inset-y-2 max-lg:min-h-[34px] ${onglet === o ? "text-white" : "text-white/60 hover:text-white"}`}>
              {tn(o)}
            </button>
          ))}
        </div>
        {nombres.get("tout")! > 0 && (
          <button
            type="button"
            data-filtrer=""
            aria-expanded={filtres}
            onClick={() => setFiltres(!filtres)}
            className={`relative flex min-h-[36px] items-center gap-1.5 rounded-full px-3 text-[13.5px] font-semibold transition after:absolute after:inset-x-0 after:-inset-y-1 max-lg:min-h-[40px] ${actif !== "tout" ? "bg-action text-white" : "bg-white/10 text-white/85 hover:bg-white/15 hover:text-white"}`}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="h-4 w-4" aria-hidden="true">
              <path d="M4 7h16M7 12h10M10 17h4" />
            </svg>
            {tn(actif === "tout" ? "filtrer" : `filtre.${actif}`)}
          </button>
        )}
      </div>
      <div className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(.22,1,.36,1)] ${filtres && nombres.get("tout")! > 0 ? "grid-rows-[1fr]" : "invisible grid-rows-[0fr] opacity-0"}`}>
        <div className="min-h-0 overflow-hidden">
          <div className="-mx-1 flex flex-wrap gap-1.5 px-1 pt-2.5" role="group" aria-label={tn("filtrer")} data-filtres="">
            {(["tout", ...FILTRES] as Filtre[])
              .filter((f) => nombres.get(f))
              .map((f) => (
                <button key={f} type="button" data-filtre={f} aria-pressed={actif === f} onClick={() => setFiltre(f)} className={`flex min-h-[32px] items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold transition-colors max-lg:min-h-[40px] ${actif === f ? "bg-action text-white" : "bg-white/[0.08] text-white/75 hover:bg-white/15 hover:text-white"}`}>
                  {tn(`filtre.${f}`)}
                  <span className={`text-[12px] tabular-nums ${actif === f ? "text-white/85" : "text-white/45"}`}>{nombres.get(f)}</span>
                </button>
              ))}
          </div>
        </div>
      </div>
    </div>
  );

  const vide = montrees.length === 0;
  const corps = (
    <Corps onglet={onglet} setOnglet={setOnglet} filtre={actif}>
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
        <ListeNotifs key={actif} lignes={affichees} neuves={neuves} partent={partent} onEnleve={ote} onSuivie={onSuivie} onActive={active} />
      ) : (
        !vide && <ListeNotifs key={actif} historique lignes={affichees} prises={prises} onSuivie={onSuivie} />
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
function Corps({ onglet, setOnglet, filtre, children }: { onglet: Onglet; filtre: Filtre; setOnglet: (o: Onglet) => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useSwipeTabs(ref, ONGLETS, onglet, setOnglet);
  useEffect(() => {
    ref.current?.parentElement?.scrollTo(0, 0);
  }, [onglet, filtre]);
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
