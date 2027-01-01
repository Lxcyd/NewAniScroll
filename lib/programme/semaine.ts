/** Une diffusion, et rien que ce que le Programme en lit. */
export type Diffusion = {
  episode: number;
  at: number;
  media: {
    id: number;
    status: string | null;
    format: string | null;
    duration: number | null;
    title: { romaji: string | null; native: string | null; english: string | null };
    coverImage: { extraLarge: string | null; color: string | null } | null;
    bannerImage: string | null;
  };
};

/** Une ligne : un anime, a une heure ; plusieurs episodes sortis d'un coup n'en font qu'une (`de` a `a`). */
export type Rang = { cle: string; at: number; de: number; a: number; media: Diffusion["media"] };

/** Allege ce que rend AniList ; l'entree « adulte » n'a rien a faire en grand sur une page publique. */
export function allege(l: any[]): Diffusion[] {
  return l.flatMap((s) => {
    const m = s?.media;
    if (!m?.id || !s.airingAt || m.isAdult || (m.type && m.type !== "ANIME")) return [];
    return {
      episode: s.episode ?? 1,
      at: s.airingAt,
      media: {
        id: m.id,
        status: m.status ?? null,
        format: m.format ?? null,
        duration: m.duration ?? null,
        title: { romaji: m.title?.romaji ?? null, native: m.title?.native ?? null, english: m.title?.english ?? null },
        coverImage: m.coverImage ? { extraLarge: m.coverImage.extraLarge ?? null, color: m.coverImage.color ?? null } : null,
        bannerImage: m.bannerImage ?? null,
      },
    };
  });
}

/** Sept jours depuis hier, a l'heure de l'appareil. `jourCi` : aujourd'hui, a minuit. */
export function parJour(l: Diffusion[], jourCi: Date): { date: Date; rangs: Rang[] }[] {
  const jours = Array.from({ length: 7 }, (_, i) => ({ date: new Date(jourCi.getFullYear(), jourCi.getMonth(), jourCi.getDate() + i - 1), rangs: [] as Rang[] }));
  const par = new Map(jours.map((j) => [j.date.toDateString(), j.rangs]));
  for (const { episode, at, media } of [...l].sort((a, b) => a.at - b.at || a.episode - b.episode)) {
    const rangs = par.get(new Date(at * 1000).toDateString());
    if (!rangs) continue;
    const cle = `${media.id}-${at}`;
    const deja = rangs.find((r) => r.cle === cle);
    if (deja) deja.a = Math.max(deja.a, episode);
    else rangs.push({ cle, at, de: episode, a: episode, media });
  }
  return jours;
}
