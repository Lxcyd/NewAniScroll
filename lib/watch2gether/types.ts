// Shared Watch 2gether types. Kept in a dedicated, dependency-free module so
// CLIENT code (hook, components) can import these without ever pulling in
// `redisRoom.ts` → `ioredis` (a Node-only module that crashes in the browser).

/* La presence dans un salon : ces deux durees vont ensemble. Un signal = une fonction
   Vercel et des commandes Redis ; toutes les 5 s cela faisait 720 fonctions par heure et
   par personne (30/12/2026). Le depart normal reste immediat (`leave`) ; un onglet plante
   passe hors ligne apres PRESENCE_TTL. Deux signaux par duree : un seul perdu ne compte pas. */
export const PRESENCE_INTERVAL_MS = 20_000;
/** En secondes. */
export const PRESENCE_TTL = 50;

export type PartyEventType =
  | "play"
  | "pause"
  | "seek"
  | "rate"
  | "position"
  | "episode"
  | "server"
  | "chat"
  | "presence"
  | "snapshot"
  | "host"
  | "kick"
  | "ban"
  | "mute"
  | "unmute"
  | "settings"; // room-level flags or per-member moderation changed

export interface PartyEvent {
  type: PartyEventType;
  senderId: string;
  ts: number;
  payload?: any;
}

export interface RoomSnapshot {
  aniId: string;
  epiNumber: string;
  dub: boolean;
  server: string;
  position: number;
  paused: boolean;
  rate: number;
  hostId: string;
  updatedAt: number;
  /** Date de `position` (Redis seulement : ce qui sort est deja ramene a maintenant). */
  positionAt?: number;
  /** Host-only: no new members may join (existing ones stay). */
  locked?: boolean;
  /** Whether `position` is a REAL playhead read from a native <video> at create
   *  time, or just the `0` fallback for an iframe embed whose position is
   *  unreadable. When `false`, `position === 0` means "unknown", not "the start",
   *  so the host's player must NOT be paused/rewound from this snapshot. Absent
   *  (older rooms / native servers) is treated as `true`. */
  positionKnown?: boolean;
}

export interface ChatMessage {
  id: string;
  userId: string;
  name: string;
  image?: string;
  text: string;
  ts: number;
}

export interface Member {
  userId: string;
  name: string;
  image?: string;
  /** True for the room host (computed in listMembers). */
  isHost?: boolean;
  /** True when the host has muted this member in chat. */
  muted?: boolean;
  /** True when the host has blocked this member from controlling playback. */
  playbackBlocked?: boolean;
  /** True while the member's short presence (heartbeat) key is live. False when
   *  they're offline but still a member (phone asleep, tab backgrounded) — the
   *  avatar stays, just dimmed. Absent (undefined) is treated as online. */
  online?: boolean;
}
