import { memo, useEffect } from "react";
import Router from "next/router";
import NProgress from "nprogress";

/*
 * LA BARRE DE CHARGEMENT DU HAUT, SEULEMENT QUAND C'EST LENT (11/12/2026, Luc).
 *
 * nextjs-progressbar la lancait a 30 % a CHAQUE `routeChangeStart` et ne la
 * finissait que 200 ms apres l'arrivee : une page deja prechauffee (props dans
 * `router.sdc`, affichee en ~50 ms) la montrait quand meme ~0,5 s. Luc : « il y
 * a toujours la barre de chargement en haut, ca doit etre instantane ».
 *
 * Meme dessin (couleur, hauteur, depart a 30 %), mais elle n'apparait que si
 * la navigation dure plus de 150 ms — le seuil du squelette de navigation
 * (RouteSkeleton, 120 ms). Une page prechauffee ne montre plus rien.
 */
const SEUIL_MS = 150;

function RouteProgress({ color, height = 3, startPosition = 0.3 }: { color: string; height?: number; startPosition?: number }) {
  useEffect(() => {
    let attente: ReturnType<typeof setTimeout> | null = null;
    let partie = false;
    const debut = () => {
      if (attente) clearTimeout(attente);
      attente = setTimeout(() => {
        attente = null;
        partie = true;
        NProgress.set(startPosition);
        NProgress.start();
      }, SEUIL_MS);
    };
    const fin = () => {
      if (attente) clearTimeout(attente);
      attente = null;
      if (partie) {
        partie = false;
        NProgress.done(true);
      }
    };
    Router.events.on("routeChangeStart", debut);
    Router.events.on("routeChangeComplete", fin);
    Router.events.on("routeChangeError", fin);
    return () => {
      fin();
      Router.events.off("routeChangeStart", debut);
      Router.events.off("routeChangeComplete", fin);
      Router.events.off("routeChangeError", fin);
    };
  }, [startPosition]);

  return (
    <style>{`
#nprogress{pointer-events:none}
#nprogress .bar{background:${color};position:fixed;z-index:10000;top:env(safe-area-inset-top,0px);left:0;width:100%;height:${height}px}
#nprogress .peg{display:block;position:absolute;right:0;width:100px;height:100%;box-shadow:0 0 10px ${color},0 0 5px ${color};opacity:1;transform:rotate(3deg) translate(0px,-4px)}
#nprogress .spinner{display:block;position:fixed;z-index:1031;top:15px;right:15px}
@media (max-width:1023px){#nprogress .spinner{display:none}}
#nprogress .spinner-icon{width:18px;height:18px;box-sizing:border-box;border:solid 2px transparent;border-top-color:${color};border-left-color:${color};border-radius:50%;animation:nprogress-spinner 400ms linear infinite}
@keyframes nprogress-spinner{0%{transform:rotate(0deg)}100%{transform:rotate(360deg)}}
`}</style>
  );
}

export default memo(RouteProgress);
