import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import FramedAvatar from "@/components/profile/FramedAvatar";
import { afficheDe, aTaille, couleurDe, fondDe, grandeAffiche } from "@/lib/notifications/style";
import { gestes, gros, mots, type PrefTitre } from "@/lib/notifications/textes";
import type { Langue, Notif, Oeuvre } from "@/lib/notifications/types";
import IconeNotif from "./IconeNotif";

/**
 * LA CARTE D'UNE NOTIFICATION : la banniere (de l'anime, ou du profil de l'ami) en fond,
 * l'affiche a gauche, l'info a droite (24/12/2026, Luc). Un seul composant pour la cloche et
 * l'apercu des reglages. Non lue : son contour prend la couleur du genre, rien de plus
 * (25/12/2026, Luc : pas de barre a gauche, un essai a l'air d'une vraie).
 *
 * Avec `lien`, toute la carte mene a la page ; les `actions` (BoutonsNotif) sont posees
 * par-dessus. Sans, c'est un dessin. Aucun flou en direct (docs/mobile).
 *
 * L'IMAGE EST ASSOMBRIE PAR UN MASQUE, pas par un voile pose dessus, et le lisere passe
 * PAR-DESSUS (24/12/2026, Luc : « des petites lignes blanches » dans les coins). Dans l'arrondi,
 * chaque couche est lissee a part : sous un voile, la banniere claire depassait d'un filet.
 */
type Props = {
  notif: Notif;
  langue: Langue;
  pref?: PrefTitre;
  /** Une autre phrase (l'exemple de la fenetre d'activation). */
  phrase?: string;
  /** Une croix viendra en haut a droite : lui laisser la place. */
  croix?: boolean;
  /** Les vrais boutons, a la place de leur dessin. */
  actions?: ReactNode;
  lien?: string;
  onAppui?: () => void;
  maintenant?: number;
  /** Dans le premier ecran : ses images partent tout de suite. */
  vite?: boolean;
  className?: string;
};

/** TOUTES LES CARTES ONT LA MEME HAUTEUR (26/12/2026, Luc) : de quoi tenir un titre et une phrase de deux
    lignes, et les boutons. Les formes grises (Attente) ont les memes cotes. */
const AFFICHE = { l: 98, h: 140 };

/** Rose et gris, une icone, un leger grossissement au survol (`.as-vif`) : ni lueur ni rebond
    (29/12/2026, Luc). 44 px au doigt : le vide autour du bouton compte. */
const BOUTON = "relative inline-flex min-h-[32px] whitespace-nowrap items-center justify-center gap-1.5 rounded-full px-3.5 text-[13px] font-bold [text-shadow:none] after:absolute after:-inset-x-1 after:-inset-y-1.5";
export const PLEIN = `as-vif ${BOUTON} bg-action text-white`;
export const DOUX = `as-vif ${BOUTON} bg-[#33353f] text-white`;

export function depuis(ms: number, l: Langue, now = Date.now()): string {
  const min = Math.max(0, Math.round((now - ms) / 60_000));
  const fr = l === "fr";
  if (min < 1) return fr ? "à l’instant" : "now";
  if (min < 60) return `${min} min`;
  if (min < 1440) return `${Math.floor(min / 60)} h`;
  if (min < 10_080) return fr ? `${Math.floor(min / 1440)} j` : `${Math.floor(min / 1440)} d`;
  return new Intl.DateTimeFormat(fr ? "fr-FR" : "en-GB", { day: "numeric", month: "short" }).format(ms);
}

const la = (el: HTMLImageElement | null) => {
  if (el?.complete && el.naturalWidth) el.dataset.la = "";
};
/** Une image qui arrive en fondu sur la couleur qui tient sa place (`.as-photo`). Introuvable,
    elle se recharge a sa source, une fois. */
export function Photo({ source, vite, ...p }: { source?: string | null; vite?: boolean; src?: string; srcSet?: string; width?: number; height?: number; className: string; style?: CSSProperties }) {
  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      {...p}
      ref={la}
      alt=""
      loading={vite ? "eager" : "lazy"}
      {...(vite ? { fetchpriority: "high" } : {})}
      decoding="async"
      draggable={false}
      onLoad={(e) => la(e.currentTarget)}
      onError={(e) => {
        const el = e.currentTarget;
        if (!source || el.dataset.secours) return void (el.style.visibility = "hidden");
        el.dataset.secours = "1";
        el.removeAttribute("srcset");
        el.src = source;
      }}
      className={`as-photo ${p.className}`}
    />
  );
}

const Affiche = ({ o, l, h, vite, className = "" }: { o?: Oeuvre; l: number; h: number; vite?: boolean; className?: string }) => (
  <span className={`block shrink-0 overflow-hidden rounded-[10px] bg-[#23252f] shadow-[0_0_0_1px_rgba(255,255,255,.14),0_6px_18px_rgba(0,0,0,.55)] ${className}`} style={{ width: l, height: h }}>
    {o?.affiche && <Photo {...afficheDe(o.affiche, l, h)} source={o.affiche} vite={vite} width={l} height={h} className="h-full w-full object-cover" />}
  </span>
);

const Ami = ({ n, taille }: { n: Notif; taille: string }) => (
  <FramedAvatar src={n.ami!.avatar} frame={n.ami!.cadre} name={n.ami!.nom} sizeClass={taille} textClass="text-lg" px={128} />
);

export function Visuel({ n, vite }: { n: Notif; vite?: boolean }) {
  if (n.ami && !n.oeuvre)
    return (
      <span className="grid w-[98px] shrink-0 place-items-center">
        <Ami n={n} taille="h-20 w-20" />
      </span>
    );
  if (n.ami)
    return (
      <span className="relative shrink-0">
        <Affiche o={n.oeuvre} {...AFFICHE} vite={vite} />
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
  if (!derriere.length) return <Affiche o={n.oeuvre} {...AFFICHE} vite={vite} />;
  return (
    <span className="relative block shrink-0" style={{ height: AFFICHE.h, width: AFFICHE.l + derriere.length * 20 }}>
      {derriere.map((o, i) => (
        <span key={o.id} className="absolute bottom-0 left-0 block origin-bottom" style={{ transform: `translateX(${(i + 1) * 17}px) rotate(${(i + 1) * 5}deg) scale(${0.95 - i * 0.05})`, zIndex: 2 - i, filter: `brightness(${0.62 - i * 0.12})` }}>
          <Affiche o={o} {...AFFICHE} vite={vite} />
        </span>
      ))}
      <span className="absolute left-0 top-0 z-[3] block">
        <Affiche o={n.oeuvre ?? n.autres?.[0]} {...AFFICHE} vite={vite} />
      </span>
    </span>
  );
}

export default function CarteNotif({ notif: n, langue, pref, phrase, croix, actions, lien, onAppui, maintenant, vite, className = "" }: Props) {
  const m = { ...mots(n, langue, pref), ...(phrase ? { phrase } : {}) };
  const titre = gros(n, langue, pref);
  const c = couleurDe(n.genre);
  const lu = !!n.luLe;
  const quand = n.creeLe ? depuis(n.creeLe, langue, maintenant) : null;

  const deLami = n.ami && !n.oeuvre ? n.ami : null;
  const fond = deLami ? deLami.fond : n.oeuvre?.banniere || n.autres?.find((o) => o.banniere)?.banniere;
  const affiche = grandeAffiche(n.oeuvre?.affiche || n.autres?.[0]?.affiche);
  const appui = !!(lien || onAppui);
  const partout = "absolute inset-0 z-[1] rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/70";
  const image = "absolute inset-0 -z-10 h-full w-full object-cover";
  const voile = lu ? ({ "--la": 0.75 } as CSSProperties) : undefined;
  return (
    <div
      data-carte={n.genre}
      className={`relative isolate block h-[164px] overflow-hidden rounded-2xl bg-[#0c0d12] text-left font-karla text-white ${appui ? "transition-[filter] [@media(hover:hover)]:hover:brightness-110" : ""} ${className}`}
    >
      <div className="relative h-full">
        {/* Jamais une petite image etiree : la banniere a sa taille, sinon l'affiche sur le bord
            droit, a la sienne. */}
        {fond ? (
          <Photo src={fondDe(fond)} source={fond} vite={vite} style={voile} className={`${image} [mask-image:linear-gradient(90deg,rgba(0,0,0,.07),rgba(0,0,0,.18)_50%,rgba(0,0,0,.54))]`} />
        ) : (
          affiche && (
            <Photo src={aTaille(affiche, 460)} source={affiche} vite={vite} style={voile} className={`${image} !left-auto right-0 !w-[52%] object-[50%_22%] [mask-image:linear-gradient(90deg,transparent,rgba(0,0,0,.34)_60%,rgba(0,0,0,.54))]`} />
          )
        )}
        {deLami && !fond && <span className="absolute inset-0 -z-10 opacity-40" style={{ background: `linear-gradient(100deg, transparent 20%, ${deLami.teinte ?? "#1f7a5a"})` }} />}
        <div className={`flex h-full gap-3.5 p-3 ${appui ? "pointer-events-none relative z-[2]" : ""}`}>
          <Visuel n={n} vite={vite} />
          <span className="as-carte-texte flex min-w-0 flex-1 flex-col after:block after:min-h-0 after:flex-[0_1_10px] after:content-[''] [text-shadow:0_1px_3px_rgba(0,0,0,.85)]">
            {/* L'heure ici, pas en bas : sur un telephone, elle renvoyait les boutons a la ligne. */}
            <span className={`flex items-baseline gap-1.5 text-[13px] leading-[16px] ${croix ? "pr-9" : ""}`}>
              <span className="min-w-0 truncate font-bold" style={{ color: c }}>{m.etiquette}</span>
              {quand && <span data-quand="" className="shrink-0 text-[12px] font-semibold tabular-nums text-white/75">· {quand}</span>}
            </span>
            <span className="mt-0.5 line-clamp-2 shrink-0 font-outfit text-[17px] font-semibold leading-[1.2] [text-wrap:balance]">{titre}</span>
            <span className={`mt-1 shrink-0 text-[13.5px] leading-[1.35] text-white/85 ${n.genre === "bienvenue" ? "line-clamp-3" : "line-clamp-2"}`}>{m.phrase}</span>
            {/* 10 px sous les boutons (Luc, 26/12/2026) ; ils cedent quand le texte prend toute la place. */}
            <span className="mt-auto flex shrink-0 flex-wrap items-center gap-2 pt-1.5">
              {actions === undefined ? <span className={PLEIN}><IconeNotif n={n} geste={gestes(n, langue).principal} />{m.action}</span> : actions}
            </span>
          </span>
        </div>
      </div>
      {lien ? (
        <Link href={lien} prefetch={false} draggable={false} onClick={onAppui} aria-label={`${titre}. ${m.phrase}`} data-ouvre="" className={partout} />
      ) : (
        onAppui && <button type="button" onClick={onAppui} aria-label={`${titre}. ${m.phrase}`} data-ouvre="" className={partout} />
      )}
      <span data-bord="" className="pointer-events-none absolute inset-0 z-[4] rounded-2xl" style={{ boxShadow: lu ? "inset 0 0 0 1px rgba(255,255,255,.1)" : `inset 0 0 0 1px ${c}73` }} />
    </div>
  );
}
