import { useEffect } from "react";
import { useMediaPlayer } from "@vidstack/react";

/**
 * Les commandes du lecteur sont blanches, et noires quand l'image derriere est claire : ni
 * ombre ni fond (Luc, 29/12/2026). Les icones et la barre n'ont besoin que du CSS
 * (globals.css, « L'encre des commandes »). Ce composant fait le reste :
 *   - a la souris, la decoupe des TEXTES (heure, chapitre), que seul un <clipPath> sait faire ;
 *   - au doigt, sans flou d'arriere-plan, une mesure de la clarte de la video.
 */
export function EncreLecteur() {
  const player = useMediaPlayer();
  useEffect(() => {
    const el = player?.el;
    if (!el) return;
    return el.classList.contains("as-touch-player") ? mesure(el) : decoupeTextes(el);
  }, [player]);
  return null;
}

const NS = "http://www.w3.org/2000/svg";
const TEXTES = ".vds-controls :is(.vds-time, .vds-time-divider, .vds-chapter-title)";
let suite = 0;

/* Vidstack ecrit l'heure et le chapitre lui-meme : on n'ajoute rien dans ses elements, on
   recopie leur texte dans un <clipPath> pose hors du lecteur. */
function decoupeTextes(el: HTMLElement) {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.style.cssText = "position:absolute;width:0;height:0;pointer-events:none";
  document.body.appendChild(svg);
  const faits = new Map<HTMLElement, { clip: SVGClipPathElement; texte: SVGTextElement; vu: string }>();

  const suis = () => {
    const la = new Set(el.querySelectorAll<HTMLElement>(TEXTES));
    faits.forEach((f, n) => {
      if (la.has(n)) return;
      f.clip.remove();
      faits.delete(n);
    });
    la.forEach((n) => {
      const brut = n.textContent ?? "";
      const h = n.offsetHeight;
      const vu = `${brut}|${h}`;
      let f = faits.get(n);
      if (f?.vu === vu || !h) return;
      if (!f) {
        const clip = document.createElementNS(NS, "clipPath");
        const texte = document.createElementNS(NS, "text");
        clip.id = `as-encre-${++suite}`;
        texte.setAttribute("dominant-baseline", "central");
        clip.appendChild(texte);
        svg.appendChild(clip);
        faits.set(n, (f = { clip, texte, vu }));
      }
      f.vu = vu;
      const st = getComputedStyle(n);
      f.texte.style.font = st.font;
      f.texte.style.letterSpacing = st.letterSpacing;
      f.texte.style.fontVariantNumeric = st.fontVariantNumeric;
      f.texte.setAttribute("x", String(parseFloat(st.paddingLeft) || 0));
      f.texte.setAttribute("y", String(h / 2));
      f.texte.textContent = brut;
      // Le point devant le chapitre est un ::before : absent du texte.
      if (brut && n.classList.contains("vds-chapter-title")) {
        const point = document.createElementNS(NS, "tspan");
        const nom = document.createElementNS(NS, "tspan");
        point.textContent = "\u2022";
        nom.setAttribute("dx", String(parseFloat(getComputedStyle(n, "::before").marginRight) || 0));
        nom.textContent = brut;
        f.texte.replaceChildren(point, nom);
      }
      n.style.setProperty("--as-decoupe", `url(#${f.clip.id})`);
      n.dataset.encre = "";
    });
  };

  let raf = 0;
  const demande = () => {
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; suis(); });
  };
  const obs = new MutationObserver(demande);
  obs.observe(el, { childList: true, characterData: true, subtree: true });
  const taille = new ResizeObserver(demande);
  taille.observe(el);
  demande();
  return () => {
    cancelAnimationFrame(raf);
    obs.disconnect();
    taille.disconnect();
    faits.forEach((_, n) => { delete n.dataset.encre; n.style.removeProperty("--as-decoupe"); });
    svg.remove();
  };
}

/* Deux seuils : une image qui hesite autour d'un seul ferait clignoter les icones. */
const CLAIR = 0.7, SOMBRE = 0.6;
const L = 16, H = 9;
/** Lignes de l'image reduite : le titre, les boutons du centre, la barre. */
const ZONES = { haut: [0, 2], milieu: [3, 6], bas: [7, 9] } as const;

/* `data-encre="mesure"` : on sait lire. Sinon (pixels interdits, bande-annonce, vignette de
   depart) les commandes restent blanches avec une lueur legere. */
function mesure(el: HTMLElement) {
  let ctx: CanvasRenderingContext2D | null = null;
  let interdit = "";
  const tour = () => {
    if (document.hidden || !el.hasAttribute("data-controls")) return;
    const v = el.querySelector("video");
    const couverte = !el.hasAttribute("data-started") && el.querySelector(".as-cover:not(.as-cover-off), .as-premiere, .as-composee");
    if (!v || v.readyState < 2 || !v.videoWidth || couverte || v.currentSrc === interdit) {
      delete el.dataset.encre;
      return;
    }
    if (!ctx) {
      const c = document.createElement("canvas");
      c.width = L;
      c.height = H;
      ctx = c.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;
    }
    let px: Uint8ClampedArray;
    try {
      ctx.drawImage(v, 0, 0, L, H);
      px = ctx.getImageData(0, 0, L, H).data;
    } catch {
      // Une toile qui a touche une video interdite l'est pour toujours.
      interdit = v.currentSrc;
      ctx = null;
      delete el.dataset.encre;
      return;
    }
    for (const [nom, [a, b]] of Object.entries(ZONES)) {
      let s = 0;
      for (let i = a * L * 4; i < b * L * 4; i += 4) s += px[i] * 0.2126 + px[i + 1] * 0.7152 + px[i + 2] * 0.0722;
      const clarte = s / ((b - a) * L * 255);
      const att = `data-clair-${nom}`;
      if (clarte > CLAIR) el.setAttribute(att, "");
      else if (clarte < SOMBRE) el.removeAttribute(att);
    }
    el.dataset.encre = "mesure";
  };
  const id = window.setInterval(tour, 500);
  // Les commandes viennent d'apparaitre : tout de suite, pas une demi-seconde apres.
  const obs = new MutationObserver(tour);
  obs.observe(el, { attributes: true, attributeFilter: ["data-controls"] });
  return () => {
    window.clearInterval(id);
    obs.disconnect();
  };
}
