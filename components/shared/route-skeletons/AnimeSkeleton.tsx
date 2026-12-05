import { useEffect, useState } from "react";
import { logoEntranceDelay, logoEntranceStyle, logoLeft, MM_FADE_UP_CSS } from "@/lib/images/logoShown";
import { Bone } from "./Bone";

/*
 * LA FICHE ANIME, EN APERÇU REMPLI (25/11/2026, Luc).
 *
 * Le squelette gris de la fiche avait ete retire le 18/09 (« ca fait
 * bizarre ») : il remplacait une page connue par des blocs vides. Celui-ci
 * peint ce que la session sait DEJA du titre (la carte survolee, la carte
 * touchee, le payload de la page de lecture) a la place exacte ou la fiche le
 * peindra — banniere, couverture, titre, genres — et ne grise que le reste.
 *
 * Les cotes sont celles de Hero.tsx (hStyles) et de InfoPageMobile (MHero) :
 * a l'arrivee de la page, rien ne bouge, le gris se remplit. La banniere est la
 * meme image : la carte de survol passe par le meme resolveHeroBanner que le
 * SSR de la fiche (lib/images/heroBanner.ts), et l'a deja dans le cache HTTP.
 */

export type AnimePeek = {
  title: string | null;
  banner: string | null;
  cover: string | null;
  genres: string[];
  /* Le HAUT DE FICHE complet (04/12/2026, fiche en pop-up) : quand l'aperçu
     de survol v3 est là, le logo et le synopsis sont peints à leur place, et
     sans bannière connue on teinte avec la couleur de la couverture — JAMAIS
     plus la couverture 230 px étirée en bannière (l'image floue). */
  color?: string | null;
  logo?: { url: string; kind: "clearart" | "logo" } | null;
  description?: string | null;
};

const ART_MASK = [
  "linear-gradient(to right, #222 0%, #fff 5%, #fff 100%)",
  "linear-gradient(to left, #222 0%, #fff 5%, #fff 100%)",
  "linear-gradient(to top, #222 0%, #fff 10%, #fff 100%)",
].join(", ");

/** Les cotes de Hero.tsx (hStyles.titleArt / titleArtPlain), dans la même
 *  enveloppe (span en ligne, marge -40) : le logo ne saute pas quand la fiche
 *  prend le relais. L'entrée est lancée ici, la fiche la reprend
 *  (lib/images/logoShown). */
function Logo({ logo, alt }: { logo: NonNullable<AnimePeek["logo"]>; alt: string }) {
  const [delay] = useState(() => logoEntranceDelay([logo.url]));
  // Resté à l'écran jusqu'ici : la fiche qui prend le relais ne rejoue rien.
  useEffect(() => () => logoLeft([logo.url]), [logo.url]);
  const base = { maxHeight: 300, maxWidth: "100%", width: "auto", objectFit: "contain" as const, marginTop: -40 };
  const style =
    logo.kind === "clearart"
      ? {
          ...base,
          maskImage: ART_MASK,
          WebkitMaskImage: ART_MASK,
          maskSize: "100% 100%",
          WebkitMaskSize: "100% 100%",
          maskRepeat: "no-repeat",
          WebkitMaskRepeat: "no-repeat",
          maskMode: "luminance",
          maskComposite: "intersect",
          WebkitMaskComposite: "source-in",
        }
      : { ...base, filter: "drop-shadow(0 14px 36px rgba(0,0,0,0.7))" };
  return (
    <span style={{ display: "inline-block", animation: logoEntranceStyle(delay), willChange: "transform, opacity" }}>
      <style>{MM_FADE_UP_CSS}</style>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={logo.url} alt={alt} style={style as any} />
    </span>
  );
}

const FADE_DESKTOP =
  "linear-gradient(180deg, rgba(12,13,16,0) 0%, rgba(12,13,16,0.06) 22%, rgba(12,13,16,0.16) 40%, rgba(12,13,16,0.34) 56%, rgba(12,13,16,0.58) 70%, rgba(12,13,16,0.82) 84%, #0c0d10 100%)";
const FADE_MOBILE =
  "linear-gradient(180deg, rgba(10,11,16,0) 0%, rgba(10,11,16,0.06) 22%, rgba(10,11,16,0.16) 40%, rgba(10,11,16,0.34) 56%, rgba(10,11,16,0.58) 70%, rgba(10,11,16,0.82) 84%, #0a0b10 100%)";

function Banner({ src, color, height, position, fade }: { src: string | null; color?: string | null; height: number; position: string; fade: string }) {
  return (
    <div style={{ position: "relative", width: "100%", height, overflow: "hidden" }}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", objectPosition: position }}
        />
      ) : color ? (
        <div style={{ position: "absolute", inset: 0, background: `radial-gradient(ellipse at 30% 20%, ${color}, transparent 70%), linear-gradient(160deg, ${color} 0%, #0c0d10 85%)`, opacity: 0.55 }} />
      ) : (
        <Bone className="absolute inset-0 !rounded-none" />
      )}
      <div style={{ position: "absolute", inset: 0, background: fade }} />
    </div>
  );
}

function Genres({ genres, center = true }: { genres: string[]; center?: boolean }) {
  if (!genres.length) {
    return (
      <div style={{ display: "flex", gap: 8, justifyContent: center ? "center" : "flex-start" }}>
        {[64, 80, 58].map((w, i) => (
          <Bone key={i} className="!rounded-full" style={{ width: w, height: 26 }} delay={i * 60} />
        ))}
      </div>
    );
  }
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: center ? "center" : "flex-start" }}>
      {genres.slice(0, 5).map((g) => (
        <span
          key={g}
          style={{
            padding: "5px 11px",
            background: "color-mix(in srgb, var(--brand-primary, #ff3b5c) 12%, transparent)",
            border: "1px solid color-mix(in srgb, var(--brand-primary, #ff3b5c) 35%, transparent)",
            borderRadius: 999,
            color: "color-mix(in srgb, var(--brand-primary, #ff7a91) 75%, #fff)",
            fontSize: 12,
            fontWeight: 600,
          }}
        >
          {g}
        </span>
      ))}
    </div>
  );
}

function Desktop({ peek }: { peek: AnimePeek }) {
  return (
    <div style={{ background: "#0c0d10", minHeight: "100%" }}>
      <Banner src={peek.banner} color={peek.color} height={360} position="center 35%" fade={FADE_DESKTOP} />
      <div style={{ maxWidth: 1380, margin: "-240px auto 0", padding: "0 28px 36px", position: "relative", zIndex: 2 }}>
        <div style={{ display: "grid", gridTemplateColumns: "240px minmax(0,1fr) auto", columnGap: 32 }}>
          {/* COL 1 — couverture + bouton Regarder */}
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {peek.cover ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={peek.cover}
                alt=""
                style={{
                  width: 240,
                  /* Le ratio réel de l'image, comme le Hero (hauteur auto) : en
                     2/3 forcé elle était recadrée puis « bougeait » à
                     l'arrivée de la fiche. 2/3 seulement avant le chargement. */
                  aspectRatio: "auto 2 / 3",
                  display: "block",
                  borderRadius: 12,
                  border: "1px solid rgba(255,255,255,0.1)",
                  boxShadow: "0 24px 60px rgba(0,0,0,0.7)",
                }}
              />
            ) : (
              <Bone style={{ width: 240, aspectRatio: "2 / 3", borderRadius: 12 }} />
            )}
            <Bone style={{ width: "100%", height: 70, borderRadius: 12 }} />
          </div>

          {/* COL 2 — titre, chiffres, genres */}
          <div style={{ display: "flex", flexDirection: "column", gap: 18, alignItems: "center", justifyContent: "center", textAlign: "center", paddingTop: 75, minWidth: 0 }}>
            {/* La place du logo-titre (Hero : maxHeight 300, marginTop -40) :
                sans elle, chiffres et genres remontaient de ~200 px et
                sautaient a l'arrivee de la page. */}
            {peek.logo ? (
              <Logo logo={peek.logo} alt={peek.title || ""} />
            ) : (
            <div style={{ minHeight: 280, marginTop: -40, display: "flex", alignItems: "center", justifyContent: "center", width: "100%" }}>
            {peek.title ? (
              <h1
                style={{
                  fontSize: 56,
                  fontWeight: 800,
                  margin: 0,
                  color: "#fff",
                  letterSpacing: "-0.02em",
                  textShadow: "0 14px 36px rgba(0,0,0,0.7)",
                  fontFamily: "Space Grotesk, Inter, sans-serif",
                  lineHeight: 1.1,
                  maxWidth: "100%",
                }}
                className="line-clamp-2"
              >
                {peek.title}
              </h1>
            ) : (
              <Bone style={{ width: "60%", height: 56 }} />
            )}
            </div>
            )}
            <div style={{ display: "flex", gap: 24, justifyContent: "center" }}>
              {[0, 1, 2, 3].map((i) => (
                <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
                  <Bone style={{ width: 54, height: 22 }} delay={i * 60} />
                  <Bone style={{ width: 70, height: 10 }} delay={i * 60} />
                </div>
              ))}
            </div>
            <Genres genres={peek.genres} />
          </div>

          {/* COL 3 — panneau d'actions */}
          <div style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 320, paddingTop: 144 }}>
            <Bone style={{ height: 48, borderRadius: 12 }} />
            <Bone style={{ height: 48, borderRadius: 12 }} delay={60} />
            <Bone style={{ height: 48, borderRadius: 12 }} delay={120} />
          </div>
        </div>
      </div>

      <DesktopBelow peek={peek} />
    </div>
  );
}

/** Sous le haut de fiche : onglets et premier bloc. Seul, sous le vrai Hero
 *  quand la pop-up a déjà les données (pages/en/lab/fiche-popup.tsx). */
export function DesktopBelow({ peek }: { peek: Pick<AnimePeek, "description"> }) {
  return (
    <>
      {/* Onglets + premier bloc */}
      <div style={{ maxWidth: 1380, margin: "0 auto", padding: "0 28px 48px", display: "flex", flexDirection: "column", gap: 24 }}>
        <div style={{ display: "flex", gap: 10, borderBottom: "1px solid rgba(255,255,255,0.06)", paddingBottom: 12 }}>
          {[90, 96, 80, 110, 88].map((w, i) => (
            <Bone key={i} style={{ width: w, height: 30 }} delay={i * 50} />
          ))}
        </div>
        {/* Onglet Synopsis : intertitre, texte pleine largeur, puis les details */}
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <Bone style={{ width: 80, height: 10 }} />
          {peek.description ? (
            <p className="line-clamp-5" style={{ margin: 0, fontSize: 15, lineHeight: 1.6, color: "rgba(255,255,255,0.78)" }}>
              {peek.description}
            </p>
          ) : (
            [100, 98, 100, 95, 60].map((w, i) => (
              <Bone key={i} style={{ width: `${w}%`, height: 14 }} delay={i * 50} />
            ))
          )}
        </div>
        {/* Détails + relations : la grille et les hauteurs de Overview
            (320 px | reste ; en-tête 28 + 8 + graphe 380). */}
        <div style={{ display: "grid", gridTemplateColumns: "320px minmax(0,1fr)", columnGap: 28 }}>
          <Bone style={{ height: 416, borderRadius: 12 }} />
          <Bone style={{ height: 416, borderRadius: 12 }} delay={80} />
        </div>
      </div>
    </>
  );
}

function Mobile({ peek }: { peek: AnimePeek }) {
  return (
    <div style={{ background: "#0a0b10", minHeight: "100%" }}>
      <div style={{ position: "relative" }}>
        <Banner src={peek.banner} color={peek.color} height={260} position="center 30%" fade={FADE_MOBILE} />
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 22, display: "flex", justifyContent: "center", padding: "0 24px" }}>
          {peek.title ? (
            <h1
              className="line-clamp-2"
              style={{
                fontFamily: "Outfit, sans-serif",
                fontSize: 28,
                fontWeight: 800,
                textAlign: "center",
                margin: 0,
                color: "#fff",
                textShadow: "0 12px 32px rgba(0,0,0,0.75)",
              }}
            >
              {peek.title}
            </h1>
          ) : (
            <Bone style={{ width: "60%", height: 30 }} />
          )}
        </div>
      </div>
      <div style={{ padding: "14px 16px 0", display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", gap: 16, justifyContent: "center" }}>
          {[0, 1, 2].map((i) => (
            <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
              <Bone style={{ width: 50, height: 20 }} delay={i * 60} />
              <Bone style={{ width: 64, height: 9 }} delay={i * 60} />
            </div>
          ))}
        </div>
        <Genres genres={peek.genres} />
        {/* Couverture + actions (MHero : 120 px en 3/4, boutons a droite) */}
        <div style={{ display: "flex", gap: 14, marginTop: 2 }}>
          {peek.cover ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={peek.cover}
              alt=""
              style={{
                width: 120,
                aspectRatio: "3 / 4",
                objectFit: "cover",
                flexShrink: 0,
                borderRadius: 11,
                border: "1px solid rgba(255,255,255,0.1)",
                boxShadow: "0 18px 40px rgba(0,0,0,0.6)",
              }}
            />
          ) : (
            <Bone style={{ width: 120, aspectRatio: "3 / 4", flexShrink: 0, borderRadius: 11 }} />
          )}
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 10 }}>
            <Bone style={{ height: 60, borderRadius: 12 }} />
            <Bone style={{ height: 40, borderRadius: 10 }} delay={60} />
            <div style={{ display: "flex", gap: 10 }}>
              <Bone style={{ width: 40, height: 40, borderRadius: 10 }} delay={120} />
              <Bone style={{ width: 40, height: 40, borderRadius: 10 }} delay={150} />
              <Bone style={{ flex: 1, height: 40, borderRadius: 10 }} delay={180} />
            </div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, overflow: "hidden" }}>
          {[78, 84, 70, 92].map((w, i) => (
            <Bone key={i} style={{ width: w, height: 30, flexShrink: 0 }} delay={i * 50} />
          ))}
        </div>
        {peek.description ? (
          <p className="line-clamp-4" style={{ margin: 0, fontSize: 14, lineHeight: 1.55, color: "rgba(255,255,255,0.75)" }}>
            {peek.description}
          </p>
        ) : (
          <>
            <Bone style={{ height: 12 }} />
            <Bone style={{ width: "90%", height: 12 }} delay={60} />
            <Bone style={{ width: "75%", height: 12 }} delay={120} />
          </>
        )}
      </div>
    </div>
  );
}

export default function AnimeSkeleton({ peek, mobile }: { peek: AnimePeek; mobile: boolean }) {
  return mobile ? <Mobile peek={peek} /> : <Desktop peek={peek} />;
}
