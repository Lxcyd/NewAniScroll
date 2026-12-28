/**
 * UNE ABSENCE EST-ELLE CROYABLE ? (25/12/2026, Luc : « un episode sur cent, c'est logique ; cent
 * d'un coup, la ca devient bizarre, surtout d'animes differents »).
 *
 * Tout ce qui dit « ce lecteur marchait et ne marche plus » passe ici : la veille (veille.mts),
 * les copies d'anime-sama et de voir-anime, anizone. Un temoin qui repond ne suffit pas.
 *
 *   1. le premier echec ne retire rien : il ouvre un DOUTE (table doutes_lecteurs) ;
 *   2. un second echec, 6 h plus tard au moins, retire l'episode ;
 *   3. sauf si le lecteur entier est SUSPECT (`suspect`) : alors rien n'est retire, quel que soit
 *      le nombre d'echecs. tools/veille-lecteurs/alerte.mjs ouvre un ticket ; c'est Luc qui
 *      decide de retirer un lecteur (lib/lecteurs.json).
 *
 * Seuils verifies le 25/12/2026 sur les verdicts en base (cout.mjs) : la journee anormale de
 * voir-anime (1 948 absents sur 1 979) est suspecte ; ses jours normaux ont 0 a 2 % d'absents.
 *
 * Les doutes sont en base, donc vus par toutes les machines : une chute repartie sur vingt
 * tranches se voit quand meme. Un episode qui remarche ferme son doute.
 */
const H = 3600;
const JOUR = 86400;
export const SEUIL = { chutes: 20, groupes: 5, part: 0.15, secondEchecS: 6 * H, persisteS: 3 * JOUR };
/** Un doute que plus personne ne recontrole (lien remplace chez eux) ne compte plus. */
const OUBLI_S = 5 * JOUR;

/** `ok` : ce qui marchait et marche encore, sur la meme periode. */
export const suspect = ({ chutes, groupes, ok }) =>
  chutes >= SEUIL.chutes && groupes >= SEUIL.groupes && chutes / (chutes + ok) > SEUIL.part;

export const TABLES = [
  `CREATE TABLE IF NOT EXISTS doutes_lecteurs (
  server TEXT NOT NULL, cle TEXT NOT NULL, groupe TEXT NOT NULL,
  depuis INTEGER NOT NULL, vu INTEGER NOT NULL, fois INTEGER NOT NULL,
  PRIMARY KEY (server, cle)) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS controles_lecteurs (
  server TEXT NOT NULL, jour INTEGER NOT NULL, ok INTEGER NOT NULL,
  PRIMARY KEY (server, jour)) WITHOUT ROWID`,
];

/** Ou en est un lecteur, d'apres la base. */
export async function etatLecteur(db, server, t = Math.floor(Date.now() / 1000)) {
  const [d, c] = await Promise.all([
    db.execute({ sql: "SELECT cle, groupe, depuis, vu, fois FROM doutes_lecteurs WHERE server = ? AND vu > ?", args: [server, t - OUBLI_S] }),
    db.execute({ sql: "SELECT SUM(ok) n FROM controles_lecteurs WHERE server = ? AND jour > ?", args: [server, Math.floor(t / JOUR) - 3] }),
  ]);
  const doutes = new Map(d.rows.map((x) => [String(x.cle), { groupe: String(x.groupe), depuis: Number(x.depuis), vu: Number(x.vu), fois: Number(x.fois) }]));
  return { doutes, ok: Number(c.rows[0]?.n) || 0 };
}
export const mesure = ({ doutes, ok }) => {
  const l = [...doutes.values()];
  const x = { chutes: l.length, groupes: new Set(l.map((d) => d.groupe)).size, ok };
  return { ...x, suspect: suspect(x), depuis: l.length ? Math.min(...l.map((d) => d.depuis)) : 0 };
};

/**
 * Les doutes d'UN lecteur pour un passage. `db` nul : en memoire seulement.
 *   marche(cle)          il marche encore ;
 *   chute(cle, groupe)   il ne marche plus. VRAI : le retirer ; faux : ne toucher a rien.
 *   aRevoir(cle)         un doute ouvert, dont le second controle est du ;
 *   ferme()              ecrit tout, rend l'etat du lecteur.
 */
export async function ouvreDoutes(db, server, { horloge = () => Math.floor(Date.now() / 1000) } = {}) {
  if (db) for (const sql of TABLES) await db.execute(sql);
  const e = db ? await etatLecteur(db, server, horloge()) : { doutes: new Map(), ok: 0 };
  let okIci = 0;
  let retires = 0;
  const change = new Set();
  const m = () => mesure({ doutes: e.doutes, ok: e.ok + okIci });
  return {
    server,
    doutes: e.doutes,
    mesure: m,
    marche(cle) {
      okIci++;
      if (e.doutes.delete(cle)) change.add(cle);
    },
    chute(cle, groupe) {
      const t = horloge();
      const d = e.doutes.get(cle);
      change.add(cle);
      e.doutes.set(cle, { groupe: String(groupe), depuis: d?.depuis ?? t, vu: t, fois: (d?.fois ?? 0) + 1 });
      if (!d || t - d.depuis < SEUIL.secondEchecS || m().suspect) return false;
      e.doutes.delete(cle);
      retires++;
      return true;
    },
    aRevoir(cle) {
      const d = e.doutes.get(cle);
      return !!d && horloge() - d.vu >= SEUIL.secondEchecS;
    },
    async ferme() {
      const bilan = { ...m(), retires };
      if (!db) return bilan;
      const ops = [...change].map((cle) => {
        const d = e.doutes.get(cle);
        return d
          ? {
              sql: `INSERT INTO doutes_lecteurs (server, cle, groupe, depuis, vu, fois) VALUES (?, ?, ?, ?, ?, ?)
                    ON CONFLICT(server, cle) DO UPDATE SET depuis = excluded.depuis, vu = excluded.vu, fois = excluded.fois`,
              args: [server, cle, d.groupe, d.depuis, d.vu, d.fois],
            }
          : { sql: "DELETE FROM doutes_lecteurs WHERE server = ? AND cle = ?", args: [server, cle] };
      });
      if (okIci)
        ops.push({
          sql: "INSERT INTO controles_lecteurs (server, jour, ok) VALUES (?, ?, ?) ON CONFLICT(server, jour) DO UPDATE SET ok = ok + excluded.ok",
          args: [server, Math.floor(horloge() / JOUR), okIci],
        });
      change.clear();
      e.ok += okIci;
      okIci = 0;
      for (let i = 0; i < ops.length; i += 200) await db.batch(ops.slice(i, i + 200), "write");
      return bilan;
    },
  };
}
