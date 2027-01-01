import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type PointerEvent } from "react";
import { useTranslation } from "react-i18next";
import BarreListe from "@/components/shared/BarreListe";
import ScrollGrip from "@/components/shared/ScrollGrip";

/** Hauteur d'une ligne, la meme que dans styles/sorties.css. */
const PAS = 44;
/** Le tambour : l'angle d'un mois au suivant, et son rayon pour que la ligne du milieu garde sa taille. */
const ANGLE = 23;
const RAYON = PAS / ((ANGLE * Math.PI) / 180);
/** Le ressort : il garde son elan d'un cran a l'autre, et se pose avec un leger rebond. */
const RAIDEUR = 210;
const FREIN = 23;
export const LES_MOIS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

type Props = {
  ouverte: boolean;
  /** Les mois ou rien n'est annonce : plus pales. */
  vides: number[];
  m: number;
  nom: (m: number) => string;
  choisit: (m: number) => void;
  /** Le mois qui passe au milieu pendant qu'elle tourne. */
  passe: (m: number) => void;
  ferme: () => void;
};

/**
 * LA ROULETTE DES MOIS (docs/COMPOSANTS.md ; Luc, 01/01/2027, n° 3 sur 20) : un tambour des douze mois sous le
 * bouton, celui du milieu est choisi. Doigt : le defilement du telephone ; souris : un cran de molette = un mois,
 * on l'attrape aussi pour la lancer ; barre ; clic ; fleches du clavier.
 */
export default function Roulette({ ouverte, vides, m, nom, choisit, passe, ferme }: Props) {
  const { t } = useTranslation();
  const rouleau = useRef<HTMLDivElement>(null);
  const boite = useRef<HTMLDivElement>(null);
  /** L'endroit exact (1 : janvier au milieu), sa vitesse, et le mois vise. `scrollTop` seul est arrondi au pixel.
      `arrive` : elle s'ouvre en tournant, le mois ecrit sur le bouton ne bouge pas (Luc, 01/01/2027). */
  const r = useRef({ ou: m, v: 0, vers: m, image: 0, vu: m, arrive: false, doigt: false, repos: undefined as ReturnType<typeof setTimeout> | undefined });
  const tire = useRef<{ y: number; ou: number; bouge: boolean; t: number; v: number } | null>(null);
  const glisse = useRef(false);

  const proche = (x: number) => Math.min(12, Math.max(1, Math.round(x)));
  /** Chaque mois a sa place sur le tambour. */
  const peint = (ou: number) => {
    const e = rouleau.current!;
    const haut = e.scrollTop;
    r.current.ou = ou;
    [...e.children].forEach((c, i) => {
      const d = i + 1 - ou;
      const a = d * ANGLE;
      const s = (c as HTMLElement).style;
      s.visibility = Math.abs(a) > 80 ? "hidden" : "";
      if (Math.abs(a) > 80) return;
      const rad = (a * Math.PI) / 180;
      s.transform = `translate3d(0,${(RAYON * Math.sin(rad) - (i * PAS - haut)).toFixed(2)}px,${(RAYON * (Math.cos(rad) - 1)).toFixed(2)}px) rotateX(${(-a).toFixed(2)}deg)`;
      s.opacity = `${Math.max(0, Math.cos(rad) ** 1.6) * (c.hasAttribute("data-vide") ? 0.5 + 0.5 * Math.max(0, 1 - Math.abs(d)) : 1)}`;
    });
    const x = dernier.current.proche(ou);
    if (x !== r.current.vu && !r.current.arrive) dernier.current.passe((r.current.vu = x));
  };
  const coupe = () => {
    cancelAnimationFrame(r.current.image);
    clearTimeout(r.current.repos);
    r.current.image = 0;
    r.current.arrive = false;
  };
  const tourne = (oui: boolean) => boite.current!.toggleAttribute("data-tourne", oui);
  const vise = (x: number) => {
    const e = rouleau.current!;
    const c = r.current;
    clearTimeout(c.repos);
    c.vers = x;
    // Un autre mois demande pendant l'arrivee : le bouton suit de nouveau.
    if (x !== dernier.current.m) c.arrive = false;
    if (c.image) return; // le ressort tourne deja : il change de but sans perdre son elan
    e.style.scrollSnapType = "none";
    tourne(true);
    let avant = performance.now();
    const avance = (t: number) => {
      // Par petits pas : stable meme si une image tarde.
      let reste = Math.min(64, Math.max(0, t - avant)) / 1000;
      avant = t;
      for (; reste > 0; reste -= 0.004) {
        const dt = Math.min(0.004, reste);
        c.v += (RAIDEUR * (c.vers - c.ou) - FREIN * c.v) * dt;
        c.ou += c.v * dt;
      }
      const la = Math.abs(c.vers - c.ou) < 0.004 && Math.abs(c.v) < 0.05;
      if (la) (c.ou = c.vers), (c.v = 0);
      e.scrollTop = (c.ou - 1) * PAS;
      peint(c.ou);
      if (!la) return void (c.image = requestAnimationFrame(avance));
      c.image = 0;
      c.arrive = false;
      e.style.scrollSnapType = "";
      tourne(false);
      if (c.vers !== dernier.current.m) dernier.current.choisit(c.vers);
    };
    c.image = requestAnimationFrame(avance);
  };
  const pas = (d: number) => {
    vise(proche(r.current.vers + d));
  };
  const dernier = useRef({ m, choisit, passe, pas, proche });
  useLayoutEffect(() => {
    dernier.current = { m, choisit, passe, pas, proche };
  });

  /* Le mois change ailleurs (fleches, glisse) : elle tourne jusqu'a lui. Elle s'ouvre : elle arrive en tournant. */
  const etait = useRef(false);
  useEffect(() => {
    const c = r.current;
    const ouvre = ouverte && !etait.current;
    etait.current = ouverte;
    if (!ouverte) {
      coupe();
      tourne(false);
      rouleau.current!.style.scrollSnapType = "";
      c.vers = m;
      // Refermee en pleine rotation : le bouton redit le mois choisi.
      if (c.vu !== m) passe((c.vu = m));
      return;
    }
    if (ouvre) {
      c.v = 0;
      c.ou = m + (m > 3 ? -2.4 : 2.4);
      c.vu = m;
      c.arrive = true;
      peint(c.ou);
      vise(m);
    } else if (c.vers !== m) vise(m);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, ouverte]);

  useEffect(() => {
    const e = rouleau.current!;
    let cumul = 0;
    const molette = (w: WheelEvent) => {
      w.preventDefault();
      cumul += w.deltaMode ? w.deltaY * 33 : w.deltaY;
      if (Math.abs(cumul) < 50) return;
      dernier.current.pas(Math.sign(cumul));
      cumul = 0;
    };
    // `passive: false` : React ne sait pas le dire.
    e.addEventListener("wheel", molette, { passive: false });
    return () => {
      e.removeEventListener("wheel", molette);
      coupe();
    };
  }, []);

  const tenue = () => r.current.doigt || !!tire.current || !!boite.current!.querySelector("[data-drag]");
  /* Lancee au doigt ou tiree par sa barre, elle s'arrete : le mois le plus proche du milieu. */
  const arret = () => {
    clearTimeout(r.current.repos);
    if (r.current.image || tenue()) return;
    r.current.repos = setTimeout(() => vise(proche(r.current.ou)), 90);
  };
  const defile = () => {
    if (r.current.image || tire.current?.bouge) return;
    peint(rouleau.current!.scrollTop / PAS + 1);
    tourne(true);
    arret();
  };

  /* A la souris, on l'attrape et on la lance. */
  const prend = (e: PointerEvent) => {
    glisse.current = false;
    if (e.pointerType !== "mouse" || e.button) return;
    tire.current = { y: e.clientY, ou: r.current.ou, bouge: false, t: e.timeStamp, v: 0 };
  };
  const bouge = (e: PointerEvent) => {
    const d = tire.current;
    if (!d) return;
    if (!d.bouge) {
      if (Math.abs(e.clientY - d.y) < 5) return;
      d.bouge = glisse.current = true;
      coupe();
      d.ou = r.current.ou;
      d.y = e.clientY;
      rouleau.current!.setPointerCapture(e.pointerId);
      tourne(true);
    }
    let ou = d.ou - (e.clientY - d.y) / PAS;
    // Au bout, elle resiste.
    if (ou < 1) ou = 1 - (1 - ou) * 0.3;
    if (ou > 12) ou = 12 + (ou - 12) * 0.3;
    const dt = Math.max(1, e.timeStamp - d.t) / 1000;
    d.v = d.v * 0.6 + ((ou - r.current.ou) / dt) * 0.4;
    d.t = e.timeStamp;
    rouleau.current!.scrollTop = (ou - 1) * PAS;
    peint(ou);
  };
  const lache = (e: PointerEvent) => {
    const d = tire.current;
    tire.current = null;
    if (!d?.bouge) return;
    // Le clic qui suit ce geste ne compte pas.
    setTimeout(() => (glisse.current = false));
    const v = e.timeStamp - d.t > 80 ? 0 : Math.max(-30, Math.min(30, d.v));
    r.current.v = v;
    vise(proche(r.current.ou + v * 0.16));
  };
  const clavier = (e: KeyboardEvent) => {
    if (e.key === "Enter") return ferme();
    const d = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    pas(d);
  };
  return (
    <div className="as-so-roue" data-ouverte={ouverte || undefined}>
      <div>
        {/* La barre lachee : `data-drag` est deja retire quand l'evenement remonte ici. */}
        <div ref={boite} className="as-so-rouleau" data-no-swipe onPointerUp={arret}>
          <div
            ref={rouleau}
            role="listbox"
            tabIndex={0}
            aria-label={t("sorties.choisirMois")}
            onScroll={defile}
            onKeyDown={clavier}
            onPointerDown={prend}
            onPointerMove={bouge}
            onPointerUp={lache}
            onPointerCancel={lache}
            onTouchStart={() => {
              r.current.doigt = true;
              coupe();
              r.current.v = 0;
              rouleau.current!.style.scrollSnapType = "";
            }}
            onTouchEnd={() => ((r.current.doigt = false), arret())}
            onTouchCancel={() => ((r.current.doigt = false), arret())}
          >
            {LES_MOIS.map((x) => (
              // Toucher le mois deja choisi referme la roulette.
              <button key={x} type="button" role="option" tabIndex={-1} data-mois={x} aria-selected={x === m} data-vide={vides.includes(x) || undefined} onClick={() => glisse.current || (x === m && !r.current.image ? ferme() : vise(x))}>
                {nom(x)}
              </button>
            ))}
          </div>
          <BarreListe />
          <ScrollGrip target={rouleau} />
        </div>
      </div>
    </div>
  );
}
