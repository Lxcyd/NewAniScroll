import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import { enleve, marqueLues, remets, type Ligne } from "@/lib/notifications/boite";
import { proposePush } from "@/lib/notifications/push";
import { lienDe } from "@/lib/notifications/textes";
import type { Langue, Notif } from "@/lib/notifications/types";
import { prefersReducedMotion, springTo } from "@/lib/mobile/spring";
import { useTitlePref } from "@/lib/prefs/titlePref";
import CarteNotif from "./CarteNotif";
import Glisse from "./Glisse";

/**
 * Les cartes, par jour ; celles d'un meme anime en pile, comme sur un telephone. Sert a la
 * cloche et a la page « Tout voir ».
 */
type Props = {
  lignes: Ligne[];
  /** Celles qu'on n'avait pas vues en ouvrant : elles restent en evidence le temps de lire. */
  neuves?: Set<string>;
  historique?: boolean;
  /** Au plus tant de piles (la cloche) ; le reste est dans « Tout voir ». */
  max?: number;
  onSuivie?: () => void;
  /** « Activer » de la carte d'accueil, sans compte : la connexion d'abord. */
  onActive?: () => void;
};
type Pile = { cle: string; l: Ligne[] };
type Jour = { nom: "aujourdhui" | "hier" | "semaine" | "avant"; piles: Pile[] };

const ANNULE_MS = 5000;

function parJour(lignes: Ligne[], date: (l: Ligne) => number, max: number): Jour[] {
  const minuit = new Date().setHours(0, 0, 0, 0);
  const jours: Jour[] = [];
  let n = 0;
  for (const l of lignes) {
    const d = date(l);
    const nom: Jour["nom"] = d >= minuit ? "aujourdhui" : d >= minuit - 86_400_000 ? "hier" : d >= minuit - 6 * 86_400_000 ? "semaine" : "avant";
    let j = jours.find((x) => x.nom === nom);
    const cle = l.n.oeuvre && !l.n.ami ? `o${l.n.oeuvre.id}` : l.n.cle;
    const pile = j?.piles.find((p) => p.cle === cle);
    if (pile) {
      pile.l.push(l);
      continue;
    }
    if (n >= max) continue;
    n++;
    if (!j) jours.push((j = { nom, piles: [] }));
    j.piles.push({ cle, l: [l] });
  }
  return jours;
}

export default function ListeNotifs({ lignes, neuves, historique, max = Infinity, onSuivie, onActive }: Props) {
  const { t, i18n } = useTranslation();
  const langue: Langue = i18n.language?.startsWith("fr") ? "fr" : "en";
  const pref = useTitlePref() === "en" ? "english" : "romaji";
  const tn = (k: string, o?: object) => String(t(`notifications.${k}`, o as any));
  const [ouvertes, setOuvertes] = useState<Set<string>>(() => new Set());
  const [annulable, setAnnulable] = useState<string[] | null>(null);
  const boite = useRef<HTMLDivElement>(null);

  const jours = useMemo(() => parJour(lignes, historique ? (l) => l.retire ?? l.n.creeLe : (l) => l.n.creeLe, max), [lignes, historique, max]);

  useEffect(() => {
    if (!annulable) return;
    const id = window.setTimeout(() => setAnnulable(null), ANNULE_MS);
    return () => window.clearTimeout(id);
  }, [annulable]);

  /* Une carte partie : les autres glissent a leur nouvelle place au lieu de sauter. */
  const places = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const neuf = new Map<string, number>();
    boite.current?.querySelectorAll<HTMLElement>("[data-ligne]").forEach((el) => {
      const cle = el.dataset.ligne!;
      const y = el.offsetTop;
      neuf.set(cle, y);
      const avant = places.current.get(cle);
      if (avant != null && Math.abs(avant - y) > 1 && !prefersReducedMotion()) void springTo(el, 0, { from: avant - y });
    });
    places.current = neuf;
  });

  const ote = (l: Ligne[]) => {
    const cles = l.map((x) => x.n.cle);
    enleve(cles);
    setAnnulable(cles);
  };
  const vue = (n: Notif): Notif => (neuves?.has(n.cle) ? { ...n, luLe: null } : n);

  const carte = (l: Ligne) => {
    const n = l.n;
    const dessin = <CarteNotif notif={vue(n)} langue={langue} pref={pref} />;
    const classe = "block w-full rounded-2xl text-left transition hover:brightness-110";
    if (n.genre === "bienvenue")
      return (
        <button type="button" className={classe} onClick={onActive ?? (() => proposePush())} data-accueil="">
          {dessin}
        </button>
      );
    return (
      <Link
        href={lienDe(n)}
        prefetch={false}
        className={classe}
        onClick={() => {
          marqueLues([n.cle]);
          onSuivie?.();
        }}
      >
        {dessin}
      </Link>
    );
  };

  if (historique)
    return (
      <div ref={boite} className="relative" data-historique="">
        {jours.map((j) => (
          <section key={j.nom} className="mb-4">
            <h2 className="px-1 pb-1.5 text-[13px] font-semibold text-white/50">{tn(j.nom)}</h2>
            <div className="divide-y divide-white/[0.06] overflow-hidden rounded-2xl bg-white/[0.05]">
              {j.piles.flatMap((p) => p.l).map((l) => (
                <div key={l.n.cle} data-ligne={l.n.cle} className="flex items-center gap-1 pr-2">
                  <Link href={lienDe(l.n)} prefetch={false} onClick={onSuivie} className="min-w-0 flex-1 transition hover:bg-white/[0.04]">
                    <CarteNotif notif={l.n} langue={langue} pref={pref} compacte />
                  </Link>
                  <button type="button" onClick={() => remets([l.n.cle])} className="min-h-[44px] shrink-0 rounded-lg px-2.5 text-[13px] font-semibold text-action transition hover:bg-white/10">
                    {tn("remettre")}
                  </button>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    );

  return (
    <div ref={boite} className="relative" data-liste="">
      {jours.map((j) => (
        <section key={j.nom} className="pb-2">
          <h2 className="px-1 pb-1.5 pt-1 text-[13px] font-semibold text-white/50">{tn(j.nom)}</h2>
          <div className="space-y-2">
            {j.piles.map((p) => {
              const cle = `${j.nom}:${p.cle}`;
              const pile = p.l.length > 1;
              if (!pile || ouvertes.has(cle))
                return (
                  <div key={cle} className="space-y-2">
                    {p.l.map((l) => (
                      <div key={l.n.cle} data-ligne={l.n.cle}>
                        <Glisse onEnleve={() => ote([l])} enlever={tn("enlever")}>{carte(l)}</Glisse>
                      </div>
                    ))}
                    {pile && (
                      <button type="button" onClick={() => setOuvertes((s) => new Set([...s].filter((x) => x !== cle)))} className="min-h-[36px] w-full rounded-xl text-[13px] font-semibold text-white/60 transition hover:text-white max-lg:min-h-[44px]">
                        {tn("reduire")}
                      </button>
                    )}
                  </div>
                );
              return (
                <div key={cle} data-ligne={p.l[0].n.cle} data-pile={p.l.length}>
                  <Glisse onEnleve={() => ote(p.l)} enlever={tn("enlever")}>
                    <button type="button" aria-expanded={false} onClick={() => setOuvertes((s) => new Set(s).add(cle))} className="relative block w-full pb-2.5 text-left transition hover:brightness-110">
                      {p.l.length > 2 && <span aria-hidden className="absolute inset-x-5 bottom-0 h-8 rounded-2xl bg-[#20212b]" />}
                      <span aria-hidden className="absolute inset-x-2.5 bottom-[5px] h-8 rounded-2xl bg-[#2b2d39]" />
                      <CarteNotif
                        notif={vue(p.l[0].n)}
                        langue={langue}
                        pref={pref}
                        actions={<span className="rounded-full bg-white px-3.5 py-1 text-[12.5px] font-bold text-[#14151c] [text-shadow:none]">{tn("pile", { count: p.l.length })}</span>}
                      />
                    </button>
                  </Glisse>
                </div>
              );
            })}
          </div>
        </section>
      ))}
      {annulable && (
        <div className="sticky bottom-2 z-20 mt-2 flex items-center justify-between gap-3 rounded-xl bg-[#2b2d39] py-1 pl-4 pr-1.5 text-[13.5px] shadow-xl ring-1 ring-white/10" role="status">
          {tn("enlevee", { count: annulable.length })}
          <button
            type="button"
            data-annule=""
            onClick={() => {
              remets(annulable);
              setAnnulable(null);
            }}
            className="min-h-[40px] rounded-lg px-3 font-semibold text-action transition hover:bg-white/10 max-lg:min-h-[44px]"
          >
            {tn("annuler")}
          </button>
        </div>
      )}
    </div>
  );
}
