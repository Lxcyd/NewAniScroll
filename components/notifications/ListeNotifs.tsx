import { useLayoutEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { marqueLues, type Ligne } from "@/lib/notifications/boite";
import { usePanneau } from "@/lib/notifications/panneau";
import { pageDe } from "@/lib/notifications/textes";
import type { Langue, Notif } from "@/lib/notifications/types";
import { springTo, SPRINGS } from "@/lib/mobile/spring";
import { useTouchUI } from "@/lib/mobile/useTouchUI";
import { useTitlePref } from "@/lib/prefs/titlePref";
import BoutonsNotif from "./BoutonsNotif";
import CarteNotif from "./CarteNotif";
import Glisse from "./Glisse";

/** Les cartes de la cloche, par jour. Une carte = une chose. */
type Props = {
  lignes: Ligne[];
  /** Celles qu'on n'avait pas vues en ouvrant : elles restent en evidence le temps de lire. */
  neuves?: Set<string>;
  /** En train de partir. */
  partent?: Set<string>;
  onEnleve?: (cles: string[], o: { partie?: boolean; repondue?: boolean }) => void;
  onSuivie: () => void;
  onActive?: () => void;
};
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

export default function ListeNotifs({ lignes, neuves, partent, onEnleve, onSuivie, onActive }: Props) {
  const { t, i18n } = useTranslation();
  const langue: Langue = i18n.language?.startsWith("fr") ? "fr" : "en";
  const pref = useTitlePref() === "en" ? "english" : "romaji";
  const tn = (k: string) => String(t(`notifications.${k}`));
  const boite = useRef<HTMLDivElement>(null);
  const doigt = useTouchUI();
  const rang = useMemo(() => new Map(lignes.map((l, i) => [l.n.cle, i])), [lignes]);
  const jours = useMemo(() => parJour(lignes), [lignes]);

  /* Une carte partie : la suite glisse a sa nouvelle place au lieu de sauter. Seul `transform`
     bouge, donc fluide meme avec quarante cartes. */
  const { plein } = usePanneau();
  const enPlein = useRef(plein);
  const places = useRef(new Map<string, { x: number; y: number }>());
  useLayoutEffect(() => {
    const neuf = new Map<string, { x: number; y: number }>();
    // Passage en plein ecran : tout change de place, le panneau s'anime lui-meme.
    const deja = places.current.size > 0 && enPlein.current === plein;
    enPlein.current = plein;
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
  }, [jours, plein]);

  const vue = (n: Notif): Notif => (neuves?.has(n.cle) ? { ...n, luLe: null } : n);
  const suit = (n: Notif) => () => {
    marqueLues([n.cle]);
    onSuivie();
  };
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
                <Glisse
                  onEnleve={(partie) => onEnleve?.([n.cle], { partie })}
                  enlever={tn("enlever")}
                  part={partent?.has(n.cle)}
                >
                  <CarteNotif
                    notif={vue(n)}
                    langue={langue}
                    pref={pref}
                    croix={!doigt}
                    vite={(rang.get(n.cle) ?? 9) < 7}
                    {...(n.genre === "bienvenue" ? { onAppui: onActive } : { lien: pageDe(n), onAppui: suit(n) })}
                    actions={<BoutonsNotif n={n} langue={langue} onSuivie={suit(n)} onFini={() => onEnleve?.([n.cle], { repondue: true })} onActive={onActive} />}
                  />
                </Glisse>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
