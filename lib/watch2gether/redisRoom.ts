// Watch 2gether — Redis-backed ephemeral room state.
//
// All state lives in the project's existing Redis (ioredis via REDIS_URL,
// see lib/redis.ts). NO Vercel KV / Vercel database is used.
//
// Key design (prefix `w2g:`):
//   w2g:room:{id}            Hash   playback snapshot (source of truth for joiners)
//   w2g:room:{id}:members    Set    member userIds currently present
//   w2g:presence:{id}:{uid}  String JSON {name,image} — heartbeat key, short TTL
//   w2g:chat:{id}            List   recent chat messages (capped), JSON entries
//   w2g:channel:{id}         Pub/Sub channel for live event fan-out

import { redis } from "@/lib/redis";
import { getAblyRest, ablyChannelName } from "./ably";
import type { ChatMessage, Member, PartyEvent, RoomSnapshot } from "./types";
import { PRESENCE_TTL } from "./types";
import { positionA } from "./etatSalon";

// Re-export the shared types so existing `from "@/lib/watch2gether/redisRoom"`
// type imports (API routes) keep working. The canonical home is ./types, which
// is dependency-free so client code never reaches `ioredis` through it.
export type { ChatMessage, Member, PartyEvent, PartyEventType, RoomSnapshot } from "./types";

export const ROOM_TTL = 6 * 60 * 60; // 6h
// PRESENCE_TTL (./types) — short, refreshed by the client heartbeat. Its
// expiry no longer REMOVES a member; it only flips them to "offline" (e.g. a
// phone that went to sleep). Membership itself is durable (see MEMBER_TTL).
// Membership safety net. A member stays in the room (avatar shown, slot kept)
// even while offline — through phone sleep, a backgrounded tab, etc. They're
// only removed on an explicit leave / kick / ban, OR if no heartbeat has
// arrived for MEMBER_TTL (a missed `pagehide` beacon from a real departure /
// crash). 5 min comfortably covers a sleeping phone while still reaping ghosts.
export const MEMBER_TTL_MS = 5 * 60 * 1000; // 5 min
export const CHAT_MAX = 100;
/** Chaque membre coûte des commandes Redis à chaque battement. */
export const MAX_MEMBERS = 50;

const roomKey = (id: string) => `w2g:room:${id}`;
const membersKey = (id: string) => `w2g:room:${id}:members`;
const orderKey = (id: string) => `w2g:room:${id}:order`;
const bansKey = (id: string) => `w2g:room:${id}:bans`;
const mutesKey = (id: string) => `w2g:room:${id}:mutes`;
const pbBlockKey = (id: string) => `w2g:room:${id}:pbblock`;
const presenceKey = (id: string, uid: string) => `w2g:presence:${id}:${uid}`;
// Durable per-member profile (name/image) that survives presence-key expiry, so
// a sleeping member's avatar/name still render. Hash: userId -> JSON.
const profilesKey = (id: string) => `w2g:room:${id}:profiles`;
// Last-seen wall-clock (ms) per member, for the MEMBER_TTL safety prune. Zset:
// userId -> lastSeenMs. Distinct from `order` (first-seen, never bumped).
const seenKey = (id: string) => `w2g:room:${id}:seen`;
// Members reaped for inactivity (no heartbeat for MEMBER_TTL). One-shot: the
// next (re)connect is rejected with an "inactive" notice and the flag is
// consumed, so a deliberate manual rejoin afterwards succeeds. Set, room TTL.
const inactiveKey = (id: string) => `w2g:room:${id}:inactive`;
const chatKey = (id: string) => `w2g:chat:${id}`;

function assertRedis() {
  if (!redis) throw new Error("REDIS_URL is not configured — Watch2gether is unavailable");
}

/** A room id is a 4-5 digit code (allocateRoomId may extend to 5 on collision).
 *  Validating it in routes keeps malicious/oversized ids out of Redis keys. */
export function isValidRoomId(id: unknown): id is string {
  return typeof id === "string" && /^\d{4,5}$/.test(id);
}

/** Random 4-digit room code (0000–9999), usable both as the URL id and as the
 *  manual join code. */
function random4(): string {
  const n = require("crypto").randomInt(0, 10000) as number;
  return String(n).padStart(4, "0");
}

/** Allocate an unused 4-digit room code. Retries on collision; falls back to a
 *  longer code in the (very unlikely) event the 4-digit space is saturated. */
export async function allocateRoomId(): Promise<string> {
  assertRedis();
  for (let i = 0; i < 12; i++) {
    const code = random4();
    if ((await redis.exists(roomKey(code))) === 0) return code;
  }
  // Extremely unlikely: extend the space rather than fail.
  return `${random4()}${require("crypto").randomInt(0, 10)}`;
}

export async function createRoom(
  roomId: string,
  init: Pick<RoomSnapshot, "aniId" | "epiNumber" | "dub" | "server" | "hostId"> &
    Partial<RoomSnapshot>,
): Promise<void> {
  assertRedis();
  const snapshot: RoomSnapshot = {
    aniId: String(init.aniId),
    epiNumber: String(init.epiNumber),
    dub: !!init.dub,
    server: String(init.server || ""),
    position: Number(init.position || 0),
    paused: init.paused ?? true,
    rate: Number(init.rate || 1),
    hostId: String(init.hostId),
    updatedAt: Date.now(),
    positionAt: Date.now(),
    locked: false,
    // Default true (native servers / older callers); only an iframe-embed create
    // with no readable <video> sets this false to mark position 0 as "unknown".
    positionKnown: init.positionKnown !== false,
  };
  await redis.hset(roomKey(roomId), serialize(snapshot));
  await redis.expire(roomKey(roomId), ROOM_TTL);
}

export async function roomExists(roomId: string): Promise<boolean> {
  assertRedis();
  return (await redis.exists(roomKey(roomId))) === 1;
}

/** True only if the user is ACTIVELY present (has a live presence key), not
 *  merely lingering in the members set. Used for the locked-room gate so a stale
 *  set entry (e.g. a reused 4-digit room code) can't let a non-member back in. */
/** True if the user belongs to the room — based on the DURABLE member set, not
 *  the short online presence key. A member whose phone is asleep (presence
 *  expired) is still a member, so a locked-room gate must not 403 them out when
 *  their device wakes and reconnects. */
export async function isMember(roomId: string, userId: string): Promise<boolean> {
  assertRedis();
  return (await redis.sismember(membersKey(roomId), userId)) === 1;
}

/** À n'appeler que pour un NON-membre : un membre garde toujours sa place. */
export async function isRoomFull(roomId: string): Promise<boolean> {
  assertRedis();
  return (await redis.scard(membersKey(roomId))) >= MAX_MEMBERS;
}

/** True if the user is in the room's member set OR actively present. Used to
 *  gate event emission (chat/playback): tolerant of brief presence-key gaps for
 *  a legitimate member, while still rejecting someone who never joined (e.g. a
 *  room-code brute-forcer). */
export async function canEmit(roomId: string, userId: string): Promise<boolean> {
  assertRedis();
  if ((await redis.sismember(membersKey(roomId), userId)) === 1) return true;
  return (await redis.exists(presenceKey(roomId, userId))) === 1;
}

/** The room hash → a snapshot. Extracted so the batched gate below decodes it
 *  exactly the same way as `getSnapshot`, rather than growing a second copy. */
function snapshotFromHash(h: Record<string, string>): RoomSnapshot {
  const lecture = {
    position: Number(h.position) || 0,
    paused: h.paused === "true",
    rate: Number(h.rate) || 1,
    positionKnown: h.positionKnown !== "false",
  };
  return {
    aniId: h.aniId,
    epiNumber: h.epiNumber,
    dub: h.dub === "true",
    server: h.server,
    ...lecture,
    // La position de MAINTENANT, pas celle du dernier geste.
    position: positionA(lecture, Number(h.positionAt) || 0),
    hostId: h.hostId,
    updatedAt: Number(h.updatedAt) || 0,
    locked: h.locked === "true",
  } as RoomSnapshot;
}

export async function getSnapshot(roomId: string): Promise<RoomSnapshot | null> {
  assertRedis();
  const h = await redis.hgetall(roomKey(roomId));
  if (!h || Object.keys(h).length === 0) return null;
  return snapshotFromHash(h);
}

/** Apply a partial update to the snapshot and bump TTL. */
export async function setSnapshotPartial(
  roomId: string,
  fields: Partial<RoomSnapshot>,
): Promise<void> {
  assertRedis();
  const merged = { ...fields, updatedAt: Date.now(), ...(fields.position !== undefined ? { positionAt: Date.now() } : {}) };
  await redis.hset(roomKey(roomId), serialize(merged));
  await redis.expire(roomKey(roomId), ROOM_TTL);
}

export async function addMember(roomId: string, member: Member): Promise<void> {
  assertRedis();
  await redis.sadd(membersKey(roomId), member.userId);
  await redis.expire(membersKey(roomId), ROOM_TTL);
  // Track join order (NX = keep the first join time) for host transfer + render
  // order. This timestamp is NEVER bumped afterwards, so a member who goes
  // offline and comes back keeps their original slot.
  await redis.zadd(orderKey(roomId), "NX", Date.now(), member.userId);
  await redis.expire(orderKey(roomId), ROOM_TTL);
  // A successful (re)join clears any lingering inactivity flag so they're not
  // wrongly told "removed for inactivity" on a later reconnect.
  await redis.srem(inactiveKey(roomId), member.userId);
  await touchPresence(roomId, member);
}

/** Remove a member. If they were the host, transfer host to the oldest remaining
 *  member. Returns the (possibly new) hostId, or null if the room is now empty. */
export async function removeMember(
  roomId: string,
  userId: string,
): Promise<string | null> {
  assertRedis();
  await redis.srem(membersKey(roomId), userId);
  await redis.zrem(orderKey(roomId), userId);
  await redis.zrem(seenKey(roomId), userId);
  await redis.hdel(profilesKey(roomId), userId);
  await redis.del(presenceKey(roomId, userId));
  // Explicit removal (leave/kick/ban) isn't an inactivity reap — drop any
  // inactive flag so a rejoin reports the right reason (or just succeeds).
  await redis.srem(inactiveKey(roomId), userId);

  const currentHost = await getHostId(roomId);
  if (currentHost && currentHost === userId) {
    const next = await oldestMember(roomId);
    if (next) {
      await setHost(roomId, next);
      return next;
    }
    return null; // room emptied — host stays recorded but nobody's present
  }
  return currentHost;
}

/** The earliest-joined member to inherit the host role. Prefers the oldest
 *  member who is ONLINE (a sleeping member shouldn't silently become host and
 *  freeze playback control); falls back to the oldest overall if nobody is
 *  currently online. Null when the room is empty. */
export async function oldestMember(roomId: string): Promise<string | null> {
  assertRedis();
  const ordered = await redis.zrange(orderKey(roomId), 0, -1);
  if (!ordered.length) return null;
  for (const id of ordered) {
    if ((await redis.exists(presenceKey(roomId, id))) === 1) return id;
  }
  return ordered[0];
}

export async function getHostId(roomId: string): Promise<string | null> {
  assertRedis();
  return (await redis.hget(roomKey(roomId), "hostId")) || null;
}

// ── Inactivity reap marker ──
// The flag itself is written inline by listMembers when it reaps a stale member
// (see `inactiveGhosts`). These two helpers read it back from the join / stream
// gates.
/** Consume the inactivity flag: returns true if the user was reaped for
 *  inactivity (and clears it, so a deliberate manual rejoin afterwards works). */
export async function consumeInactive(roomId: string, userId: string): Promise<boolean> {
  assertRedis();
  const removed = await redis.srem(inactiveKey(roomId), userId);
  return removed === 1;
}

/** Peek the inactivity flag WITHOUT consuming it (for the SSE stream gate, which
 *  must not race-consume the flag the join route needs to report the reason). */
/**
 * Every gate a per-request handler needs, in ONE command.
 *
 * The heartbeat route asked five questions in a row — does the room exist, is
 * this user banned, are they a member, are they flagged inactive, what is the
 * room showing — and each was its own HTTPS round-trip because over REST there
 * is nothing to multiplex. They are independent, so the sequencing bought only
 * latency and quota, on a request that repeats every five seconds per viewer.
 *
 * `roomExists` is not in the batch because it asks the SAME key as the snapshot:
 * an empty hash already means "no room". It was a whole extra command spent
 * re-learning what the next one returned.
 */
export async function readRoomGate(
  roomId: string,
  userId: string,
): Promise<{
  snapshot: RoomSnapshot | null;
  exists: boolean;
  banned: boolean;
  member: boolean;
  inactive: boolean;
}> {
  assertRedis();
  const [hash, banned, member, inactive] = (await redis
    .pipeline()
    .hgetall(roomKey(roomId))
    .sismember(bansKey(roomId), userId)
    .sismember(membersKey(roomId), userId)
    .sismember(inactiveKey(roomId), userId)
    .exec()) as [Record<string, string> | null, number, number, number];

  const exists = !!hash && Object.keys(hash).length > 0;
  return {
    snapshot: exists ? snapshotFromHash(hash as Record<string, string>) : null,
    exists,
    banned: banned === 1,
    member: member === 1,
    inactive: inactive === 1,
  };
}

export async function setHost(roomId: string, userId: string): Promise<void> {
  assertRedis();
  await redis.hset(roomKey(roomId), { hostId: userId, updatedAt: String(Date.now()) });
  await redis.expire(roomKey(roomId), ROOM_TTL);
  // A host can't be muted or playback-blocked — clear any such flag on promotion
  // (whether via explicit transfer or automatic succession when the host leaves).
  await redis.srem(mutesKey(roomId), userId);
  await redis.srem(pbBlockKey(roomId), userId);
}

// ── Bans ──
// Bans live in a Set tied to the room's lifetime: when the room key/TTL lapses
// (everyone left, room disbanded), the ban set expires too — so a freshly
// created room with the same code starts with a clean slate.
export async function banMember(roomId: string, userId: string): Promise<void> {
  assertRedis();
  await redis.sadd(bansKey(roomId), userId);
  await redis.expire(bansKey(roomId), ROOM_TTL);
}

export async function isBanned(roomId: string, userId: string): Promise<boolean> {
  assertRedis();
  return (await redis.sismember(bansKey(roomId), userId)) === 1;
}

// ── Mutes ──
// A muted member stays in the room but the event route rejects their chat. The
// mute set is tied to the room TTL like bans.
export async function setMute(roomId: string, userId: string, muted: boolean): Promise<void> {
  assertRedis();
  if (muted) {
    await redis.sadd(mutesKey(roomId), userId);
    await redis.expire(mutesKey(roomId), ROOM_TTL);
  } else {
    await redis.srem(mutesKey(roomId), userId);
  }
}

export async function isMuted(roomId: string, userId: string): Promise<boolean> {
  assertRedis();
  return (await redis.sismember(mutesKey(roomId), userId)) === 1;
}

export async function getMutes(roomId: string): Promise<Set<string>> {
  assertRedis();
  return new Set(await redis.smembers(mutesKey(roomId)));
}

// ── Per-member playback block ──
// A blocked member stays in the room but the event route rejects their playback
// events (play/pause/seek/episode/server). Tied to the room TTL like mutes.
export async function setPlaybackBlock(
  roomId: string,
  userId: string,
  blocked: boolean,
): Promise<void> {
  assertRedis();
  if (blocked) {
    await redis.sadd(pbBlockKey(roomId), userId);
    await redis.expire(pbBlockKey(roomId), ROOM_TTL);
  } else {
    await redis.srem(pbBlockKey(roomId), userId);
  }
}

export async function isPlaybackBlocked(roomId: string, userId: string): Promise<boolean> {
  assertRedis();
  return (await redis.sismember(pbBlockKey(roomId), userId)) === 1;
}

export async function getPlaybackBlocks(roomId: string): Promise<Set<string>> {
  assertRedis();
  return new Set(await redis.smembers(pbBlockKey(roomId)));
}

// ── Room settings (host-only flags stored in the room hash) ──
export async function setRoomFlags(
  roomId: string,
  flags: Partial<Pick<RoomSnapshot, "locked">>,
): Promise<void> {
  assertRedis();
  const out: Record<string, string> = { updatedAt: String(Date.now()) };
  if (typeof flags.locked === "boolean") out.locked = String(flags.locked);
  await redis.hset(roomKey(roomId), out);
  await redis.expire(roomKey(roomId), ROOM_TTL);
}

/** Acquire a short-lived per-room throttle lock. Returns true to the FIRST
 *  caller within the window, false to the rest. Used so that only one heartbeat
 *  per window triggers the (relatively heavy) prune+broadcast of the member
 *  list — keeping departed members from lingering without spamming the channel
 *  on every client's heartbeat. */
export async function acquireThrottle(roomId: string, key: string, seconds: number): Promise<boolean> {
  assertRedis();
  const res = await redis.set(`w2g:throttle:${roomId}:${key}`, "1", "EX", seconds, "NX");
  return res === "OK";
}

/** Refresh a member's presence (online flag), durable profile and last-seen
 *  timestamp (heartbeat). */
export async function touchPresence(
  roomId: string,
  member: Member,
  opts: { light?: boolean } = {},
): Promise<void> {
  assertRedis();
  const now = Date.now();
  const profile = JSON.stringify({ name: member.name, image: member.image || "" });
  /* LIGHT beat — for a caller already in the member set (addMember wrote the
     profile, the set, the join order and their TTLs at join time). Only the two
     things a heartbeat actually has to move: the ONLINE flag (PRESENCE_TTL) and
     the last-seen score the MEMBER_TTL reap reads. Upstash bills each command
     of a pipeline, so 9 → 2 per beat per participant. The full refresh still
     runs on some beats (see presence.ts), which keeps the 6 h TTLs alive and
     picks up a changed name / avatar. */
  if (opts.light) {
    await redis
      .pipeline()
      .set(presenceKey(roomId, member.userId), profile, "EX", PRESENCE_TTL)
      .zadd(seenKey(roomId), now, member.userId)
      .exec();
    return;
  }
  /* NINE commands, one round-trip.

     These nine awaits were nine sequential HTTPS requests to Upstash, and nine
     billed commands — for one heartbeat, which every participant sends. None of them depends on the result of the one before, so the
     sequencing bought nothing but latency and quota. The shim exposes a pipeline
     for exactly this (lib/redisRest.ts). Order within the batch is preserved,
     so the semantics below are unchanged. */
  await redis
    .pipeline()
    // ONLINE flag — short TTL; its expiry only flips the member to offline.
    .set(presenceKey(roomId, member.userId), profile, "EX", PRESENCE_TTL)
    // DURABLE profile — survives the online flag so a sleeping member still renders.
    .hset(profilesKey(roomId), member.userId, profile)
    .expire(profilesKey(roomId), ROOM_TTL)
    .sadd(membersKey(roomId), member.userId)
    .expire(membersKey(roomId), ROOM_TTL)
    // Keep this member in the join-order zset (NX = preserve their first-seen
    // time so render order is stable across offline/online transitions).
    .zadd(orderKey(roomId), "NX", now, member.userId)
    .expire(orderKey(roomId), ROOM_TTL)
    // Bump last-seen (NOT NX — this one DOES advance) for the MEMBER_TTL prune.
    .zadd(seenKey(roomId), now, member.userId)
    .expire(seenKey(roomId), ROOM_TTL)
    .exec();
}

/** Reap members who've been offline past MEMBER_TTL (a missed departure beacon /
 *  a phone asleep too long) and flag the genuinely-inactive ones so their next
 *  reconnect gets the "removed for inactivity" notice. Returns the userIds newly
 *  flagged as inactive.
 *
 *  This MUST run at the start of join/stream/presence: otherwise a solo or quiet
 *  room never triggers `listMembers` while a phone sleeps, so the flag is never
 *  set, and the waking client rejoins silently (the bug this fixes). */
export async function reapInactiveMembers(roomId: string): Promise<string[]> {
  assertRedis();
  const ordered = await redis.zrange(orderKey(roomId), 0, -1);
  if (!ordered.length) return [];
  const now = Date.now();
  // The last-seen scores and the profile hash, in one round-trip.
  const [seenFlat, profiles] = (await redis
    .pipeline()
    .zrange(seenKey(roomId), 0, -1, "WITHSCORES")
    .hgetall(profilesKey(roomId))
    .exec()) as [string[], Record<string, string> | null];
  const lastSeen = new Map<string, number>();
  for (let i = 0; i < (seenFlat?.length ?? 0); i += 2) {
    lastSeen.set(seenFlat[i], Number(seenFlat[i + 1]) || 0);
  }

  /* One MGET instead of one EXISTS per member.

     The old loop awaited `exists` per user, serially, so a room of N cost N
     round-trips here — and this function runs on EVERY presence heartbeat, then
     again inside listMembers. A presence key holds a JSON profile, so a non-null
     value is exactly what `exists` was testing. */
  const presenceVals = await redis.mget(
    ...ordered.map((userId) => presenceKey(roomId, userId)),
  );
  const onlineSet = new Set(
    ordered.filter((_, i) => presenceVals[i] != null),
  );

  const ghosts: string[] = [];
  const inactiveGhosts: string[] = [];
  for (const userId of ordered) {
    if (onlineSet.has(userId)) continue;
    const seen = lastSeen.get(userId);
    const hasProfile = !!profiles?.[userId];
    const stale = seen !== undefined && now - seen > MEMBER_TTL_MS;
    const unknown = seen === undefined && !hasProfile;
    if (stale || unknown) {
      ghosts.push(userId);
      if (stale) inactiveGhosts.push(userId); // genuine inactivity (not migration junk)
    }
  }
  if (ghosts.length) {
    const pipe = redis
      .pipeline()
      .srem(membersKey(roomId), ...ghosts)
      .zrem(orderKey(roomId), ...ghosts)
      .zrem(seenKey(roomId), ...ghosts)
      .hdel(profilesKey(roomId), ...ghosts);
    if (inactiveGhosts.length) {
      pipe
        .sadd(inactiveKey(roomId), ...inactiveGhosts)
        .expire(inactiveKey(roomId), ROOM_TTL);
    }
    await pipe.exec();
    // If the host timed out, hand the crown to the oldest remaining member so the
    // room isn't left hostless (mirrors removeMember's succession).
    const host = await getHostId(roomId);
    if (host && ghosts.includes(host)) {
      const next = await oldestMember(roomId);
      if (next) await setHost(roomId, next);
    }
  }
  return inactiveGhosts;
}

/** Build the member list. Membership is DURABLE: a member stays (avatar shown,
 *  slot kept) while offline — through sleep / a backgrounded tab — and is only
 *  dropped on explicit leave/kick/ban OR when no heartbeat has arrived for
 *  MEMBER_TTL_MS (a missed departure beacon / crash). The `online` flag tracks
 *  whether the short presence key is still live, so the UI can dim sleepers. */
export async function listMembers(roomId: string): Promise<Member[]> {
  assertRedis();
  // First prune + flag anyone who's timed out, so the list below only contains
  // live (online or recently-seen) members and the inactivity flags are current.
  await reapInactiveMembers(roomId);

  // Iterate in join order (oldest first) — this is the stable render order, and
  // it survives offline/online because the order zset is never re-stamped.
  const ordered = await redis.zrange(orderKey(roomId), 0, -1);
  if (!ordered.length) return [];

  /* Four independent reads, one round-trip — they were four awaits in a row.
     `getHostId` / `getMutes` / `getPlaybackBlocks` are inlined here rather than
     called: their bodies are a single command each, and calling them is what
     forced the sequencing. */
  const [profiles, hostId, muteList, pbList] = (await redis
    .pipeline()
    .hgetall(profilesKey(roomId))
    .hget(roomKey(roomId), "hostId")
    .smembers(mutesKey(roomId))
    .smembers(pbBlockKey(roomId))
    .exec()) as [
    Record<string, string> | null,
    string | null,
    string[],
    string[],
  ];
  const mutes = new Set(muteList || []);
  const pbBlocks = new Set(pbList || []);

  /* One MGET for every member's presence key. It replaces BOTH per-member
     commands the loop used to issue — the `exists` probe and the `get` fallback
     for a member with no durable profile — because the value IS the profile. */
  const presenceVals = await redis.mget(
    ...ordered.map((userId) => presenceKey(roomId, userId)),
  );

  const members: Member[] = [];
  for (let i = 0; i < ordered.length; i++) {
    const userId = ordered[i];
    const presence = presenceVals[i];
    const online = presence != null;
    // Durable profile (survives presence expiry); fall back to the online key.
    let raw = profiles?.[userId];
    if (!raw) raw = presence || "";
    let name = "";
    let image = "";
    try {
      const p = JSON.parse(raw);
      name = p.name;
      image = p.image;
    } catch {
      /* missing profile — keep the member but with empty name/image */
    }
    members.push({
      userId,
      name,
      image,
      isHost: userId === hostId,
      muted: mutes.has(userId),
      playbackBlocked: pbBlocks.has(userId),
      online,
    });
  }
  return members;
}

export async function pushChat(roomId: string, msg: ChatMessage): Promise<void> {
  assertRedis();
  await redis.rpush(chatKey(roomId), JSON.stringify(msg));
  await redis.ltrim(chatKey(roomId), -CHAT_MAX, -1);
  await redis.expire(chatKey(roomId), ROOM_TTL);
}

export async function getChat(roomId: string): Promise<ChatMessage[]> {
  assertRedis();
  const raw = await redis.lrange(chatKey(roomId), 0, -1);
  return raw
    .map((r) => {
      try {
        return JSON.parse(r) as ChatMessage;
      } catch {
        return null;
      }
    })
    .filter(Boolean) as ChatMessage[];
}

/** Fan-out an event to all subscribers of the room.
 *
 *  Dual transport during migration: published to Ably (the new managed-WebSocket
 *  transport the browser listens on) AND to Redis pub/sub (the legacy SSE
 *  fallback, pages/api/v2/watch2gether/stream.ts). Once the SSE route is removed
 *  the Redis publish can go too. The Ably publish is fire-and-forget so a slow
 *  Ably round-trip never delays the API response that triggered the event. */
export async function publishEvent(roomId: string, event: PartyEvent): Promise<void> {
  // Ably is now the only transport. The Redis PUBLISH that used to follow was
  // for the SSE fallback, and it was AWAITED "to preserve ordering for any
  // remaining SSE listeners" — there are none: the route that subscribed
  // (pages/api/v2/watch2gether/stream.ts) is gone, and it could not have worked
  // anyway, since its subscriber opened a native connection on port 6379, which
  // this network blocks. So every chat message, play, pause and seek paid an
  // awaited Upstash command to publish into a channel nobody was listening to.
  //
  // `assertRedis()` went with it: this function no longer touches Redis, and
  // throwing here would have failed a moderation action for a store it does not
  // use.
  //
  // The Ably publish is now AWAITED, where it used to be fire-and-forget. That
  // is not a style change: the awaited Redis publish underneath it was what kept
  // the lambda alive long enough for the fire-and-forget one to leave. Remove
  // one and keep the other and events would vanish whenever the function froze
  // first — intermittently, under load, which is the worst way to find out. The
  // catch below preserves the original guarantee that a publish failure cannot
  // break the action that triggered it.
  const rest = getAblyRest();
  if (!rest) return;
  try {
    await rest.channels.get(ablyChannelName(roomId)).publish("event", event);
  } catch (e: any) {
    // Failures must not break the moderation/playback action that triggered it.
    console.error("[w2g] ably publish failed:", e?.message || e);
  }
}

// ioredis hset expects string values; coerce everything.
function serialize(obj: Record<string, any>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    out[k] = typeof v === "boolean" ? String(v) : String(v);
  }
  return out;
}
