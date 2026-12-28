import { createClient, type Client } from "@libsql/client";
import { schemaAlreadyThere } from "./schemaFastPath";

/**
 * La base des NOTIFICATIONS (`aniscroll-notifs`), a part des comptes : la tache GitHub qui
 * detecte les sorties et envoie les push n'a de cles que pour elle et le catalogue, jamais
 * pour les e-mails, mots de passe ou jetons (aniscroll-users). `user_id` est l'identifiant
 * interne du compte ; aucun nom, aucune adresse ici.
 *
 * Env : TURSO_NOTIFS_URL, TURSO_NOTIFS_TOKEN. Absents : `null`, et les notifications
 * disent « indisponibles » sans rien casser d'autre.
 */
const TABLES = [
  /* Un appareil abonne. `id` = empreinte de l'adresse d'envoi : se reabonner ne cree pas
     de doublon, et l'adresse (qui suffit a envoyer) ne sort jamais du serveur. */
  `CREATE TABLE IF NOT EXISTS appareils (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL, adresse TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL,
    origine TEXT NOT NULL, nom TEXT NOT NULL, sorte TEXT NOT NULL, langue TEXT NOT NULL, fuseau TEXT,
    actif INTEGER NOT NULL DEFAULT 1, echecs INTEGER NOT NULL DEFAULT 0, cree_le INTEGER NOT NULL, vu_le INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_appareils_user ON appareils(user_id)`,
  /* La cloche. La cle primaire interdit de signaler deux fois le meme fait. */
  `CREATE TABLE IF NOT EXISTS boite (
    user_id TEXT NOT NULL, cle TEXT NOT NULL, genre TEXT NOT NULL, ani_id INTEGER, donnees TEXT NOT NULL,
    cree_le INTEGER NOT NULL, lu_le INTEGER, pousse_le INTEGER, retenu INTEGER NOT NULL DEFAULT 0,
    retire_le INTEGER, maj INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, cle)
  ) WITHOUT ROWID`,
  `CREATE INDEX IF NOT EXISTS idx_boite_date ON boite(user_id, cree_le)`,
  `CREATE TABLE IF NOT EXISTS reglages (user_id TEXT PRIMARY KEY, donnees TEXT NOT NULL, maj INTEGER NOT NULL) WITHOUT ROWID`,
  /* La liste, reduite a {anime: [statut, vus]}. */
  `CREATE TABLE IF NOT EXISTS suivi (user_id TEXT PRIMARY KEY, donnees TEXT NOT NULL, empreinte TEXT NOT NULL, maj INTEGER NOT NULL)`,
  /* « Ajouter un rappel » : un episode, son heure. `dits` = les appareils qui l'ont deja montre. */
  `CREATE TABLE IF NOT EXISTS rappels (
    user_id TEXT NOT NULL, ani_id INTEGER NOT NULL, ep INTEGER NOT NULL, sort_le INTEGER NOT NULL,
    donnees TEXT NOT NULL, dits TEXT, cree_le INTEGER NOT NULL,
    PRIMARY KEY (user_id, ani_id)
  ) WITHOUT ROWID`,
  `CREATE INDEX IF NOT EXISTS idx_rappels_sortie ON rappels(sort_le)`,
  `CREATE TABLE IF NOT EXISTS etat (k TEXT PRIMARY KEY, v TEXT NOT NULL)`,
];

/** Colonnes venues apres la creation de la base (24/12/2026) : l'historique, et la date du
    dernier changement pour ne relire que lui. */
const AJOUTS = [
  "ALTER TABLE boite ADD COLUMN retire_le INTEGER",
  "ALTER TABLE boite ADD COLUMN maj INTEGER NOT NULL DEFAULT 0",
  "ALTER TABLE appareils ADD COLUMN surnom TEXT", // le nom choisi (25/12/2026) ; `nom` se reecrit seul
];
const INDEX_MAJ = "CREATE INDEX IF NOT EXISTS idx_boite_maj ON boite(user_id, maj)";

/** Tout ce qui est range par compte. */
const PAR_COMPTE = ["appareils", "boite", "reglages", "suivi", "rappels"];

let client: Client | null = null;
let pret: Promise<void> | null = null;

export async function notifsDb(): Promise<Client | null> {
  const url = process.env.TURSO_NOTIFS_URL;
  if (!url) return null;
  client ??= createClient({ url, authToken: process.env.TURSO_NOTIFS_TOKEN });
  pret ??= prepare(client).catch((e) => {
    pret = null; // reessaye a la demande suivante
    throw e;
  });
  await pret;
  return client;
}

async function prepare(db: Client) {
  const la = await schemaAlreadyThere(db, {
    tables: {
      appareils: ["fuseau", "vu_le", "surnom"],
      boite: ["retenu", "retire_le", "maj"],
      reglages: ["donnees"],
      suivi: ["empreinte"],
      etat: ["v"],
      rappels: ["dits"],
    },
    indexes: ["idx_appareils_user", "idx_boite_date", "idx_boite_maj", "idx_rappels_sortie"],
  });
  if (la) return;
  for (const sql of TABLES) await db.execute(sql);
  for (const sql of AJOUTS)
    await db.execute(sql).catch((e) => {
      if (!/duplicate column/i.test(String(e?.message))) throw e;
    });
  await db.execute(INDEX_MAJ);
}

/** Tout ce qu'on garde d'un compte. A la suppression du compte. */
export async function oublieNotifs(userId: string): Promise<void> {
  const db = await notifsDb();
  if (!db) return;
  await db.batch(
    PAR_COMPTE.map((t) => ({ sql: `DELETE FROM ${t} WHERE user_id = ?`, args: [userId] })),
    "write",
  );
}

/** Un compte en absorbe un autre : ses appareils et sa cloche suivent. Les reglages et le
    suivi de l'arrivee gagnent ; ceux du depart ne servent que s'il n'y en avait pas. */
export async function deplaceNotifs(de: string, vers: string): Promise<void> {
  const db = await notifsDb();
  if (!db) return;
  await db.batch(
    PAR_COMPTE.map((t) => ({ sql: `UPDATE OR IGNORE ${t} SET user_id = ? WHERE user_id = ?`, args: [vers, de] })),
    "write",
  );
  await oublieNotifs(de);
}
