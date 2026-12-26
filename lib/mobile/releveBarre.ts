import { barreTenue, CLE_RELEVE, suitBarre } from "@/lib/mobile/barre";

/**
 * LE RELEVE DE LA BARRE, SUR LE TELEPHONE (24/12/2026). Allume par /en/lab/barre. Les images de
 * la page ne voient PAS le travail de la carte graphique (le flou) : d'ou les deux boutons, qui
 * remettent le flou et le fond anime pendant le geste, pour comparer a l'oeil.
 */
export function poseReleve() {
  const html = document.documentElement;
  const boite = document.createElement("div");
  boite.className = "as-releve";
  const texte = document.createElement("pre");
  texte.textContent = "Tire la barre de droite, puis lâche.";
  const rangee = document.createElement("div");
  boite.append(texte, rangee);
  const bouton = (f: (b: HTMLButtonElement) => void) => {
    const b = document.createElement("button");
    b.type = "button";
    b.onclick = () => f(b);
    rangee.append(b);
    return b;
  };
  const flou = bouton((b) => {
    b.textContent = html.toggleAttribute("data-flou-garde") ? "Flou : gardé" : "Flou : retiré";
  });
  flou.textContent = "Flou : retiré";
  bouton(() => {
    localStorage.removeItem(CLE_RELEVE);
    arrete();
  }).textContent = "Fermer";
  document.body.append(boite);

  let images: number[] = [];
  let ecran: number[] = [];
  let page: number[] = [];
  let der = 0;
  let tourne = false;
  const image = (t: number) => {
    if (!tourne) return;
    if (der) images.push(t - der);
    der = t;
    ecran.push(window.innerHeight);
    page.push(html.scrollHeight);
    requestAnimationFrame(image);
  };
  const flous = () => {
    let n = 0;
    for (const e of document.querySelectorAll(".as-stat-card, .as-voile > i")) {
      const c = getComputedStyle(e, e.matches("i") ? null : "::before") as any;
      const f = c.backdropFilter || c.webkitBackdropFilter;
      if (c.content !== "none" && f && f !== "none" && (e as HTMLElement).offsetParent) n++;
    }
    return n;
  };
  const borne = (l: number[]) => (Math.min(...l) === Math.max(...l) ? `${l[0]} (fixe)` : `${Math.min(...l)} à ${Math.max(...l)}`);
  /* `screenY - clientY` : fixe partout, sauf sur iOS ou il suit le defilement. */
  let ecarts: number[] = [];
  let defile: number[] = [];
  const doigt = (e: PointerEvent) => {
    if (!tourne) return;
    ecarts.push(Math.round(e.screenY - e.clientY));
    defile.push(Math.round(window.scrollY));
  };
  window.addEventListener("pointermove", doigt, true);
  const trajet = (l: number[]) => (l.length ? `${l[0]} → ${l[l.length - 1]}` : "rien");
  const lache = suitBarre(() => {
    if (barreTenue()) {
      if (tourne) return;
      tourne = true;
      images = [];
      ecran = [];
      page = [];
      ecarts = [];
      defile = [];
      der = 0;
      requestAnimationFrame(image);
    } else if (tourne) {
      tourne = false;
      if (images.length < 5) return;
      const s = [...images].sort((a, b) => a - b);
      texte.textContent = [
        `Images : ${Math.round(1000 / (s.reduce((a, b) => a + b, 0) / s.length))} par seconde, pire ${Math.round(s[s.length - 1])} ms`,
        `Saccades : ${s.filter((x) => x > 34).length} sur ${s.length}`,
        `Écran : ${borne(ecran)} px`,
        `Page : ${borne(page)} px`,
        `Doigt : écart ${trajet(ecarts)}, page ${trajet(defile)}`,
        `Flous au repos : ${flous()}`,
      ].join("\n");
    }
  });
  const arrete = () => {
    tourne = false;
    window.removeEventListener("pointermove", doigt, true);
    lache();
    html.removeAttribute("data-flou-garde");
    boite.remove();
  };
  return arrete;
}
