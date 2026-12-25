import { schemaAlreadyThere } from "@/lib/db/schemaFastPath";
import { createClient, type Client } from "@libsql/client";

/**
 * Singleton libSQL/Turso client for the USERS database.
 *
 * Third database of the site, next to the anime cache (lib/db/turso.ts) and
 * the admin/ops one (lib/db/turso-admin.ts). Accounts live apart for the same
 * reason admin data does: credentials and user-owned payloads must never be
 * reachable through a mishap on the anime cache, and they get their own
 * backup/restore cycle.
 *
 * Env vars expected in `.env.local` and on both Vercel environments:
 *   TURSO_USERS_URL   = libsql://aniscroll-users-<org>.turso.io
 *   TURSO_USERS_TOKEN = <auth token from the Turso dashboard>
 *
 * Returns null when unset — every caller must then degrade gracefully
 * (accounts simply unavailable) rather than crash. That is what keeps a
 * misconfigured preview deploy from taking the whole site down.
 */

let client: Client | null = null;
let warned = false;

export function getUsersClient(): Client | null {
  if (client) return client;

  const url = process.env.TURSO_USERS_URL;
  const authToken = process.env.TURSO_USERS_TOKEN;

  if (!url) {
    if (!warned) {
      console.warn(
        "[turso-users] TURSO_USERS_URL not set — AniScroll accounts are inactive."
      );
      warned = true;
    }
    return null;
  }

  client = createClient({ url, authToken });
  return client;
}

/**
 * Create every table. Idempotent, safe on each cold boot, mirrors
 * lib/db/schema-users.sql. Same shape as ensureAdminSchema(): one execute per
 * statement so a parser quirk on one can't silently abort the batch.
 */
let schemaReady = false;
export async function ensureUsersSchema(): Promise<void> {
  if (schemaReady) return;
  const db = getUsersClient();
  if (!db) return;

  // Base deja migree : une lecture et c'est fini (cf. schemaFastPath).
  if (
    await schemaAlreadyThere(db, {
      tables: {
        users: ["anilist_token", "anilist_lists", "anilist_avatar_url", "profile_banner", "profile_layout", "profile_private", "session_version"],
        user_data: ["payload"],
        auth_tokens: ["token_hash"],
        auth_throttle: ["reset_at"],
        friends: ["friend_id"],
        friend_blocks: ["blocked_id"],
        sessions: ["push_id"],
      },
      indexes: ["idx_users_anilist", "idx_users_username", "idx_users_last_seen", "idx_tokens_user", "idx_friends_friend", "idx_users_anilist_lower", "idx_friend_blocks_blocked", "idx_sessions_user"],
      forbid: { users: /username_lower\s+TEXT\s+UNIQUE/i },
    })
  ) {
    schemaReady = true;
    return;
  }

  await db.execute(`
    CREATE TABLE IF NOT EXISTS users (
      id                TEXT PRIMARY KEY,
      tag               TEXT NOT NULL UNIQUE,
      username          TEXT,
      /* NOT unique, on purpose: the tag is what makes an identity unique, so
         two people may both be "Lucyd" — they are #000000 and #481902. See
         the rebuild below for tables created before this was decided. */
      username_lower    TEXT,
      email             TEXT,
      email_lower       TEXT UNIQUE,
      email_verified_at INTEGER,
      password_hash     TEXT,
      anilist_id        INTEGER UNIQUE,
      anilist_name      TEXT,
      avatar_url        TEXT,
      anilist_token     TEXT,
      anilist_lists     TEXT,
      anilist_avatar_url TEXT,
      profile_banner    TEXT,
      profile_layout    TEXT,
      role              TEXT NOT NULL DEFAULT 'user',
      status            TEXT NOT NULL DEFAULT 'active',
      created_at        INTEGER NOT NULL,
      last_seen_at      INTEGER NOT NULL
    )
  `);
  await db.execute(`
    CREATE TABLE IF NOT EXISTS user_data (
      user_id    TEXT NOT NULL,
      kind       TEXT NOT NULL,
      payload    TEXT NOT NULL,
      rev        INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, kind)
    )
  `);
  await db.execute(`
    CREATE TABLE IF NOT EXISTS auth_tokens (
      token_hash TEXT PRIMARY KEY,
      user_id    TEXT NOT NULL,
      kind       TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      used_at    INTEGER
    )
  `);
  await db.execute(`
    CREATE TABLE IF NOT EXISTS auth_throttle (
      key      TEXT PRIMARY KEY,
      count    INTEGER NOT NULL,
      reset_at INTEGER NOT NULL
    )
  `);
  /* Columns added after the table shipped. SQLite has no
     "ADD COLUMN IF NOT EXISTS", so the duplicate is the expected outcome on
     every boot but the first; anything else is a real error and is logged. */
  for (const column of [
    "anilist_token TEXT",
    "anilist_lists TEXT",
    // Kept apart from avatar_url, which belongs to the AniScroll account: see
    // lib/auth/avatar.ts.
    "anilist_avatar_url TEXT",
    // The banner the owner picked for their profile, `{url, animeId, title}`.
    // On the account and not in user_data because it is PUBLIC: every visitor
    // of /en/profile/<pseudo>-<tag> must see it, and user_data is the private
    // per-device backup. Empty means "follow the favourite anime".
    "profile_banner TEXT",
    /* La grille de widgets, `[{i,x,y,w,h}]`. Ici pour exactement la même raison
       que la bannière : elle est PUBLIQUE. Elle vivait dans la catégorie
       `prefs` de user_data, c'est-à-dire chez le LECTEUR — un visiteur voyait
       donc sa propre disposition, jamais celle du profil qu'il regardait. */
    "profile_layout TEXT",
    /* UNE COPIE, PAS LA SOURCE (26/11/2026) : le réglage « profil privé » vit
       dans Postgres (Prisma, userProfile.setting.private), et le lire coûtait
       les 2/3 du rendu du profil (~150 ms à chaud, ~1 s à froid). JSON
       `{k, p, at}` : le nom Prisma lu, la valeur, l'heure. NULL = inconnu = on
       relit Postgres. Remise à NULL avant ET après chaque écriture du réglage
       (pages/api/user/profile.js), et périmée au bout de 15 min quoi qu'il
       arrive (pages/en/profile/[user].tsx). */
    "profile_private TEXT",
    /* 29/11/2026 (V2-A-7) : incrémentée à chaque changement de mot de passe ;
       un jeton qui porte une autre valeur est périmé (lib/auth/sessionVersion).
       NULL = jamais changé = les jetons d'avant restent valides. */
    "session_version INTEGER",
  ]) {
    try {
      await db.execute(`ALTER TABLE users ADD COLUMN ${column}`);
    } catch (err) {
      if (!/duplicate column/i.test(String((err as any)?.message || err))) {
        console.error("[turso-users] migration", column, err);
      }
    }
  }

  /* The pseudo used to be UNIQUE. SQLite cannot drop a column constraint, and
     the implicit index it creates cannot be dropped either — the table has to
     be rebuilt. Guarded on the stored DDL, so this runs once and is a no-op on
     every boot afterwards. */
  try {
    const ddl = await db.execute(
      `SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'`
    );
    if (/username_lower\s+TEXT\s+UNIQUE/i.test(String(ddl.rows[0]?.sql || ""))) {
      const columns = `id, tag, username, username_lower, email, email_lower,
                       email_verified_at, password_hash, anilist_id, anilist_name,
                       avatar_url, anilist_token, anilist_lists,
                       anilist_avatar_url, role, status,
                       created_at, last_seen_at`;
      await db.batch(
        [
          `CREATE TABLE users_rebuild (
             id                TEXT PRIMARY KEY,
             tag               TEXT NOT NULL UNIQUE,
             username          TEXT,
             username_lower    TEXT,
             email             TEXT,
             email_lower       TEXT UNIQUE,
             email_verified_at INTEGER,
             password_hash     TEXT,
             anilist_id        INTEGER UNIQUE,
             anilist_name      TEXT,
             avatar_url        TEXT,
             anilist_token     TEXT,
             anilist_lists     TEXT,
             anilist_avatar_url TEXT,
             role              TEXT NOT NULL DEFAULT 'user',
             status            TEXT NOT NULL DEFAULT 'active',
             created_at        INTEGER NOT NULL,
             last_seen_at      INTEGER NOT NULL
           )`,
          `INSERT INTO users_rebuild (${columns}) SELECT ${columns} FROM users`,
          `DROP TABLE users`,
          `ALTER TABLE users_rebuild RENAME TO users`,
        ],
        "write"
      );
      console.info("[turso-users] users rebuilt without the unique pseudo");
    }
  } catch (err) {
    console.error("[turso-users] pseudo uniqueness migration", err);
  }

  await db.execute(
    `CREATE INDEX IF NOT EXISTS idx_users_anilist ON users(anilist_id)`
  );
  await db.execute(
    `CREATE INDEX IF NOT EXISTS idx_users_username ON users(username_lower)`
  );
  await db.execute(
    `CREATE INDEX IF NOT EXISTS idx_users_last_seen ON users(last_seen_at)`
  );
  await db.execute(
    `CREATE INDEX IF NOT EXISTS idx_tokens_user ON auth_tokens(user_id, kind)`
  );

  /* LES AMIS (03/11/2026, Luc) : réciproques, sur demande acceptée. DEUX
     lignes par paire, une par personne, pour que « mes amis » soit une lecture
     sur la clé (`user_id = ?`) et jamais un OR sur deux colonnes.
       state = 'out'    : user_id a demandé friend_id
               'in'     : friend_id a demandé user_id
               'friend' : accepté des deux côtés
     Les invités n'ont pas de ligne `users`, donc pas d'amis (choix de Luc). */
  await db.execute(`
    CREATE TABLE IF NOT EXISTS friends (
      user_id    TEXT NOT NULL,
      friend_id  TEXT NOT NULL,
      state      TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, friend_id)
    )
  `);
  /* Pour les fusions et suppressions de compte (l'autre côté de la paire). */
  await db.execute(
    `CREATE INDEX IF NOT EXISTS idx_friends_friend ON friends(friend_id)`
  );
  /* LES BLOCAGES (V2-A-14, 29/11/2026) : à sens unique, une ligne par blocage.
     À part de `friends` : la personne bloquée peut y garder sa demande « out »
     orpheline (elle la voit comme ignorée), sans que rien ne le lui dise. */
  await db.execute(`
    CREATE TABLE IF NOT EXISTS friend_blocks (
      user_id    TEXT NOT NULL,
      blocked_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, blocked_id)
    )
  `);
  await db.execute(
    `CREATE INDEX IF NOT EXISTS idx_friend_blocks_blocked ON friend_blocks(blocked_id)`
  );
  /* OU LE COMPTE EST CONNECTE (25/12/2026) : lib/auth/sessions.ts. */
  await db.execute(`
    CREATE TABLE IF NOT EXISTS sessions (
      id           TEXT PRIMARY KEY,
      user_id      TEXT NOT NULL,
      nom          TEXT NOT NULL,
      sorte        TEXT NOT NULL,
      created_at   INTEGER NOT NULL,
      seen_at      INTEGER NOT NULL,
      confirmed_at INTEGER,
      revoked_at   INTEGER,
      push_id      TEXT
    )
  `);
  await db.execute(`CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id, seen_at)`);
  /* Chercher un ami par son nom AniList (lib/auth/friends.ts, byName). */
  await db.execute(
    `CREATE INDEX IF NOT EXISTS idx_users_anilist_lower ON users(lower(anilist_name))`
  );

  schemaReady = true;
}

/** The users DB, schema ensured — or null when it is not configured. The one
 *  entry point of lib/auth/{users,tokens,userData}. */
export async function usersDb(): Promise<Client | null> {
  const client = getUsersClient();
  if (!client) return null;
  await ensureUsersSchema();
  return client;
}
