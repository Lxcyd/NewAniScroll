/**
 * LE VRAI DOIGT, QUAND C'EST LUI QUI FAIT DEFILER LA PAGE (26/12/2026, Luc : la barre de Ma
 * liste clignotait entre le haut, le bas et la bonne place). Safari iOS calcule `clientY` avec
 * un defilement qui n'est pas toujours celui de l'ecran. Un pixel de barre en vaut cent de page :
 * une image de retard suffisait pour partir en butee. Un doigt ne traverse pas l'ecran d'un
 * coup : on compare a l'endroit ou il devrait etre vu sa vitesse, et une position impossible
 * est corrigee, sinon remplacee par cet endroit. Teste : check-doigt.ts.
 */
const JEU = 40; // px permis d'office : un demi-tour brusque doit passer
const VITESSE = 2.5; // px par ms, un geste tres vif
const TEMPS_MAX = 250;
const ELAN_MAX = 60; // ms : au-dela, on ne prolonge plus la vitesse du doigt
const MEMOIRE = 8; // derniers defilements gardes : plus il y en a, plus le hasard « corrige »
const CONFIRME = 30; // ms de refus d'accord entre eux (deux au moins) : c'est bien le doigt
const FIN = 4; // px : en dessous, rien a corriger ; et precision exigee d'une correction
/** Sous ce rapport page/barre, un petit ecart peut etre le vrai geste. */
const LONGUE = 12;

/** Ce que le filtre a fait du dernier geste, pour check-doigt.ts. */
export type Bilan = { recues: number; corrigees: number; ignorees: number; saut: number };
export let bilan: Bilan = { recues: 0, corrigees: 0, ignorees: 0, saut: 0 };

/** `rapport` : pixels de page pour un pixel de barre. */
export function suitDoigt(depart: number, t0: number, page0: number, rapport: number) {
  let y = depart;
  let t = t0; // derniere position recue
  let tBon = t0; // derniere position crue
  let v = 0; // vitesse du doigt, px par ms
  let page = [page0];
  let refus: { t: number; y: number }[] = [];
  const b: Bilan = (bilan = { recues: 0, corrigees: 0, ignorees: 0, saut: 0 });
  const croit = (n: number, quand: number) => {
    const dt = quand - tBon;
    if (dt > 0) {
      const n1 = Math.max(-VITESSE, Math.min(VITESSE, (n - y) / Math.max(8, dt)));
      // Bornee : une fausse position crue ne lance plus la suite dans le vide.
      const pas = Math.max(1, dt / 16);
      v += Math.max(-pas, Math.min(pas, n1 - v));
    }
    tBon = quand;
    return (y = n);
  };
  return {
    /** La page vient de defiler. */
    defile(s: number) {
      if (page[page.length - 1] !== s) page.push(s);
      if (page.length > MEMOIRE) page.shift();
    },
    /** La position a suivre. */
    lis(brut: number, quand: number, s: number): number {
      b.recues++;
      const prevu = y + v * Math.min(ELAN_MAX, Math.max(0, quand - tBon));
      const ecart = Math.abs(brut - prevu);
      b.saut = Math.max(b.saut, Math.round(ecart));
      const portee = JEU + VITESSE * Math.min(TEMPS_MAX, Math.max(0, quand - t));
      t = quand; // depuis la derniere RECUE : une serie de sauts n'elargit pas la portee
      const loin = ecart > portee;
      if (!loin) refus = [];
      else {
        /* Compte meme quand une correction est trouvee : remis a zero par un hasard, le compte
           n'aboutissait jamais et la poignee restait en arriere du doigt. */
        if (refus.length && Math.abs(brut - refus[refus.length - 1].y) > portee) refus = [];
        refus.push({ t: quand, y: brut });
        if (quand - refus[0].t >= CONFIRME) {
          refus = [];
          v = 0;
          tBon = quand;
          return (y = brut);
        }
      }
      if (loin || (rapport > LONGUE && ecart > FIN)) {
        let mieux = brut;
        for (const m of page)
          for (const c of [brut + s - m, brut - s + m]) if (Math.abs(c - prevu) < Math.abs(mieux - prevu)) mieux = c;
        const reste = Math.abs(mieux - prevu);
        // Tout pres du doigt, sinon c'est un hasard.
        if (reste <= FIN && reste < ecart / 3) {
          b.corrigees++;
          tBon = quand; // la vitesse, elle, ne vient que de positions sures
          return (y = mieux);
        }
      }
      if (!loin) return croit(brut, quand);
      b.ignorees++;
      return prevu;
    },
  };
}
