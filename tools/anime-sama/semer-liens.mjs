#!/usr/bin/env node
/**
 * Verse dans `as_lien` (lib/db/asLien.ts) les adresses reelles que la copie
 * nocturne connait deja (4e element de chaque lien d'as_panneau). Aucun appel a
 * anime-sama. Rejouable. `--ecrire` pour ecrire ; sans lui, compte seulement.
 */
import "dotenv/config";
import { createClient } from "@libsql/client";
const db = createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });
const r = await db.execute("SELECT liens FROM as_panneau");
const vrais = new Map();
let reperes = 0;
for (const x of r.rows) {
  let j = {};
  try { j = JSON.parse(String(x.liens)); } catch { continue; }
  for (const l of Object.values(j).flat()) {
    const n = /\/aslien\/(\d+)$/.exec(l?.[0] || "")?.[1];
    if (!n) continue;
    reperes++;
    if (/^https?:\/\//.test(l[3] || "") && l[1] !== "mort") vrais.set(Number(n), l[3]);
  }
}
console.log(`${r.rows.length} panneaux lus, ${reperes} reperes, ${vrais.size} adresses connues`);
if (process.argv.includes("--ecrire")) {
  await db.execute("CREATE TABLE IF NOT EXISTS as_lien (n INTEGER PRIMARY KEY, u TEXT NOT NULL, vu_ms INTEGER NOT NULL)");
  const tout = [...vrais];
  for (let i = 0; i < tout.length; i += 500)
    await db.batch(tout.slice(i, i + 500).map(([n, u]) => ({ sql: "INSERT INTO as_lien (n, u, vu_ms) VALUES (?, ?, ?) ON CONFLICT(n) DO NOTHING", args: [n, u, Date.now()] })), "write");
  console.log("as_lien :", (await db.execute("SELECT count(*) c FROM as_lien")).rows[0].c, "lignes");
}
