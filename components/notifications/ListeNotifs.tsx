import { useLayoutEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import { marqueLues, remets, type Ligne } from "@/lib/notifications/boite";
import { pageDe } from "@/lib/notifications/textes";
import type { Langue, Notif } from "@/lib/notifications/types";
import { prefersReducedMotion, springTo, SPRINGS } from "@/lib/mobile/spring";
import { useTitlePref } from "@/lib/prefs/titlePref";
import BoutonsNotif from "./BoutonsNotif";
import CarteNotif from "./CarteNotif";
import Glisse from "./Glisse";

/** Les cartes par jour : celles de la cloche, ou l'historique. Une carte = une chose. */
type Props = {
  lignes: Ligne[];
  /** Celles qu'on n'avait pas vues en ouvrant : elles restent en evidence le temps de lire. */
  neuves?: Set<string>;
  historique?: boolean;
  /** Historique : les animes qui ont deja une carte dans la cloche. */
  prises?: Set<number>;
  /** En train de partir. */
  partent?: Set<string>;
  onEnleve?: (cles: string[], o: { partie?: boolean; repondue?: boolean }) => void;
  onSuivie: () => void;
  onActive?: () => void;
};
type Jour = { nom: "aujourdhui" | "hier" | "semaine" | "avant"; lignes: Ligne[] };

function parJour(lignes: Ligne[], date: (l: Ligne) => number): Jour[] {
  const minuit = new Date().setHours(0, 0, 0, 0);
  const jours: Jour[] = [];
  for (const l of lignes) {
    const d = date(l);
    const nom: Jour["nom"] = d >= minuit ? "aujourdhui" : d >= minuit - 86_400_000 ? "hier" : d >= minuit - 6 * 86_400_000 ? "semaine" : "avant";
    const j = jours.find((x) => x.nom === nom);
    if (j) j.lignes.push(l);
    else jours.push({ nom, lignes: [l] });
  }
  return jours;
}

export default function ListeNotifs({ lignes, neuves, historique, prises, partent, onEnleve, onSuivie, onActive }: Props) {
  const { t, i18n } = useTranslation();
  const langue: Langue = i18n.language?.startsWith("fr") ? "fr" : "en";
  const pref = useTitlePref() === "en" ? "english" : "romaji";
  const tn = (k: string) => String(t(`notifications.${k}`));
  const boite = useRef<HTMLDivElement>(null);
  const jours = useMemo(() => parJour(lignes, historique ? (l) => l.retire ?? l.n.creeLe : (l) => l.n.creeLe), [lignes, historique]);

  /* Une carte partie : la suite glisse a sa nouvelle place au lieu de sauter. Seul `transform`
     bouge, donc fluide meme avec quarante cartes. */
  const places = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const neuf = new Map<string, number>();
    const deja = places.current.size > 0 && !prefersReducedMotion();
    boite.current?.querySelectorAll<HTMLElement>("[data-place]").forEach((el) => {
      const cle = el.dataset.place!;
      const y = el.offsetTop;
      neuf.set(cle, y);
      if (!deja) return;
      const avant = places.current.get(cle);
      if (avant == null) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220 });
      else if (Math.abs(avant - y) > 1 && Math.abs(avant - y) < 1200) void springTo(el, 0, { from: avant - y, preset: SPRINGS.exit });
    });
    places.current = neuf;
  }, [jours]);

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

  if (historique)
    return (
      <div ref={boite} className="relative" data-historique="">
        {jours.map((j) => (
          <section key={j.nom} className="pb-4">
            {titreJour(j)}
            <div className="overflow-hidden rounded-2xl bg-white/[0.05]">
              {j.lignes.map((l) => (
                <div key={l.n.cle} data-place={l.n.cle} data-ligne={l.n.cle} className="flex items-center gap-1 border-b border-white/[0.06] pr-2 last:border-0">
                  <Link href={pageDe(l.n)} prefetch={false} onClick={onSuivie} className="min-w-0 flex-1 transition [@media(hover:hover)]:hover:bg-white/[0.04]">
                    <CarteNotif notif={l.n} langue={langue} pref={pref} compacte />
                  </Link>
                  {/* Remplacee par une plus recente : la remettre ferait deux cartes. */}
                  {!(l.n.oeuvre && !l.n.ami && prises?.has(l.n.oeuvre.id)) && (
                    <button type="button" data-remet="" onClick={() => remets([l.n.cle])} className="min-h-[44px] shrink-0 rounded-lg px-2.5 text-[13px] font-semibold text-action transition hover:bg-white/10">
                      {tn("remettre")}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        ))}
        <p className="pb-2 text-center text-[12.5px] text-white/45">{tn("historiqueNote")}</p>
      </div>
    );

  return (
    <div ref={boite} className="relative" data-liste="">
      {jours.map((j) => (
        <section key={j.nom} className="pb-3">
          {titreJour(j)}
          <div className="space-y-2.5">
            {j.lignes.map(({ n }) => (
              <div key={n.cle} data-place={n.cle} data-ligne={n.cle}>
                <Glisse onEnleve={(partie) => onEnleve?.([n.cle], { partie })} enlever={tn("enlever")} part={partent?.has(n.cle)}>
                  <CarteNotif
                    notif={vue(n)}
                    langue={langue}
                    pref={pref}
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
