import { DEFAULT_SERVER_ID } from "@/lib/servers";

/** L'episode dans le lecteur. Rien du navigateur ici : le serveur et la tache
    GitHub s'en servent autant que `watchHref` (lib/prefs/clickTarget). */
export const watchPath = (id: number | string, ep: number) =>
  `/en/anime/watch/${id}/${DEFAULT_SERVER_ID}?id=${DEFAULT_SERVER_ID}-${id}-${ep}&num=${ep}`;
