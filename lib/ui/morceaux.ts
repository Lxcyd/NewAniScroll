/**
 * UN MORCEAU DE CODE RATE SE REDEMANDE (24/12/2026). Un telechargement coupe (reseau du
 * telephone, navigateur qui annule) remontait tout de suite en « ChunkLoadError », et la fiche
 * comme la page d'erreur y repondent en rechargeant la page. Deux nouveaux essais d'abord ;
 * webpack oublie de lui-meme un morceau rate. Un vrai deploiement echoue encore apres eux, et
 * recharge comme avant.
 */
declare const __webpack_require__: { e?: ((id: string | number) => Promise<unknown>) & { __as?: true } };

const ATTENTES = [400, 1500];

export function redemandeMorceaux() {
  if (typeof window === "undefined") return;
  const w = __webpack_require__;
  const charge = w.e;
  if (!charge || charge.__as) return;
  const essaie = (id: string | number, n: number): Promise<unknown> =>
    charge(id).catch((e) => {
      if (n >= ATTENTES.length) throw e;
      return new Promise((r) => setTimeout(r, ATTENTES[n])).then(() => essaie(id, n + 1));
    });
  w.e = Object.assign((id: string | number) => essaie(id, 0), { __as: true as const });
}
