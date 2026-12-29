/**
 * La barre de progression toute rouge a 0:00 (Luc, 30/12/2026).
 *
 * Vidstack 1.9 remplit les capsules des chapitres une par une et n'ecrit que ce qu'il croit
 * avoir change. Il se trompe, et laisse des capsules pleines DEVANT la lecture :
 * - a la fin de l'episode : tout a 100 %, chapitre actif remis au premier ; au retour en
 *   arriere, seul le premier se vide ;
 * - quand les chapitres se posent sans chapitre actif : tout a 100 % ;
 * - en reculant d'un chapitre a l'autre : il compare des secondes a un pourcentage.
 *
 * On refait donc le calcul, tout simple, a chaque ecriture : la position de la barre
 * (`--slider-fill`, toujours juste) rapportee a la largeur de chaque capsule.
 */
export function corrigeBarre(barre: HTMLElement) {
  const capsules = barre.querySelectorAll<HTMLElement>(".vds-slider-chapter");
  const lu = parseFloat(barre.style.getPropertyValue("--slider-fill"));
  if (capsules.length < 2 || !Number.isFinite(lu)) return;
  let debut = 0;
  for (const c of Array.from(capsules)) {
    const large = parseFloat(c.style.width);
    if (!(large > 0)) return; // largeurs pas encore posees
    const voulu = Math.min(100, Math.max(0, ((lu - debut) / large) * 100));
    const pose = parseFloat(c.style.getPropertyValue("--chapter-fill"));
    // Marge : Vidstack arrondit au millieme, on ne reecrit pas ce qui est deja juste.
    if (!(Math.abs(pose - voulu) < 0.5)) c.style.setProperty("--chapter-fill", `${voulu.toFixed(3)}%`);
    debut += large;
  }
}

/** A appeler avec le lecteur a chaque fois que Vidstack a pu refaire sa barre. */
export function gardeBarre() {
  let suivie: HTMLElement | null = null;
  const obs = new MutationObserver(() => suivie && corrigeBarre(suivie));
  return {
    suit(lecteur: HTMLElement) {
      const barre = lecteur.querySelector<HTMLElement>(".vds-time-slider");
      if (barre === suivie) return;
      obs.disconnect();
      suivie = barre;
      if (!barre) return;
      corrigeBarre(barre);
      // `subtree` : sa propre position et celle des capsules, ecrites dans n'importe quel ordre.
      obs.observe(barre, { subtree: true, childList: true, attributes: true, attributeFilter: ["style"] });
    },
    arrete() {
      obs.disconnect();
      suivie = null;
    },
  };
}
