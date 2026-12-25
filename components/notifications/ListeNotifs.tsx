import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { marqueLues, type Ligne } from "@/lib/notifications/boite";
import { viseeLa, VISE_EVENT } from "@/lib/notifications/cloche";
import { usePanneau } from "@/lib/notifications/panneau";
import { pageDe } from "@/lib/notifications/textes";
import type { Langue, Notif } from "@/lib/notifications/types";
import { rendsApres } from "@/lib/ui/priorite";
import { springTo, SPRINGS } from "@/lib/mobile/spring";
import { useTouchUI } from "@/lib/mobile/useTouchUI";
import { useTitlePref } from "@/lib/prefs/titlePref";
import BoutonsNotif from "./BoutonsNotif";
import CarteNotif, { depuis } from "./CarteNotif";
import Glisse from "./Glisse";

/** Les cartes de la cloche, par jour. Une carte = une chose. */
type Props = {
  lignes: Ligne[];
  ouvert: boolean;
  /** Sur PC, la liste est prete avant l'ouverture. */
  pc?: boolean;
  /** Celles qu'on n'avait pas vues en ouvrant : elles restent en evidence le temps de lire. */
  neuves?: Set<string>;
  /** En train de partir. */
  partent?: Set<string>;
  onEnleve?: (cles: string[], o: { partie?: boolean; repondue?: boolean }) => void;
  onSuivie: () => void;
  onActive?: () => void;
};
/** Le menu arrive : rien d'autre ne se fait pendant ce temps. */
export const OUVRE_MS = 480;
const PAS = 8;
/** De quoi remplir l'ecran (une carte fait 154 px avec son ecart). */
const premieres = () => Math.max(6, Math.ceil(window.innerHeight / 154));

type Jour = { nom: "aujourdhui" | "hier" | "semaine" | "avant"; lignes: Ligne[] };

function parJour(lignes: Ligne[]): Jour[] {
  const minuit = new Date().setHours(0, 0, 0, 0);
  const jours: Jour[] = [];
  for (const l of lignes) {
    const d = l.n.creeLe;
    const nom: Jour["nom"] = d >= minuit ? "aujourdhui" : d >= minuit - 86_400_000 ? "hier" : d >= minuit - 6 * 86_400_000 ? "semaine" : "avant";
    const j = jours.find((x) => x.nom === nom);
    if (j) j.lignes.push(l);
    else jours.push({ nom, lignes: [l] });
  }
  return jours;
}

/**
 * COMBIEN DE CARTES SONT DESSINEES (25/12/2026, Luc : « grosse acceleration »). Le premier ecran, puis
 * le reste par petits lots une fois le menu arrive : quarante d'un coup bloquaient un telephone
 * une demi-seconde. Une carte demandee par une alerte : toutes, tout de suite.
 */
function useCombien(total: number, ouvert: boolean, pc?: boolean) {
  const [combien, setCombien] = useState(premieres);
  const reste = combien < total;
  const depuisQuand = useRef(0);
  useEffect(() => {
    if (ouvert) depuisQuand.current = Date.now();
    if (!ouvert) return;
    const tout = () => setCombien(Infinity);
    if (viseeLa()) tout();
    window.addEventListener(VISE_EVENT, tout);
    return () => window.removeEventListener(VISE_EVENT, tout);
  }, [ouvert]);
  useEffect(() => {
    if (!reste || !(ouvert || pc)) return;
    const id = window.setTimeout(() => setCombien((c) => c + PAS), Math.max(40, ouvert ? depuisQuand.current + OUVRE_MS + 60 - Date.now() : 0));
    return () => window.clearTimeout(id);
  }, [reste, combien, ouvert, pc]);
  return combien;
}

export default function ListeNotifs({ lignes: toutes, ouvert, pc, neuves, partent, onEnleve, onSuivie, onActive }: Props) {
  const { t, i18n } = useTranslation();
  const langue: Langue = i18n.language?.startsWith("fr") ? "fr" : "en";
  const pref = useTitlePref() === "en" ? "english" : "romaji";
  const tn = (k: string) => String(t(`notifications.${k}`));
  const combien = useCombien(toutes.length, ouvert, pc);
  const lignes = useMemo(() => (combien < toutes.length ? toutes.slice(0, combien) : toutes), [toutes, combien]);
  const boite = useRef<HTMLDivElement>(null);
  const doigt = useTouchUI();
  const rang = useMemo(() => new Map(lignes.map((l, i) => [l.n.cle, i])), [lignes]);
  const jours = useMemo(() => parJour(lignes), [lignes]);

  useEffect(() => (ouvert && boite.current ? rendsApres(boite.current) : undefined), [ouvert]);

  /* Une carte partie : la suite glisse a sa nouvelle place au lieu de sauter. Seul `transform`
     bouge, donc fluide meme avec quarante cartes. */
  const { plein } = usePanneau();
  const enPlein = useRef(plein);
  const avantCombien = useRef(combien);
  const places = useRef(new Map<string, { x: number; y: number }>());
  useLayoutEffect(() => {
    const neuf = new Map<string, { x: number; y: number }>();
    // Passage en plein ecran : tout change de place, le panneau s'anime lui-meme.
    const deja = places.current.size > 0 && enPlein.current === plein && avantCombien.current === combien;
    enPlein.current = plein;
    avantCombien.current = combien;
    boite.current?.querySelectorAll<HTMLElement>("[data-place]").forEach((el) => {
      const cle = el.dataset.place!;
      const { offsetLeft: x, offsetTop: y } = el;
      neuf.set(cle, { x, y });
      if (!deja) return;
      const avant = places.current.get(cle);
      if (avant == null) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220 });
      else if (Math.abs(avant.x - x) > 1) el.animate([{ transform: `translate(${avant.x - x}px, ${avant.y - y}px)` }, { transform: "none" }], { duration: 320, easing: "cubic-bezier(.32,.72,0,1)" });
      else if (Math.abs(avant.y - y) > 1 && Math.abs(avant.y - y) < 1200) void springTo(el, 0, { from: avant.y - y, preset: SPRINGS.exit });
    });
    places.current = neuf;
  }, [jours, plein, combien]);

  /* Toujours le meme objet : une carte ne se redessine que si ELLE change. */
  const derniers = useRef({ onEnleve, onSuivie, onActive });
  derniers.current = { onEnleve, onSuivie, onActive };
  const faire = useRef<Faire>({
    enleve: (cle, o) => derniers.current.onEnleve?.([cle], o),
    suit: (cle) => {
      marqueLues([cle]);
      derniers.current.onSuivie();
    },
    active: () => derniers.current.onActive?.(),
  }).current;
  const titreJour = (j: Jour) => (
    <h3 data-place={`jour:${j.nom}`} className="px-1 pb-2 pt-1 text-[14px] font-semibold text-white/55">
      {tn(j.nom)}
    </h3>
  );

  return (
    <div ref={boite} className="relative isolate" data-liste="">
      {jours.map((j) => (
        <section key={j.nom} className="pb-3">
          {titreJour(j)}
          <div className="space-y-2.5" data-cartes="">
            {j.lignes.map(({ n }) => (
              <div key={n.cle} className="relative" data-place={n.cle} data-ligne={n.cle} data-ani={n.ami ? undefined : n.oeuvre?.id} style={{ ["--i" as any]: Math.min(8, rang.get(n.cle) ?? 8) }}>
                <Rangee n={n} neuve={!!neuves?.has(n.cle)} part={!!partent?.has(n.cle)} vite={(rang.get(n.cle) ?? 9) < 7} quand={n.creeLe ? depuis(n.creeLe, langue) : ""} langue={langue} pref={pref} doigt={doigt} enlever={tn("enlever")} faire={faire} />
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

type Faire = { enleve: (cle: string, o: { partie?: boolean; repondue?: boolean }) => void; suit: (cle: string) => void; active: () => void };
type PropsRangee = { n: Notif; neuve: boolean; part: boolean; vite: boolean; /** L'heure affichee : elle change, la carte aussi. */ quand: string; langue: Langue; pref: "english" | "romaji"; doigt: boolean; enlever: string; faire: Faire };

/** Marquee lue, elle garde l'air neuf le temps de lire : rien a redessiner. */
const pareille = (a: PropsRangee, b: PropsRangee) =>
  (Object.keys(a) as (keyof PropsRangee)[]).every((k) => k === "n" || k === "neuve" || a[k] === b[k]) &&
  (a.neuve || !a.n.luLe) === (b.neuve || !b.n.luLe) &&
  (a.n === b.n || [...new Set([...Object.keys(a.n), ...Object.keys(b.n)])].every((k) => k === "luLe" || (a.n as any)[k] === (b.n as any)[k]));

const Rangee = memo(function Rangee({ n, neuve, part, vite, langue, pref, doigt, enlever, faire }: PropsRangee) {
  const suit = () => faire.suit(n.cle);
  return (
    <Glisse onEnleve={(partie) => faire.enleve(n.cle, { partie })} enlever={enlever} part={part}>
      <CarteNotif
        notif={neuve ? { ...n, luLe: null } : n}
        langue={langue}
        pref={pref}
        croix={!doigt}
        vite={vite}
        {...(n.genre === "bienvenue" ? { onAppui: faire.active } : { lien: pageDe(n), onAppui: suit })}
        actions={<BoutonsNotif n={n} langue={langue} onSuivie={suit} onFini={() => faire.enleve(n.cle, { repondue: true })} onActive={faire.active} />}
      />
    </Glisse>
  );
}, pareille);
