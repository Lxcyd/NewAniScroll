import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Aime } from "@/lib/home/maListe";
import { genreLabel } from "@/lib/i18n/genreLabel";
import { apresChargement } from "@/lib/ui/afterLoad";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";
import { timeoutSignal } from "@/lib/net/timeoutSignal";
import { Affiche, type Anime } from "./Cartes";
import Rangee from "./Rangee";
import { duJour } from "./Recommandation";

type Proche = Anime & { communs: string[] };
export type Recos = { source: Aime; l: Proche[] };
type Garde = { source: number; jour: number; l: Proche[] };
const CLE = "aniscroll.parceque";
const Q = `query($id:Int){Media(id:$id){genres recommendations(sort:RATING_DESC,perPage:25){nodes{rating mediaRecommendation{id type status isAdult genres title{romaji english} coverImage{extraLarge color}}}}}}`;
const jour = () => Math.floor(Date.now() / 86_400_000);
let garde: Garde | null = null;

function lisGarde(): Garde | null {
  if (garde) return garde;
  try {
    return (garde = JSON.parse(localStorage.getItem(CLE) || "null"));
  } catch {
    return null;
  }
}

async function proches(id: number): Promise<Proche[]> {
  const r = await fetch("https://graphql.anilist.co", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query: Q, variables: { id } }),
    signal: timeoutSignal(15_000),
  });
  const m = (await r.json())?.data?.Media;
  if (!m) throw new Error("AniList muet");
  return m.recommendations.nodes
    .filter((n: any) => n.rating > 0 && n.mediaRecommendation?.type === "ANIME" && !n.mediaRecommendation.isAdult && n.mediaRecommendation.status !== "NOT_YET_RELEASED")
    .map(({ mediaRecommendation: a }: any) => ({ id: a.id, title: a.title, coverImage: a.coverImage, communs: a.genres.filter((g: string) => m.genres.includes(g)).slice(0, 2) }));
}

/**
 * PARCE QUE TU AS AIME : un de tes animes les mieux notes, un autre chaque jour, et ceux que ses fans
 * recommandent, sans ce qui est deja dans ta liste. La raison = leurs genres communs, rien d'invente.
 * Une requete AniList par jour, depuis le navigateur. `cherche` : la reponse n'est pas encore la.
 */
export function useParceQue(aimes: Aime[], ids: Set<number>): { recos: Recos | null; cherche: boolean } {
  const [g, setG] = useState<Garde | null>(() => (typeof window !== "undefined" && aimes.length ? lisGarde() : null));
  const [fini, setFini] = useState(false);
  const tete = aimes.slice(0, 8);
  const cle = tete.map((a) => a.id).join();
  useEffect(() => {
    if (!tete.length) return;
    const connu = lisGarde();
    if (connu && connu.jour === jour() && tete.some((a) => a.id === connu.source)) return setG(connu);
    let vivant = true;
    void apresChargement().then(async () => {
      // Une source sans assez de recommandations laisse la place a la suivante.
      for (let i = 0; i < Math.min(3, tete.length) && vivant; i++) {
        const s = tete[(jour() + i) % tete.length];
        const l = await proches(s.id).catch(() => null);
        if (!l) return;
        if (l.filter((a) => !ids.has(a.id)).length < 5) continue;
        garde = { source: s.id, jour: jour(), l };
        try {
          localStorage.setItem(CLE, JSON.stringify(garde));
        } catch {}
        if (vivant) setG(garde);
        return;
      }
    }).finally(() => vivant && setFini(true));
    return () => {
      vivant = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cle]);

  const source = g && aimes.find((a) => a.id === g.source);
  const l = useMemo(() => (source ? g!.l.filter((a) => !ids.has(a.id)).slice(0, 16) : []), [source, g, ids]);
  const recos = useMemo(() => (source && l.length ? { source, l } : null), [source, l]);
  return { recos, cherche: !g && !fini && tete.length > 0 };
}

export default function ParceQue({ recos }: { recos: Recos }) {
  const { t, i18n } = useTranslation();
  const pref = useTitlePref();
  const { source: s, l } = recos;
  // L'anime du jour est deja en grand plus haut (Recommandation).
  const suite = l.filter((a) => a !== duJour(l, Date.now()));
  return (
    <Rangee
      id="parceque"
      titre={t("home.recoAime", { titre: pickTitle(s.title, pref) })}
      sous={t("home.taNote", { note: s.note.toLocaleString(i18n.language, { maximumFractionDigits: 1 }) })}
      n={suite.length}
    >
      {suite.map((a) => (
        <Affiche key={a.id} a={a} sous={a.communs.map((x) => genreLabel(t, x)).join(", ") || undefined} />
      ))}
    </Rangee>
  );
}
