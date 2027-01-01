import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import { vue } from "@/lib/home/homeStore";
import { glisseCase, passe, passeTexte } from "@/lib/home/passage";

const useAvantPeinture = typeof window === "undefined" ? useEffect : useLayoutEffect;

export type Onglet = {
  id: string;
  nom: ReactNode;
  /** Un nombre dans l'onglet. */
  compte?: number;
  /** Une phrase, sous les onglets. */
  sous?: ReactNode;
  lien?: string;
  texteLien?: string;
  /** La souris ou le doigt s'en approche : aller chercher ce qu'il montrera. */
  prepare?: () => void;
  rend: () => ReactNode;
};

/** Le panneau qui s'en va, et d'ou l'on part : la case rose, la hauteur. */
type Depart = { id: string; sens: number; rose: DOMRect | null; hauteur: number };

type Props = {
  id: string;
  titre: string;
  /** `false`, `null` : rien a montrer, l'onglet n'existe pas. */
  onglets: (Onglet | false | null | undefined)[];
  /** La liste arrive encore : l'onglet de depart n'est pas fige. */
  attend?: boolean;
  /** Le choix de l'utilisateur reste sur l'appareil. */
  retenu?: boolean;
  className?: string;
};

/**
 * UN BLOC DE L'ACCUEIL (docs/COMPOSANTS.md ; 30/12/2026, Luc : « a trier, un peu plus clair ») : un
 * titre, des onglets, UN panneau monte a la fois (deux le temps du passage, lib/home/passage.ts).
 * Un onglet vide n'existe pas ; seul, il devient le titre ; sans aucun, le bloc disparait. Choix retenu au retour (`vue.onglets`). Meme hauteur d'un
 * onglet a l'autre (`--as-ong-corps`, styles/playlists.css) : la page ne saute pas.
 */
export default function Bloc({ id, titre, onglets, attend = false, retenu = false, className = "" }: Props) {
  const l = onglets.filter(Boolean) as Onglet[];
  const [choisi, setChoisi] = useState<string | undefined>(vue.onglets[id]);
  const barre = useRef<HTMLDivElement>(null);
  const cle = `aniscroll.onglet.${id}`;
  useAvantPeinture(() => {
    if (!retenu || choisi) return;
    try {
      const x = localStorage.getItem(cle);
      if (x) setChoisi((vue.onglets[id] = x));
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const scene = useRef<HTMLDivElement>(null);
  const [part, setPart] = useState<Depart | null>(null);
  const choisit = (x: string) => {
    const rang = (k?: string) => l.findIndex((y) => y.id === k);
    if (o && x !== o.id)
      setPart({
        id: o.id,
        sens: Math.sign(rang(x) - rang(o.id)),
        rose: barre.current?.querySelector(".as-seg-rose")?.getBoundingClientRect() ?? null,
        hauteur: scene.current?.offsetHeight ?? 0,
      });
    setChoisi((vue.onglets[id] = x));
    try {
      if (retenu) localStorage.setItem(cle, x);
    } catch {}
  };
  const o = l.find((x) => x.id === choisi) ?? l[0];
  // Des qu'on le voit, l'onglet est fige : un autre arrive plus tard (amis, recommandations) ne prend pas sa place.
  const bloc = useRef<HTMLElement>(null);
  const premier = o?.id;
  useEffect(() => {
    if (attend || choisi || !premier) return;
    const vu = new IntersectionObserver(([e]) => e.isIntersecting && setChoisi((vue.onglets[id] = premier)));
    vu.observe(bloc.current!);
    return () => vu.disconnect();
  }, [attend, choisi, premier, id]);
  // L'onglet choisi, entier sous les yeux quand la barre defile.
  useAvantPeinture(() => {
    const b = barre.current;
    const e = b?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (b && e && b.scrollWidth > b.clientWidth) b.scrollLeft = e.offsetLeft - (b.clientWidth - e.offsetWidth) / 2;
  }, [o?.id, l.length]);
  // Apres le defilement de la barre : la case rose se mesure a sa vraie place.
  useAvantPeinture(() => {
    const s = scene.current;
    const neuf = s?.querySelector<HTMLElement>(":scope > :not([data-part])");
    if (!part || !s || !neuf) return;
    let vivant = true;
    glisseCase(barre.current?.querySelector<HTMLElement>(".as-seg-rose"), part.rose);
    for (const e of bloc.current!.querySelectorAll(":scope > .as-rg-tete > :is(p, .as-lien-tout)")) passeTexte(e, part.sens);
    void passe(s, s.querySelector<HTMLElement>(":scope > [data-part]"), neuf, part.sens, part.hauteur).then(() => vivant && setPart(null));
    return () => {
      vivant = false;
    };
  }, [part]);
  if (!o) return null;
  const seul = l.length === 1;
  return (
    <section ref={bloc} className={`as-section as-onglets ${className}`} data-rangee={id} data-onglet={o.id}>
      <div className="as-rg-tete">
        <h2 className="as-rg-titre">{seul ? o.nom : titre}</h2>
        {!seul && (
          <div ref={barre} className="as-seg scrollbar-hide" role="group" aria-label={titre}>
            {l.map((x) => (
              <button key={x.id} type="button" data-onglet={x.id} aria-pressed={x === o} onPointerEnter={x.prepare} onClick={() => choisit(x.id)}>
                {x === o && <span className="as-seg-rose" aria-hidden />}
                {x.nom}
                {!!x.compte && <i>{x.compte}</i>}
              </button>
            ))}
          </div>
        )}
        {o.lien && (
          <Link href={o.lien} className="as-lien-tout">
            {o.texteLien}
            <ChevronRightIcon className="h-4 w-4" strokeWidth={2.4} />
          </Link>
        )}
        {l.some((x) => x.sous) && <p>{o.sous || "\u00a0"}</p>}
      </div>
      <div ref={scene} className="as-ong-scene">
        {/* Toujours dans l'ordre des onglets : deplacer un panneau dans la page lui ferait perdre son defilement. */}
        {l
          .filter((x) => x === o || x.id === part?.id)
          .map((x) => (
            <div key={x.id} className="as-ong-corps" {...(x !== o && { "data-part": "", "aria-hidden": true })}>
              {x.rend()}
            </div>
          ))}
      </div>
    </section>
  );
}
