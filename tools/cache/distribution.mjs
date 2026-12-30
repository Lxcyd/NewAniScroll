#!/usr/bin/env node
/**
 * « APPARAÎT DANS » ET « A AUSSI DOUBLÉ », dans Turso (30/12/2026, Luc).
 *
 * L'index inverse de `anime_characters` : cette table dit qui joue dans un anime ;
 * celles-ci disent dans quoi est un personnage, et qui un comédien a doublé.
 *   perso_animes   (perso_id → [ids d'animes])
 *   comedien_roles (staff_id → [[perso, nom, image, [ids d'animes]]…])
 * Tout vient de ce que refresh-characters.mjs a déjà relevé : AUCUNE demande à
 * AniList. Titres, affiches et dates ne sont pas copiés, la lecture
 * (lib/db/distribution.ts) les prend dans `anime`.
 *
 * Recalculé en entier à la fin de chaque relevé, puis comparé à la table : seules
 * les lignes qui changent sont écrites. Coût : ~180 000 lignes lues par nuit
 * (5,5 M par mois, 1 % du quota), et un index qui ne peut pas dériver.
 *
 * Usage : node tools/cache/distribution.mjs   (sinon, appelé par refresh-characters.mjs)
 */
import { pathToFileURL } from "node:url";

const PAQUET = 250; /* lignes par ordre d'écriture */

/** L'image d'un personnage telle que gardée : fichier, URL entière, ou rien. */
const image = (c) => {
  const u = c.f || c.l || c.m || null;
  return u && !/(^|\/)default\.(jpg|png)$/.test(u) ? u : null;
};
/** Les comédiens d'un personnage : la voix montrée dans chaque langue, puis les autres (`o`). */
const comediens = (c) => new Set([c.vj?.[2], c.vf?.[2], ...(c.o ?? [])].filter(Boolean));

/** Les deux index, à partir de lignes `{ id, data: [personnages] }`. */
export function calcule(lignes) {
  const persos = new Map(); /* perso → { n, f, a: Set } */
  const roles = new Map(); /* comédien → Map(perso → Set d'animes) */
  for (const { id, data } of lignes) {
    for (const c of data) {
      let p = persos.get(c.i);
      if (!p) persos.set(c.i, (p = { n: c.n, f: null, a: new Set() }));
      p.f ??= image(c);
      p.a.add(id);
      for (const s of comediens(c)) {
        let r = roles.get(s);
        if (!r) roles.set(s, (r = new Map()));
        let a = r.get(c.i);
        if (!a) r.set(c.i, (a = new Set()));
        a.add(id);
      }
    }
  }
  const tri = (s) => [...s].sort((x, y) => x - y);
  return {
    perso_animes: new Map([...persos].map(([i, p]) => [i, JSON.stringify(tri(p.a))])),
    comedien_roles: new Map(
      [...roles].map(([s, r]) => [
        s,
        JSON.stringify([...r].sort((x, y) => x[0] - y[0]).map(([i, a]) => [i, persos.get(i).n, persos.get(i).f, tri(a)])),
      ]),
    ),
  };
}

const TABLES = { perso_animes: ["perso_id", "animes"], comedien_roles: ["staff_id", "roles"] };

/** Lit une table par tranches de clé, pour ne jamais tenir une réponse énorme. */
async function* tranches(db, table, cle, champs, n) {
  let apres = 0;
  for (;;) {
    const r = await db.execute({ sql: `SELECT ${cle}, ${champs} FROM ${table} WHERE ${cle} > ? ORDER BY ${cle} LIMIT ?`, args: [apres, n] });
    yield r.rows;
    if (r.rows.length < n) return;
    apres = Number(r.rows[r.rows.length - 1][cle]);
  }
}

export async function refaisDistribution(db) {
  const t0 = Date.now();
  for (const [table, [cle, champ]] of Object.entries(TABLES)) {
    await db.execute(`CREATE TABLE IF NOT EXISTS ${table} (${cle} INTEGER PRIMARY KEY, ${champ} TEXT NOT NULL)`);
  }
  const lignes = [];
  for await (const rows of tranches(db, "anime_characters", "ani_id", "data", 1000)) {
    for (const r of rows) lignes.push({ id: Number(r.ani_id), data: JSON.parse(String(r.data)) });
  }
  const index = calcule(lignes);

  for (const [table, [cle, champ]] of Object.entries(TABLES)) {
    const neuf = index[table];
    const disparus = [];
    let avant = 0;
    for await (const rows of tranches(db, table, cle, champ, 5000)) {
      for (const r of rows) {
        avant++;
        const id = Number(r[cle]);
        if (!neuf.has(id)) disparus.push(id);
        else if (neuf.get(id) === String(r[champ])) neuf.delete(id); /* inchangée */
      }
    }
    /* Une lecture incomplète viderait la table : au-delà d'un dixième, on refuse. */
    if (disparus.length > 100 && disparus.length > avant / 10) {
      throw new Error(`${table} : ${disparus.length} lignes sur ${avant} disparaîtraient, rien n'est écrit`);
    }
    const ordres = [];
    const change = [...neuf];
    for (let i = 0; i < change.length; i += PAQUET) {
      const p = change.slice(i, i + PAQUET);
      ordres.push({
        sql: `INSERT INTO ${table} (${cle}, ${champ}) VALUES ${p.map(() => "(?, ?)").join(",")}
              ON CONFLICT(${cle}) DO UPDATE SET ${champ} = excluded.${champ}`,
        args: p.flat(),
      });
    }
    for (let i = 0; i < disparus.length; i += PAQUET) {
      const p = disparus.slice(i, i + PAQUET);
      ordres.push({ sql: `DELETE FROM ${table} WHERE ${cle} IN (${p.map(() => "?").join(",")})`, args: p });
    }
    for (let i = 0; i < ordres.length; i += 8) await db.batch(ordres.slice(i, i + 8), "write");
    console.log(`└─ ${table} : ${avant} avant, ${change.length} écrites, ${disparus.length} retirées`);
  }
  console.log(`   distribution en ${Math.round((Date.now() - t0) / 1000)} s`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { config } = await import("dotenv");
  config({ path: ".env.local" });
  config({ path: ".env" });
  const { createClient } = await import("@libsql/client");
  await refaisDistribution(createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN }));
}
