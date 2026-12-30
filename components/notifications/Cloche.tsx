import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSession } from "next-auth/react";
import { useTranslation } from "react-i18next";
import Sheet from "@/components/mobile/Sheet";
import { CLOSE_BTN, X_ICON } from "@/components/fiche/closeButton";
import { enleve, marqueLues, rafraichis, remets, type Ligne, usePret } from "@/lib/notifications/boite";
import { CartesGrises } from "./Attente";
import { prendsVisee, vise, VISE_EVENT } from "@/lib/notifications/cloche";
import { proposePush, VEUT } from "@/lib/notifications/push";
import { COULEURS } from "@/lib/notifications/style";
import { familleDe, FILTRES, type Filtre } from "@/lib/notifications/types";
import { notify } from "@/lib/notifications/noticeStore";
import { useNotifications } from "@/lib/notifications/useNotifications";
import BoutonPlein from "./BoutonPlein";
import ListeNotifs, { OUVRE_MS } from "./ListeNotifs";

/**
 * LE MENU DES NOTIFICATIONS, UN SEUL (24/12/2026, Luc : « je veux garder un seul menu et pas
 * 36 000 »). Comme sur un telephone (25/12/2026) : supprimee, une notification l'est, sans
 * historique ; la notice du site permet de revenir en arriere pendant 5 s.
 * Panneau du bas au doigt (`ClocheSheet`), panneau de droite sur PC (PanneauPC).
 */
/** Ce que « Annuler » remet : tout ce qui est parti depuis que la notice est affichee. */
let annulables: string[] = [];
/** La duree du depart, dans Glisse. */
const DEPART_MS = 180;

export type PropsCloche = { open: boolean; onClose: () => void; /** Allumer demande un compte. */ onAuth?: () => void; /** Une carte suivie ; d'office, le menu se ferme. */ onSuivie?: () => void; /** Sa croix, a cote du titre. */ pc?: boolean };

const rien = () => {};

export function useCloche({ open, onClose, onAuth, pc, onSuivie = pc ? rien : onClose }: PropsCloche): { entete: ReactNode; corps: ReactNode } {
  const { t } = useTranslation();
  const tn = (k: string, o?: object) => String(t(`notifications.${k}`, o as any));
  const { lignes } = useNotifications();
  const { data: session } = useSession();
  const uid: string | undefined = (session as any)?.user?.uid;
  const [neuves, setNeuves] = useState<Set<string>>(() => new Set());
  const [partent, setPartent] = useState<Set<string>>(() => new Set());
  const [filtre, setFiltre] = useState<Filtre>("tout");
  const [filtres, setFiltres] = useState(false);

  useEffect(() => {
    if (!open) return;
    rafraichis(10_000);
    setFiltre("tout");
    setFiltres(false);
    setNeuves(new Set());
  }, [open]);
  /* Vues ici = lues : la pastille s'eteint, mais les nouvelles restent en evidence. */
  useEffect(() => {
    if (!open) return;
    const l = lignes.filter((x) => !x.n.luLe).map((x) => x.n.cle);
    if (!l.length) return;
    // Une fois le menu arrive : rien ne travaille pendant qu'il glisse. Ferme avant : aussitot.
    let fait = false;
    const marque = () => {
      if (fait) return;
      fait = true;
      window.clearTimeout(id);
      setNeuves((s) => new Set([...s, ...l]));
      marqueLues(l);
    };
    const id = window.setTimeout(marque, OUVRE_MS);
    return marque;
  }, [open, lignes]);
  const montrees = lignes;
  const nombres = useMemo(() => {
    const m = new Map<Filtre, number>([["tout", montrees.length]]);
    for (const l of montrees) m.set(familleDe(l.n.genre) as Filtre, (m.get(familleDe(l.n.genre) as Filtre) ?? 0) + 1);
    return m;
  }, [montrees]);
  /* La derniere d'une categorie est partie : tout. */
  const actif: Filtre = nombres.get(filtre) ? filtre : "tout";
  const affichees = useMemo(() => (actif === "tout" ? montrees : montrees.filter((l: Ligne) => familleDe(l.n.genre) === actif)), [montrees, actif]);

  const ote = (cles: string[], o: { partie?: boolean; repondue?: boolean } = {}) => {
    const va = () => {
      enleve(cles);
      setPartent((s) => new Set([...s].filter((x) => !cles.includes(x))));
      if (!o.repondue) annonce(cles);
    };
    if (o.partie) return va();
    setPartent((s) => new Set([...s, ...cles]));
    window.setTimeout(va, DEPART_MS);
  };
  const annonce = (cles: string[]) => {
    annulables = [...annulables, ...cles];
    notify(tn("enlevee", { count: annulables.length }), {
      id: "notif-supprimee",
      action: { label: tn("annuler"), onClick: () => remets(annulables) },
      onDismiss: () => (annulables = []),
    });
  };
  const active = () => {
    if (!pc) onClose();
    if (uid) return proposePush();
    try {
      localStorage.setItem(VEUT, String(Date.now()));
    } catch {}
    onAuth?.();
  };

  const vide = montrees.length === 0;
  const pret = usePret();
  /* Sans reponse (pas de reseau) : on n'attend pas toujours. */
  const [las, setLas] = useState(false);
  useEffect(() => {
    if (!open || !vide || pret) return setLas(false);
    const id = window.setTimeout(() => setLas(true), 8000);
    return () => window.clearTimeout(id);
  }, [open, vide, pret]);
  const attend = vide && !pret && !las;
  const entete = (
    <div className="font-karla" data-entete="">
      <div className="flex min-h-[44px] items-center gap-2">
        <h2 className="min-w-0 flex-1 truncate font-outfit text-[28px] font-bold leading-tight">{tn("title")}</h2>
        {pc && <BoutonPlein />}
        {pc && (
          <button type="button" data-ferme="" onClick={onClose} aria-label={tn("fermer")} title={tn("fermer")} className={`${CLOSE_BTN} shrink-0`}>
            {X_ICON}
          </button>
        )}
      </div>
      <div className={`mt-2 flex items-center justify-between gap-2${attend ? " min-h-[36px] max-lg:min-h-[40px]" : ""}`}>
        {nombres.get("tout")! > 0 && (
          <button
            type="button"
            data-filtrer=""
            aria-expanded={filtres}
            onClick={() => setFiltres(!filtres)}
            className={`as-vif relative flex min-h-[36px] items-center gap-1.5 rounded-full px-3 text-[13.5px] font-semibold after:absolute after:inset-x-0 after:-inset-y-1 max-lg:min-h-[40px] ${actif !== "tout" ? "text-[#14151c]" : "bg-white/10 text-white/85"}`}
            style={actif !== "tout" ? { background: COULEURS[actif] } : undefined}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="h-4 w-4" aria-hidden="true">
              <path d="M4 7h16M7 12h10M10 17h4" />
            </svg>
            {tn(actif === "tout" ? "filtrer" : `filtre.${actif}`)}
          </button>
        )}
        {affichees.length > 0 && (
          <button type="button" data-efface="" onClick={() => ote(affichees.map((l) => l.n.cle))} className="as-vif relative ml-auto min-h-[36px] shrink-0 rounded-full bg-white/10 px-3.5 text-[13.5px] font-semibold text-white/85 after:absolute after:inset-x-0 after:-inset-y-1 max-lg:min-h-[40px]">
            {tn(`effacer.${actif}`)}
          </button>
        )}
      </div>
      <div className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(.22,1,.36,1)] ${filtres && nombres.get("tout")! > 0 ? "grid-rows-[1fr]" : "invisible grid-rows-[0fr] opacity-0"}`}>
        <div className="min-h-0 overflow-hidden">
          <div className="-mx-1 flex flex-wrap gap-1.5 px-1 pt-2.5" role="group" aria-label={tn("filtrer")} data-filtres="" data-la={filtres || undefined}>
            {(["tout", ...FILTRES] as Filtre[])
              .filter((f) => nombres.get(f))
              .map((f, i) => {
                const c = f === "tout" ? "#ffffff" : COULEURS[f];
                const pris = actif === f;
                return (
                  <button
                    key={f}
                    type="button"
                    data-filtre={f}
                    aria-pressed={pris}
                    onClick={() => setFiltre(f)}
                    className="as-filtre flex min-h-[32px] items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold max-lg:min-h-[40px]"
                    style={{ ["--c" as any]: c, ["--i" as any]: i }}
                  >
                    {tn(`filtre.${f}`)}
                    <span className="text-[12px] tabular-nums opacity-65">{nombres.get(f)}</span>
                  </button>
                );
              })}
          </div>
        </div>
      </div>
    </div>
  );

  const corps = (
    <Corps filtre={actif} open={open} pc={pc} tout={() => setFiltre("tout")}>
      {attend && <CartesGrises />}
      {vide && !attend && (
        <div className="grid flex-1 place-items-center px-6 py-10 text-center text-[15px] text-white/55">
          <div>
            <svg viewBox="0 0 24 24" fill="currentColor" className="mx-auto mb-3 h-11 w-11 text-white/20" aria-hidden="true">
              <path d="M12 22c1.1 0 2-.9 2-2h-4c0 1.1.9 2 2 2zm6-6v-5c0-3.07-1.63-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.64 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z" />
            </svg>
            {tn("empty")}
          </div>
        </div>
      )}
      <ListeNotifs key={actif} ouvert={open} pc={pc} lignes={affichees} neuves={neuves} partent={partent} onEnleve={ote} onSuivie={onSuivie} onActive={active} />
    </Corps>
  );
  return { entete, corps };
}

function Corps({ filtre, children, open, pc, tout }: { filtre: Filtre; children: ReactNode; open: boolean; pc?: boolean; tout: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.parentElement?.scrollTo(0, 0);
  }, [filtre]);
  /* L'appui sur une alerte (ouvreSur) : on descend jusqu'a sa carte. */
  const montreTout = useRef(tout);
  montreTout.current = tout;
  useEffect(() => {
    if (!open) return;
    // Le menu du telephone reste dessine : il se rouvre en haut.
    if (!pc) ref.current?.parentElement?.scrollTo(0, 0);
    let arrete = () => {};
    const va = (e?: Event) => {
      const cle = prendsVisee();
      if (!cle || !ref.current) return;
      montreTout.current();
      arrete();
      arrete = vise(ref.current, cle, !e);
    };
    va();
    window.addEventListener(VISE_EVENT, va);
    return () => {
      arrete();
      window.removeEventListener(VISE_EVENT, va);
    };
  }, [open, pc]);
  return (
    <div ref={ref} data-cloche="" className="as-plein-large flex flex-1 shrink-0 flex-col px-4 pb-4 font-karla lg:px-3.5">
      {children}
    </div>
  );
}

/** `garde` : dessine d'avance, cache (BarreOnglets). */
export default function ClocheSheet({ garde, deja, ...props }: PropsCloche & { garde?: boolean; deja?: number | null }) {
  const { entete, corps } = useCloche(props);
  return (
    <Sheet open={props.open} onClose={props.onClose} title={entete} fill anime garde={garde} deja={deja} contentClassName="flex flex-col overflow-x-hidden">
      {corps}
    </Sheet>
  );
}
