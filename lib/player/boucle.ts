/**
 * Une boucle d'animation qui se repose. `tour` rend vrai s'il a quelque chose a faire a
 * l'image suivante ; sinon il n'est rappele que toutes les REPOS_MS. Une boucle
 * `requestAnimationFrame` force une image complete 60 fois par seconde meme sans rien
 * dessiner : video en pause, la page travaillait autant qu'en lecture (30/12/2026).
 */
const REPOS_MS = 250;

export function boucle(tour: (t: number) => boolean): { reveille: () => void; arrete: () => void } {
  let raf = 0;
  let pause = 0;
  let fini = false;
  const image = (t: number) => {
    raf = 0;
    if (tour(t)) raf = requestAnimationFrame(image);
    else if (!fini) pause = window.setTimeout(reveille, REPOS_MS);
  };
  const reveille = () => {
    window.clearTimeout(pause);
    if (!raf && !fini) raf = requestAnimationFrame(image);
  };
  reveille();
  return {
    reveille,
    arrete: () => {
      fini = true;
      window.clearTimeout(pause);
      cancelAnimationFrame(raf);
    },
  };
}
