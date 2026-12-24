import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { marqueLues, remets, type Ligne } from "@/lib/notifications/boite";
import { gros, pageDe } from "@/lib/notifications/textes";
import type { Langue, Notif } from "@/lib/notifications/types";
import { prefersReducedMotion, springTo, SPRINGS } from "@/lib/mobile/spring";
import { useTouchUI } from "@/lib/mobile/useTouchUI";
import { useTitlePref } from "@/lib/prefs/titlePref";
import BoutonsNotif from "./BoutonsNotif";
import CarteNotif, { DOUX } from "./CarteNotif";
import Glisse from "./Glisse";
import SceneCarte, { REPLI_MS } from "./SceneCarte";
import { useDeplie } from "./useDeplie";

/** Les cartes par jour : celles de la cloche, ou l'historique, les memes. Une carte = une chose. */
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
  const doigt = useTouchUI();
  const { ouverte, ferme, gestes } = useDeplie(!historique);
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

  /* Une carte se deplie ou se replie : les places changent sans que rien ne soit parti. */
  useEffect(() => {
    const id = window.setTimeout(() => {
      boite.current?.querySelectorAll<HTMLElement>("[data-place]").forEach((el) => places.current.set(el.dataset.place!, el.offsetTop));
    }, REPLI_MS + 40);
    return () => window.clearTimeout(id);
  }, [ouverte]);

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

  /** L'anime d'une carte : l'apercu au doigt, la bande-annonce sur PC. */
  const anime = (n: Notif) => (n.oeuvre && !n.ami && n.genre !== "bienvenue" ? n.oeuvre : null);

  if (historique)
    return (
      <div ref={boite} className="relative" data-historique="">
        {jours.map((j) => (
          <section key={j.nom} className="pb-3">
            {titreJour(j)}
            <div className="space-y-2.5">
              {j.lignes.map(({ n }) => (
                <div key={n.cle} data-place={n.cle} data-ligne={n.cle}>
                  <CarteNotif
                    notif={n}
                    langue={langue}
                    pref={pref}
                    apercu={doigt && !!anime(n)}
                    lien={pageDe(n)}
                    onAppui={onSuivie}
                    actions={
                      /* Remplacee par une plus recente : la remettre ferait deux cartes. */
                      n.oeuvre && !n.ami && prises?.has(n.oeuvre.id) ? null : (
                        <button type="button" data-remet="" onClick={() => remets([n.cle])} className={`${DOUX} pointer-events-auto transition hover:bg-white/30 active:scale-[.97]`}>
                          {tn("remettre")}
                        </button>
                      )
                    }
                  />
                </div>
              ))}
            </div>
          </section>
        ))}
        <p className="pb-2 text-center text-[12.5px] text-white/45">{tn("historiqueNote")}</p>
      </div>
    );

  return (
    <div ref={boite} className="relative" data-liste="" {...gestes}>
      {jours.map((j) => (
        <section key={j.nom} className="pb-3">
          {titreJour(j)}
          <div className="space-y-2.5">
            {j.lignes.map(({ n }) => (
              <div key={n.cle} data-place={n.cle} data-ligne={n.cle} data-deplie={anime(n)?.id}>
                <Glisse
                  onEnleve={(partie) => {
                    if (ouverte?.cle === n.cle) ferme();
                    onEnleve?.([n.cle], { partie });
                  }}
                  enlever={tn("enlever")}
                  part={partent?.has(n.cle)}
                >
                  <CarteNotif
                    notif={vue(n)}
                    langue={langue}
                    pref={pref}
                    croix={!doigt}
                    apercu={doigt && !!anime(n)}
                    scene={!doigt && anime(n) && <SceneCarte trailer={ouverte?.cle === n.cle ? ouverte.trailer : null} image={n.oeuvre!.banniere ?? n.oeuvre!.affiche} titre={gros(n, langue, pref)} />}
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
