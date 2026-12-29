import { timeoutSignal } from "@/lib/net/timeoutSignal";
import { useEffect, useState } from "react";
import { allege, gardeListes, listesConnues, modifs } from "@/lib/home/homeStore";

export default function GetMedia(session, stats) {
  const accessToken = session?.user?.token || null;
  const username = session?.user?.name;
  /* De retour sur l'accueil, la session est deja la : les listes de l'onglet
     (lib/home/homeStore.ts) sont dans le premier rendu. A l'hydratation elle ne
     l'est pas encore, et l'effet plus bas prend la copie de l'appareil. */
  const [depart] = useState(() => (accessToken ? listesConnues(username) : null));
  const [anime, setAnime] = useState(depart?.anime ?? []);
  const [manga, setManga] = useState([]);
  const [recommendations, setRecommendations] = useState(depart?.recs ?? []);
  const [ids, setIds] = useState(depart?.ids ?? []);
  const [prevus, setPrevus] = useState(depart?.prevus ?? []);
  const status = stats || null;
  // `loading` is true from the moment we know a signed-in user has a token
  // until their list fetch resolves (success OR error). Consumers use it to
  // reserve carousel space with a skeleton so late-arriving lists don't shift
  // the page. Starts true only when there's actually a fetch to wait for.
  const [loading, setLoading] = useState(!!(username && accessToken) && !depart);

  const fetchGraphQL = async (query, variables) => {
    const response = await fetch("https://graphql.anilist.co/", {
      signal: timeoutSignal(15000),
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
      },
      body: JSON.stringify({ query, variables }),
    });
    return response.json();
  };

  useEffect(() => {
    if (!username || !accessToken) {
      setLoading(false);
      return;
    }
    let vivant = true;
    const connues = listesConnues(username);
    if (connues) {
      setAnime(connues.anime);
      setRecommendations(connues.recs);
      setIds(connues.ids ?? []);
      setPrevus(connues.prevus ?? []);
    }
    setLoading(!connues);
    if (connues?.frais) return;
    const depuis = modifs();
    // The home page calls this three times (CURRENT, PLANNING, all) and each
    // call used to ALSO fetch the recommendations page and the viewer's whole
    // MANGA collection — nothing reads `manga`, and only the CURRENT call uses
    // the recommendations. `@include` keeps the anime lists byte-identical
    // (same filter, same sort) while dropping the rest from the other calls.
    const queryMedia = `
      query ($username: String, $status: MediaListStatus, $sort: [RecommendationSort], $withRecs: Boolean!, $withManga: Boolean!) {
  Page(page: 1, perPage: 50) @include(if: $withRecs) {
    recommendations(sort: $sort, onList: true) {
      mediaRecommendation {
        id
        title {
          userPreferred
        }
        description
        format
        type
        status(version: 2)
        bannerImage
        isAdult
        coverImage {
          extraLarge
        }
      }
    }
  }
  anime: MediaListCollection(userName: $username, type: ANIME, status: $status, sort: UPDATED_TIME_DESC) {
    lists {
      status
      name
      entries {
        id
        mediaId
        status
        progress
        updatedAt
        score(format: POINT_10_DECIMAL)
        media {
          id
          status
          nextAiringEpisode {
            timeUntilAiring
            episode
          }
          title {
            english
            romaji
          }
          episodes
          bannerImage
          coverImage {
            large
            extraLarge
          }
        }
      }
    }
  }
  manga: MediaListCollection(userName: $username, type: MANGA, status: $status, sort: UPDATED_TIME_DESC) @include(if: $withManga) {
    lists {
      status
      name
      entries {
        id
        mediaId
        status
        progress
        score
        media {
          id
          status
          nextAiringEpisode {
            timeUntilAiring
            episode
          }
          title {
            english
            romaji
          }
          episodes
          coverImage {
            large
            extraLarge
          }
        }
      }
    }
  }
}

    `;
    fetchGraphQL(queryMedia, {
      username,
      status: status?.stats,
      sort: "ID_DESC",
      withRecs: !!status?.withRecs,
      withManga: !!status?.withManga,
    })
      .then((data) => {
        // Guard against AniList being down / returning errors: data.data
        // may be null when the GraphQL endpoint times out or errors out.
        const d = data?.data;
        if (!d) return;
        // Une erreur partielle (listes absentes) garde ce qui est affiche.
        if (!d.anime?.lists) return;
        // AniList can return the SAME mediaRecommendation more than once
        // (e.g. recommended from two different list entries), which showed up
        // as duplicate cards in the carousel. Drop nulls and de-dupe by id.
        // perPage 50 (AniList max) : avec 10, les doublons laissaient ~5 cartes
        // pour un carrousel qui en montre 15 (content.tsx les coupe a 15).
        const seen = new Set();
        const recs = (d.Page?.recommendations || [])
          .map((i) => i.mediaRecommendation)
          .filter((m) => {
            if (!m || m.id == null || seen.has(m.id)) return false;
            seen.add(m.id);
            return true;
          })
          .map(({ description, bannerImage, ...m }) => m);
        const lists = allege(d.anime.lists);
        const tous = [...new Set(d.anime.lists.flatMap((l) => (l.entries || []).map((e) => e.mediaId)))];
        const enAttente = d.anime.lists.flatMap((l) => (l.status === "PLANNING" ? (l.entries || []).map((e) => e.mediaId) : []));
        gardeListes(username, lists, recs, depuis, tous, enAttente);
        if (!vivant) return;
        setAnime(lists);
        setIds(tous);
        setPrevus(enAttente);
        setManga(d.manga?.lists);
        setRecommendations(recs);
      })
      .catch(() => {
        // Network / parse error — leave state as-is so any previously
        // loaded data remains visible.
      })
      .finally(() => vivant && setLoading(false));
    return () => {
      vivant = false;
    };

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [username, accessToken, status?.stats, status?.withRecs, status?.withManga]);

  return { anime, manga, recommendations, ids, prevus, loading };
}
