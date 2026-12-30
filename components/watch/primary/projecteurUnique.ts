import ProjectorShadow from "@/lib/vendor/youtube-ambilight/projector-shadow";

/**
 * LE REPLI 2D DES LUMIERES, EN UNE SEULE TOILE (31/12/2026).
 *
 * AniZone interdit de lire ses pixels, donc pas de WebGL : la lumiere passait par le projecteur 2D
 * de l'extension, une toile de 911x512 par niveau, 55 niveaux, chacun etale a deux fois la taille
 * du lecteur, puis un flou CSS sur le tout. La page tombait a 29 images par seconde et chaque clic
 * attendait 100 a 200 ms.
 *
 * Le dessin est le meme : les memes copies emboitees, la plus grande dessous, leur ombre par-dessus,
 * puis le meme flou. Mais dans une petite toile que la puce graphique agrandit : le flou efface de
 * toute facon ce que la reduction fait perdre.
 */
type Echelle = { x: number; y: number };

/** L'ombre depasse un peu le dernier niveau (projector-shadow.js). */
const MARGE_OMBRE = 0.01;

const toile = () => {
  const c = document.createElement("canvas");
  return { c, x: c.getContext("2d")! };
};

/** Safari ne sait pas flouter dans une toile : le flou CSS reste, sur une seule. */
export const flouEnToile = () =>
  typeof CanvasRenderingContext2D !== "undefined" && "filter" in CanvasRenderingContext2D.prototype;

export class ProjecteurUnique {
  cropped = false;
  private sortie = toile();
  private pile = toile();
  private petite = toile();
  private ombre: any = new (ProjectorShadow as any)(true);
  private echelles: Echelle[] = [];
  private boite = { l: 0, h: 0 }; // le lecteur, en pixels de toile
  private flou = 0;

  constructor(
    private racine: HTMLElement,
    liste: HTMLElement,
  ) {
    this.sortie.c.className = "ambientlight__projector";
    liste.prepend(this.sortie.c);
  }

  resize() {}

  rescale(echelles: Echelle[], derniere: Echelle, taille: { w: number; h: number }, _rogne: number[], reglages: any) {
    this.echelles = echelles;
    this.ombre.rescale(derniere, taille, reglages);
    const l = this.racine.clientWidth;
    const h = this.racine.clientHeight;
    if (!l || !h) return;
    const flou = Math.round(h * 0.0025 * reglages.blur2);
    // Le flou garde au moins 2 px de toile : plus petit, l'agrandissement se verrait.
    const k = 1 / Math.min(8, Math.max(1, flou / 2));
    this.flou = flouEnToile() ? flou * k : 0;
    const marge = this.flou ? 3 * flou : 0; // le flou deborde
    const large = l * (derniere.x + MARGE_OMBRE) + 2 * marge;
    const haute = h * (derniere.y + MARGE_OMBRE) + 2 * marge;
    this.boite = { l: l * k, h: h * k };
    for (const { c } of [this.sortie, this.pile]) {
      c.width = Math.ceil(large * k);
      c.height = Math.ceil(haute * k);
    }
    this.petite.c.width = Math.ceil(l * k);
    this.petite.c.height = Math.ceil(h * k);
    // Centree sur le lecteur, en % : elle suit sa largeur sans remesure.
    Object.assign(this.sortie.c.style, {
      width: `${(large / l) * 100}%`,
      height: `${(haute / h) * 100}%`,
      left: `${(1 - large / l) * 50}%`,
      top: `${(1 - haute / h) * 50}%`,
    });
    this.ombreTaille = { l: l * (derniere.x + MARGE_OMBRE) * k, h: h * (derniere.y + MARGE_OMBRE) * k };
  }
  private ombreTaille = { l: 0, h: 0 };

  draw(src: CanvasImageSource) {
    const { l, h } = this.boite;
    if (!l) return;
    const p = this.petite;
    p.x.imageSmoothingQuality = "medium";
    p.x.drawImage(src, 0, 0, p.c.width, p.c.height);
    const a = this.flou ? this.pile : this.sortie;
    const { width: W, height: H } = a.c;
    a.x.clearRect(0, 0, W, H);
    const centre = (s: CanvasImageSource, sl: number, sh: number) => a.x.drawImage(s, (W - sl) / 2, (H - sh) / 2, sl, sh);
    for (let i = this.echelles.length - 1; i >= 0; i--) centre(p.c, l * this.echelles[i].x, h * this.echelles[i].y);
    centre(this.ombre.elem, this.ombreTaille.l, this.ombreTaille.h);
    if (!this.flou) return;
    const o = this.sortie.x;
    o.clearRect(0, 0, W, H);
    o.filter = `blur(${this.flou}px)`;
    o.drawImage(a.c, 0, 0);
    o.filter = "none";
  }
}
