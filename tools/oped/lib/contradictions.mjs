/**
 * Deux lecteurs du meme episode se contredisent-ils ? Rend ce qu'il ne faut pas servir.
 *
 * A duree egale (1 s), on attend le meme montage : des bornes a plus de 2 s l'une
 * de l'autre sont une faute, et rien ne dit laquelle ; on retient les DEUX.
 * Deux exceptions, mesurees le 28/12/2026 sur 166 000 episodes :
 *   - l'OP et l'ED decales d'AUTANT (Boruto : 3,3 s aux deux) : deux reperes
 *     independants disent que ce sont deux montages, chacun a raison sur le sien ;
 *   - un theme nomme autrement aux MEMES bornes (ED1 et ED1v3) : rien ne change
 *     pour le visiteur.
 * A toute duree, un ED dans la premiere moitie quand un autre lecteur le trouve
 * dans la seconde est la chanson jouee DANS l'episode (Love Live S2 ep. 10) :
 * celui-la seul est retenu. Pareil pour un OP dans la seconde moitie.
 */
export const MEME_MONTAGE_S = 1;
export const ECART_S = 2;
const theme = (ref) => /-((?:OP|ED)\d*)/.exec(String(ref || ""))?.[1] ?? String(ref || "");

/* Le decalage de la CHANSON entre les deux fichiers. Les bornes servies peuvent s'en
   ecarter : outro d'un film menee au bout du fichier, intro arretee a une scene. */
const chanson = (x, y) => {
  const ok = (h) => Array.isArray(h.music) && h.music.length === 2 && h.music.every((v) => typeof v === "number");
  return ok(x) && ok(y) ? [y.music[0] - x.music[0], y.music[1] - x.music[1]] : null;
};

/** @returns {{op: Set<string>, ed: Set<string>}} lecteurs a ne pas servir, par generique */
export function contredits(perHost) {
  const out = { op: new Set(), ed: new Set() };
  const l = Object.entries(perHost).filter(([, d]) => typeof d?.duration === "number");
  const iv = (d, k) => (d[k] && typeof d[k].start === "number" && typeof d[k].end === "number" && d[k].serve !== false ? d[k] : null);
  for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
    const [h1, a] = l[i], [h2, b] = l[j];
    if (Math.abs(a.duration - b.duration) > MEME_MONTAGE_S) continue;
    const ec = {};
    for (const k of ["op", "ed"]) {
      const x = iv(a, k), y = iv(b, k);
      if (x && y) ec[k] = { debut: y.start - x.start, fin: y.end - x.end, meme: theme(x.ref) === theme(y.ref), chanson: chanson(x, y) };
    }
    const deuxMontages = ec.op?.meme && ec.ed?.meme &&
      [ec.op.fin, ec.ed.debut, ec.ed.fin].every((v) => Math.abs(v - ec.op.debut) <= 1);
    // La meme preuve lue sur la chanson (Silent Voice VOSTFR : 21 s de logo en tete chez
    // vidmoly-va, meme duree qu'ansembed ; 30/12/2026). Seulement un VRAI decalage.
    const c = ec.op?.meme && ec.ed?.meme && ec.op.chanson && ec.ed.chanson && [...ec.op.chanson, ...ec.ed.chanson];
    const chansonsDecalees = c && Math.abs(c[0]) > ECART_S && c.every((v) => Math.abs(v - c[0]) <= 0.5);
    if (deuxMontages || chansonsDecalees) continue;
    for (const k of ["op", "ed"]) {
      if (ec[k] && (Math.abs(ec[k].debut) > ECART_S || Math.abs(ec[k].fin) > ECART_S)) { out[k].add(h1); out[k].add(h2); }
    }
  }
  for (const k of ["op", "ed"]) {
    const pos = l.filter(([, d]) => iv(d, k) && d.duration > 600)
      .map(([h, d]) => [h, ((iv(d, k).start + iv(d, k).end) / 2 / d.duration < 0.5) === (k === "op")]);
    if (pos.some(([, ok]) => ok)) for (const [h, ok] of pos) if (!ok) out[k].add(h);
  }
  return out;
}
