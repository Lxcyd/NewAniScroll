import CaseRose from "@/components/shared/CaseRose";
import React, { CSSProperties, useEffect, useState } from "react";
import { AniListInfoTypes } from "@/lib/types/info/AnilistInfoTypes";
import { useTranslation } from "react-i18next";
import dynamic from "next/dynamic";
import type { Choisi } from "./FenetrePerso";

/* Chargee au premier clic. */
const FenetrePerso = dynamic(() => import("./FenetrePerso"), { ssr: false });
const initiales = (nom: string) => nom.split(" ").map((w) => w[0]).join("").slice(0, 2);

type Props = { info: AniListInfoTypes };

/* Resolved cast lists, keyed by AniList id, plus in-flight de-duplication.
   Module-level so switching tabs (or navigating away and back client-side)
   re-reads memory instead of the network. */
const MEMO = new Map<number, any>();
const INFLIGHT = new Map<number, Promise<any>>();

export function fetchCharacters(id: number): Promise<any> {
  if (MEMO.has(id)) return Promise.resolve(MEMO.get(id));
  const pending = INFLIGHT.get(id);
  if (pending) return pending;
  const p = (async () => {
    try {
      const res = await fetch(`/api/v2/characters/${id}`);
      if (!res.ok) return null;
      const json = await res.json();
      MEMO.set(id, json?.characters ?? null);
      return json?.characters ?? null;
    } catch {
      // Not memoised: a blip must not pin an empty cast for the session.
      return null;
    } finally {
      INFLIGHT.delete(id);
    }
  })();
  INFLIGHT.set(id, p);
  return p;
}

const ROLE_COLOR: Record<string, string> = {
  MAIN: "var(--accent)",
  SUPPORTING: "var(--txt-3)",
  BACKGROUND: "var(--txt-3)",
};

type Vue = "personnages" | "voix";
type Langue = "JAPANESE" | "FRENCH";

/** Qui double ce personnage dans cette langue. Sans langue : le vieux chemin, en japonais. */
const voixDe = (e: any, langue: Langue) =>
  e.voiceActors?.find((v: any) => (v.language ?? "JAPANESE") === langue) ?? null;

/** Un choix parmi deux (docs/COMPOSANTS.md, « Choix en ligne »). */
function Choix<T extends string>({ titre, valeur, options, onChange }: {
  titre: string;
  valeur: T;
  options: [T, string][];
  onChange: (v: T) => void;
}) {
  return (
    <div className="as-seg scrollbar-hide" role="group" aria-label={titre}>
      {options.map(([v, nom]) => (
        <button key={v} type="button" aria-pressed={v === valeur} onClick={() => onChange(v)}>
          {v === valeur && <CaseRose />}
          {nom}
        </button>
      ))}
    </div>
  );
}

type CarteInfo = { nom: string; image?: string | null; role: string; couleur: string; sous?: string };

/** Une carte : un clic ouvre la fenetre du personnage ou de sa voix (FenetrePerso). */
function Carte({ i, f, onClick }: { i: number; f: CarteInfo; onClick: () => void }) {
  return (
    <button type="button" className="as-stagger as-perso" style={{ "--i": i } as CSSProperties} aria-haspopup="dialog" onClick={onClick}>
      <span className="as-perso-img" style={cStyles.img}>
        {f.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={f.image}
            alt=""
            /* Tous les personnages depuis anime_characters (One Piece :
               819) : seuls ceux qu'on voit se chargent. */
            loading="lazy"
            decoding="async"
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
          />
        ) : (
          <span className="display" style={cStyles.initial}>{initiales(f.nom)}</span>
        )}
      </span>
      <span style={cStyles.body}>
        <span style={{ ...cStyles.role, color: f.couleur }}>{f.role}</span>
        <span style={cStyles.name}>{f.nom}</span>
        {f.sous && <span style={cStyles.double}>{f.sous}</span>}
      </span>
    </button>
  );
}

export default function CharactersTab({ info }: Props) {
  const { t } = useTranslation();
  const roleLabel = (role: string) => {
    const key: Record<string, string> = {
      MAIN: "anime.roleMain",
      SUPPORTING: "anime.roleSupporting",
      BACKGROUND: "anime.roleBackground",
    };
    return key[role] ? t(key[role]) : role;
  };
  /* The cast is no longer part of the SSR payload (it was 11.8 KB of every
     info-page HTML response, for a tab most visitors never open). This body
     only mounts once its tab is selected, so fetching here IS the lazy load.
     `info.characters` is still honoured as a seed so any caller that does have
     it inline renders without a round-trip. */
  const seeded = info.characters ?? null;
  const [characters, setCharacters] = useState<any>(
    seeded ?? (info.id != null ? MEMO.get(info.id) ?? null : null),
  );
  const [loading, setLoading] = useState(false);
  /* Garde a la fermeture : la fenetre joue sa sortie avec son contenu. */
  const [choisi, setChoisi] = useState<Choisi | null>(null);
  const [ouverte, setOuverte] = useState(false);
  const [vue, setVue] = useState<Vue>("personnages");
  const [langue, setLangue] = useState<Langue>("JAPANESE");

  useEffect(() => {
    if (seeded || info.id == null) return;
    if (MEMO.has(info.id)) {
      setCharacters(MEMO.get(info.id));
      return;
    }
    let cancelled = false;
    setLoading(true);
    fetchCharacters(info.id).then((res) => {
      if (cancelled) return;
      setCharacters(res);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [info.id, seeded]);

  /* `characters` is `any` here: it arrives either from the SSR seed (typed) or
     from /api/v2/characters (untyped JSON), so the element type has to be
     stated for the map below under noImplicitAny. */
  const edges: any[] = characters?.edges || [];
  if (loading && edges.length === 0) {
    return (
      <div
        style={{
          padding: 16,
          background: "var(--bg-2)",
          border: "1px solid var(--line)",
          borderRadius: 10,
          color: "var(--txt-3)",
          fontSize: 13,
        }}
      >
        {t("common.loading")}
      </div>
    );
  }
  if (edges.length === 0) {
    return (
      <div
        style={{
          padding: 16,
          background: "var(--bg-2)",
          border: "1px solid var(--line)",
          borderRadius: 10,
          color: "var(--txt-3)",
          fontSize: 13,
        }}
      >
        {t("anime.noCharacterData")}
      </div>
    );
  }
  const langues = (["JAPANESE", "FRENCH"] as Langue[]).filter((l) => edges.some((e) => voixDe(e, l)));
  /* La langue choisie peut manquer (autre anime, seulement du français). */
  const parlee = langues.includes(langue) ? langue : langues[0];
  const enVoix = vue === "voix" && !!parlee;
  const cartes = enVoix
    ? edges.map((e) => ({ e, voix: voixDe(e, parlee) })).filter((c) => c.voix)
    : edges.map((e) => ({ e, voix: null as any }));

  return (
    <>
      {parlee && (
        <div style={cStyles.choix}>
          <Choix<Vue>
            titre={t("anime.castChoice")}
            valeur={vue}
            options={[["personnages", t("anime.characters")], ["voix", t("anime.voices")]]}
            onChange={setVue}
          />
          {enVoix && langues.length > 1 && (
            <Choix<Langue>
              titre={t("anime.voicesLanguage")}
              valeur={parlee}
              options={[["JAPANESE", t("anime.voicesJa")], ["FRENCH", t("anime.voicesFr")]]}
              onChange={setLangue}
            />
          )}
        </div>
      )}
      {/* `key` : les cartes d'une autre vue sont neuves, sans garder la photo
          d'avant le temps que la nouvelle arrive. */}
      <div key={enVoix ? parlee : "personnages"} style={cStyles.grid}>
        {cartes.map(({ e, voix }, i) => {
          const role = (e.role || "").toUpperCase();
          const nom: string = e.node.name.full || "?";
          const v = voix ?? (parlee ? voixDe(e, parlee) : null);
          const photo = v?.image?.large || v?.image?.medium;
          return (
            <Carte
              key={e.node.id}
              i={i}
              f={{
                role: roleLabel(role),
                couleur: ROLE_COLOR[role] || "var(--txt-3)",
                ...(voix ? { nom: voix.name.full || "?", image: photo, sous: nom } : { nom, image: e.node.image?.large }),
              }}
              onClick={() => {
                setChoisi({
                  vue: voix ? "voix" : "personnages",
                  anime: Number(info.id),
                  perso: { id: e.node.id, nom, image: e.node.image?.large, role: roleLabel(role), principal: role === "MAIN" },
                  voix: v && { id: v.id, nom: v.name.full || "?", image: photo, langue: parlee },
                });
                setOuverte(true);
              }}
            />
          );
        })}
      </div>
      {choisi && <FenetrePerso choisi={choisi} open={ouverte} onClose={() => setOuverte(false)} />}
    </>
  );
}

const cStyles: Record<string, CSSProperties> = {
  choix: { display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 14 },
  /* auto-fill with a 150px minimum keeps the cards reasonably small on
     wide viewports (~9 columns at 1380px content width) while still
     reflowing to fewer columns on narrower screens — no media queries
     needed. */
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))",
    gap: 10,
  },
  img: {
    aspectRatio: "3/4",
    background: "var(--bg-3)",
    display: "grid",
    placeItems: "center",
    overflow: "hidden",
  },
  initial: {
    fontSize: 28,
    fontWeight: 700,
    color: "rgba(255,255,255,0.65)",
    letterSpacing: "0.02em",
  },
  body: { display: "block", padding: 8 },
  role: { display: "block", fontSize: 9, fontWeight: 700, letterSpacing: "0.1em" },
  name: { display: "block", fontSize: 12, fontWeight: 600, marginTop: 2, color: "var(--txt-0)" },
  double: { display: "block", fontSize: 11, color: "var(--txt-3)", marginTop: 2 },
};
