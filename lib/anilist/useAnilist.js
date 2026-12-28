import { notify } from "@/lib/notifications/noticeStore";

/* Retaper ou effacer un mot ne redépense pas un des 30 points/min d'AniList. */
const quickSearchCache = new Map();
const QUICK_SEARCH_CACHE_MAX = 100;

export const useAniList = (session) => {
  const accessToken = session?.user?.token;

  const fetchGraphQL = async (query, variables) => {
    try {
      const response = await fetch("https://graphql.anilist.co/", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
        },
        body: JSON.stringify({ query, variables }),
      });
      return response.json();
    } catch (error) {
      notify.error("An error occurred, please try again later");
    }
  };

  const quickSearch = async ({ search, type, isAdult = false }) => {
    if (!search || search === " ") return;
    const cacheKey = `${type}|${isAdult}|${search.trim().replace(/\s+/g, " ").toLowerCase()}`;
    const cached = quickSearchCache.get(cacheKey);
    if (cached) return cached;
    const searchQuery = `
    query ($type: MediaType, $search: String, $isAdult: Boolean) {
  Page(perPage: 8) {
    pageInfo {
      total
      hasNextPage
    }
    results: media(type: $type, isAdult: $isAdult, search: $search) {
      id
      idMal
      title {
        userPreferred
        english
        romaji
        native
      }
      coverImage {
        medium
      }
      type
      format
      bannerImage
      isLicensed
      genres
      episodes
      duration
      chapters
      averageScore
      startDate {
        year
      }
    }
  }
}
    `;
    const data = await fetchGraphQL(searchQuery, {
      search,
      type,
      /* `null` = adulte inclus : le champ est omis. Envoye tel quel, AniList ne
         rend plus aucun resultat (26/12/2026). */
      ...(isAdult !== null && { isAdult }),
    });
    /* Seulement une vraie réponse : un 429 ne doit pas rester en mémoire. */
    if (data?.data?.Page) {
      if (quickSearchCache.size >= QUICK_SEARCH_CACHE_MAX) {
        quickSearchCache.delete(quickSearchCache.keys().next().value);
      }
      quickSearchCache.set(cacheKey, data);
    }
    return data;
  };

  const markComplete = async (mediaId, { notes, scoreRaw }) => {
    if (!accessToken) return;
    const completeQuery = `
      mutation($mediaId: Int, $notes: String, $scoreRaw: Int) {
        SaveMediaListEntry(mediaId: $mediaId, status: COMPLETED, scoreRaw: $scoreRaw, notes: $notes) {
          id
          mediaId
          status
        }
      }
    `;
    await fetchGraphQL(completeQuery, {
      mediaId,
      scoreRaw,
      notes,
    });
  };

  /* Toggle favourite for an anime. AniList exposes a single mutation
     `ToggleFavourite(animeId: Int)` that flips the boolean — no need
     to read the current state first. Returns the resulting payload
     so the caller can confirm the change went through. */
  const toggleFavourite = async (animeId) => {
    const mutation = `
      mutation ($animeId: Int) {
        ToggleFavourite(animeId: $animeId) {
          anime { nodes { id } }
        }
      }
    `;
    return fetchGraphQL(mutation, { animeId });
  };

  return {
    markComplete,
    quickSearch,
    toggleFavourite,
  };
};
