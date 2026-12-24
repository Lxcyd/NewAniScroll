import Link from "next/link";
import type { ReactNode } from "react";
import FramedAvatar from "@/components/profile/FramedAvatar";
import { aTaille, couleurDe, fondDe, grandeAffiche } from "@/lib/notifications/style";
import { gros, mots, type PrefTitre } from "@/lib/notifications/textes";
import type { Langue, Notif, Oeuvre } from "@/lib/notifications/types";

/**
 * LA CARTE D'UNE NOTIFICATION : la banniere (de l'anime, ou du profil de l'ami) en fond,
 * l'affiche a gauche, l'info a droite (24/12/2026, Luc). Un seul composant pour la cloche,
 * l'alerte qui apparait et l'apercu des reglages.
 *
 * Avec `lien`, toute la carte mene a la page ; les `actions` (BoutonsNotif) sont posees
 * par-dessus. Sans, c'est un dessin. Le voile est assez dense pour que le texte reste lisible
 * sur une banniere blanche. Aucun flou en direct (docs/mobile).
 */
type Props = {
  notif: Notif;
  langue: Langue;
  pref?: PrefTitre;
  /** Les anciennes, deja lues : une ligne au lieu d'une carte. */
  compacte?: boolean;
  /** La banniere avance un peu, une fois : l'alerte qui vient d'arriver. */
  arrive?: boolean;
  /** Les vrais boutons, a la place de leur dessin. */
  actions?: ReactNode;
  lien?: string;
  onAppui?: () => void;
  maintenant?: number;
  className?: string;
};

/** 44 px au doigt : le vide autour du bouton compte. */
const BOUTON = "relative inline-flex min-h-[32px] items-center justify-center rounded-full px-3.5 text-[13px] font-bold [text-shadow:none] after:absolute after:-inset-x-1 after:-inset-y-1.5";
export const PLEIN = `${BOUTON} bg-white text-[#14151c]`;
export const DOUX = `${BOUTON} bg-white/20 text-white`;

export function depuis(ms: number, l: Langue, now = Date.now()): string {
  const min = Math.max(0, Math.round((now - ms) / 60_000));
  const fr = l === "fr";
  if (min < 1) return fr ? "à l’instant" : "now";
  if (min < 60) return `${min} min`;
  if (min < 1440) return `${Math.floor(min / 60)} h`;
  if (min < 10_080) return fr ? `${Math.floor(min / 1440)} j` : `${Math.floor(min / 1440)} d`;
  return new Intl.DateTimeFormat(fr ? "fr-FR" : "en-GB", { day: "numeric", month: "short" }).format(ms);
}

/* Une image qui ne vient pas du service de tailles se recharge a sa source, une fois. */
const secours = (url?: string | null) => (e: React.SyntheticEvent<HTMLImageElement>) => {
  const el = e.currentTarget;
  if (url && el.dataset.secours !== "1") {
    el.dataset.secours = "1";
    el.src = url;
  } else el.style.visibility = "hidden";
};

const Affiche = ({ o, l, h, className = "" }: { o?: Oeuvre; l: number; h: number; className?: string }) => (
  <span className={`block shrink-0 overflow-hidden rounded-[10px] bg-white/10 shadow-[0_6px_18px_rgba(0,0,0,.55)] ring-1 ring-white/15 ${className}`} style={{ width: l, height: h }}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {o?.affiche && <img src={aTaille(o.affiche, l * 3, h * 3)} alt="" width={l} height={h} loading="lazy" decoding="async" onError={secours(o.affiche)} className="h-full w-full object-cover" />}
  </span>
);

const Ami = ({ n, taille }: { n: Notif; taille: string }) => (
  <FramedAvatar src={n.ami!.avatar} frame={n.ami!.cadre} name={n.ami!.nom} sizeClass={taille} textClass="text-lg" px={128} />
);

function Visuel({ n }: { n: Notif }) {
  if (n.ami && !n.oeuvre)
    return (
      <span className="grid w-[84px] shrink-0 place-items-center">
        <Ami n={n} taille="h-16 w-16" />
      </span>
    );
  if (n.ami)
    return (
      <span className="relative shrink-0">
        <Affiche o={n.oeuvre} l={84} h={120} />
        <span className="absolute -bottom-1 -right-1 rounded-full shadow-[0_2px_8px_rgba(0,0,0,.6)]">
          <Ami n={n} taille="h-9 w-9" />
        </span>
      </span>
    );
  if (n.genre === "bienvenue")
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img src={n.oeuvre?.affiche ?? "/icon-192.png"} alt="" width={76} height={76} className="mt-1 h-[76px] w-[76px] shrink-0 self-start rounded-[18px] shadow-[0_6px_18px_rgba(0,0,0,.55)]" />
    );
  /* Plusieurs sorties, en eventail. Jamais la saison d'avant derriere sa suite (Luc). */
  const derriere = (n.autres ?? []).slice(n.oeuvre ? 0 : 1, n.oeuvre ? 2 : 3);
  if (!derriere.length) return <Affiche o={n.oeuvre} l={84} h={120} />;
  return (
    <span className="relative block h-[120px] shrink-0" style={{ width: 84 + derriere.length * 15 }}>
      {derriere.map((o, i) => (
        <span key={o.id} className="absolute bottom-0 left-0 block origin-bottom" style={{ transform: `translateX(${(i + 1) * 17}px) rotate(${(i + 1) * 5}deg) scale(${0.95 - i * 0.05})`, zIndex: 2 - i, filter: `brightness(${0.62 - i * 0.12})` }}>
          <Affiche o={o} l={84} h={120} />
        </span>
      ))}
      <span className="absolute left-0 top-0 z-[3] block">
        <Affiche o={n.oeuvre ?? n.autres?.[0]} l={84} h={120} />
      </span>
    </span>
  );
}

export default function CarteNotif({ notif: n, langue, pref, compacte, arrive, actions, lien, onAppui, maintenant, className = "" }: Props) {
  const m = mots(n, langue, pref);
  const titre = gros(n, langue, pref);
  const c = couleurDe(n.genre);
  const lu = !!n.luLe;
  const quand = n.creeLe ? depuis(n.creeLe, langue, maintenant) : null;

  if (compacte)
    return (
      <span className={`flex items-center gap-3 rounded-xl px-2.5 py-2 text-left ${className}`} data-carte="compacte">
        {n.ami && !n.oeuvre ? <Ami n={n} taille="h-9 w-9" /> : <Affiche o={n.oeuvre ?? n.autres?.[0]} l={36} h={50} className="!rounded-md !shadow-none" />}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13.5px] font-semibold text-white/85">{titre}</span>
          <span className="block truncate text-[12.5px] text-white/55">{m.phrase}</span>
        </span>
        {quand && <span className="shrink-0 text-[11.5px] tabular-nums text-white/45">{quand}</span>}
      </span>
    );

  const deLami = n.ami && !n.oeuvre ? n.ami : null;
  const fond = deLami ? deLami.fond : n.oeuvre?.banniere || n.autres?.find((o) => o.banniere)?.banniere;
  const affiche = grandeAffiche(n.oeuvre?.affiche || n.autres?.[0]?.affiche);
  const appui = !!(lien || onAppui);
  const partout = "absolute inset-0 z-[1] rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/70";
  return (
    <span
      data-carte={n.genre}
      className={`relative isolate block overflow-hidden rounded-2xl bg-[#16171f] text-left font-karla text-white ${appui ? "transition-[filter] [@media(hover:hover)]:hover:brightness-110" : ""} ${className}`}
      style={{ boxShadow: lu ? "inset 0 0 0 1px rgba(255,255,255,.09)" : `inset 0 0 0 1px ${c}59` }}
    >
      {/* Jamais une petite image etiree : la banniere a sa taille, sinon l'affiche sur le bord
          droit, a la sienne. */}
      {fond ? (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img src={fondDe(fond)} alt="" loading="lazy" decoding="async" onError={secours(fond)} className={`absolute inset-0 -z-20 h-full w-full object-cover ${lu ? "opacity-75" : ""} ${arrive ? "as-carte-avance" : ""}`} />
      ) : (
        affiche && (
          <span className={`absolute inset-y-0 right-0 -z-20 w-[52%] [mask-image:linear-gradient(90deg,transparent,#000_60%)] ${lu ? "opacity-75" : ""}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={aTaille(affiche, 460)} alt="" loading="lazy" decoding="async" onError={secours(affiche)} className="h-full w-full object-cover object-[50%_22%]" />
          </span>
        )
      )}
      {deLami && !fond && <span className="absolute inset-0 -z-20" style={{ background: `linear-gradient(100deg, #16171f 20%, ${deLami.teinte ?? "#1f7a5a"})` }} />}
      <span className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,rgba(12,13,18,.93)_0%,rgba(12,13,18,.82)_50%,rgba(12,13,18,.46)_100%)]" />
      {!lu && <span className="absolute inset-y-0 left-0 z-10 w-[3px]" style={{ background: c }} />}
      {lien ? (
        <Link href={lien} prefetch={false} onClick={onAppui} aria-label={`${titre}. ${m.phrase}`} data-ouvre="" className={partout} />
      ) : (
        onAppui && <button type="button" onClick={onAppui} aria-label={`${titre}. ${m.phrase}`} data-ouvre="" className={partout} />
      )}
      <span className={`flex gap-3.5 p-3 ${appui ? "pointer-events-none relative z-[2]" : ""}`}>
        <Visuel n={n} />
        <span className="flex min-w-0 flex-1 flex-col [text-shadow:0_1px_3px_rgba(0,0,0,.85)]">
          <span className="flex items-baseline gap-2">
            <span className="min-w-0 truncate text-[13px] font-bold" style={{ color: c }}>{m.etiquette}</span>
            {n.test && <span className="shrink-0 rounded bg-white/20 px-1.5 text-[10.5px] font-bold leading-[16px] text-white/90">Test</span>}
            {quand && <span className="ml-auto shrink-0 text-[12px] font-semibold tabular-nums text-white/85">{quand}</span>}
          </span>
          <span className="mt-0.5 line-clamp-2 font-outfit text-[17px] font-semibold leading-[1.2] [text-wrap:balance]">{titre}</span>
          <span className="mt-1 line-clamp-2 text-[13.5px] leading-[1.35] text-white/85">{m.phrase}</span>
          <span className="mt-auto flex flex-wrap items-center gap-2 pt-2.5">
            {actions ?? <span className={PLEIN}>{m.action}</span>}
          </span>
        </span>
      </span>
    </span>
  );
}
