/** Le nom de liste d'un statut AniList. A part : lib/profile/wall le lit, et tout ce qui s'en sert
 *  embarquait components/anime/v2/helpers. */
export const STATUS_TO_LIST: Record<string, string> = {
  CURRENT: "Watching",
  REPEATING: "Rewatching",
  COMPLETED: "Completed",
  PLANNING: "Planning",
  PAUSED: "Paused",
  DROPPED: "Dropped",
};
