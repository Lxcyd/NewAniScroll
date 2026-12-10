import { useRef, useState, type CSSProperties } from "react";
import dynamic from "next/dynamic";
import { preloadPlayerCode } from "@/lib/watch/playerCode";

const TrailerVidstack = dynamic(() => import("./TrailerVidstack"), { ssr: false });

/**
 * La vignette de la bande-annonce, qui devient le lecteur sur place (11/12/2026,
 * Luc : « la video doit se lire directement dans la page », avec notre propre
 * interface — cf. TrailerVidstack).
 *
 * - Avant la lecture : l'image, le bouton, et le texte (type, titre, site) sur
 *   un fond FLOUTE (verre depoli) qui le detache de l'image.
 * - En lecture : rien par-dessus, nos commandes Vidstack.
 * - En pause : le texte revient en haut, sur le meme flou, sans bloquer les
 *   commandes du bas (clics traversants).
 *
 * Le lecteur se monte des que la main approche (survol, focus, doigt pose) :
 * l'iframe YouTube est prete au clic, qui lance alors le son tout de suite.
 */
export default function TrailerTile({
  ytId,
  thumb,
  title,
  kind = "OFFICIAL TRAILER",
  site = "YouTube",
  style,
}: {
  ytId: string;
  thumb?: string | null;
  title: string;
  kind?: string;
  site?: string;
  style?: CSSProperties;
}) {
  const [arme, setArme] = useState(false);
  const [veut, setVeut] = useState(false);
  const [joue, setJoue] = useState(false);
  const [lance, setLance] = useState(false);
  const lecteur = useRef<any>(null);
  const image = thumb || `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;

  const armer = () => {
    if (arme) return;
    preloadPlayerCode();
    setArme(true);
  };
  const lire = () => {
    armer();
    setVeut(true);
    /* Lecteur deja pret (monte au survol) : on le lance nous-memes, dans le
       geste du clic. Sinon `autoplay` le lancera des qu'il sera pret. Si le
       navigateur refuse, on decouvre le lecteur : son bouton prend le relais. */
    const p = lecteur.current;
    if (p?.state?.canPlay) {
      Promise.resolve(p.play()).catch(() => setLance(true));
    } else if (veut) setLance(true);
  };
  const surLecture = (p: boolean) => {
    setJoue(p);
    if (p) setLance(true);
  };

  const texte = (
    <div style={S.verre}>
      <span className="mono" style={S.kind}>
        {kind}
      </span>
      <div style={S.titre}>{title}</div>
      <div style={S.meta}>{site}</div>
    </div>
  );

  return (
    <div
      style={{ ...S.cadre, ...style }}
      onPointerEnter={armer}
      onFocus={armer}
      onTouchStart={armer}
    >
      {arme && (
        <div style={{ position: "absolute", inset: 0 }}>
          <TrailerVidstack ytId={ytId} title={title} poster={image} autoPlay={veut} onPlaying={surLecture} playerRef={lecteur} />
        </div>
      )}

      {/* Avant la premiere lecture : la vignette entiere, cliquable. */}
      {!lance && (
        <button type="button" onClick={lire} aria-label={`${kind} — ${title}`} style={S.couverture}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={image} alt="" loading="lazy" decoding="async" style={S.image} />
          <div style={S.voile}>
            <div style={{ ...S.play, opacity: veut ? 0.6 : 1 }}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="white" style={{ marginLeft: 3 }} aria-hidden="true">
                <polygon points="5 3 19 12 5 21" />
              </svg>
            </div>
          </div>
          <div style={{ position: "absolute", left: 12, bottom: 12, maxWidth: "calc(100% - 24px)" }}>{texte}</div>
        </button>
      )}

      {/* En pause apres un debut de lecture : le texte, en haut, sans bloquer. */}
      {lance && !joue && (
        <div style={{ position: "absolute", left: 12, top: 12, maxWidth: "calc(100% - 24px)", pointerEvents: "none", zIndex: 20 }}>
          {texte}
        </div>
      )}
    </div>
  );
}

const S: Record<string, CSSProperties> = {
  cadre: {
    position: "relative",
    aspectRatio: "16/9",
    borderRadius: 12,
    overflow: "hidden",
    border: "1px solid var(--line, #252938)",
    background: "#000",
    display: "block",
    width: "100%",
  },
  couverture: {
    position: "absolute",
    inset: 0,
    padding: 0,
    border: 0,
    background: "#000",
    cursor: "pointer",
    zIndex: 15,
    display: "block",
    width: "100%",
    textAlign: "left",
  },
  image: { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" },
  voile: {
    position: "absolute",
    inset: 0,
    display: "grid",
    placeItems: "center",
    background: "radial-gradient(circle at center, rgba(0,0,0,0.15), rgba(0,0,0,0.5))",
  },
  play: {
    width: 64,
    height: 64,
    borderRadius: 32,
    background: "color-mix(in srgb, var(--accent, #E94560) 95%, transparent)",
    display: "grid",
    placeItems: "center",
    boxShadow: "0 12px 30px color-mix(in srgb, var(--accent, #E94560) 40%, transparent)",
    transition: "opacity 150ms",
  },
  /* Le flou derriere le texte (demande de Luc) : verre depoli sombre. */
  verre: {
    display: "inline-flex",
    flexDirection: "column",
    gap: 3,
    padding: "10px 14px",
    borderRadius: 10,
    background: "rgba(10,10,16,0.38)",
    backdropFilter: "blur(14px) saturate(1.2)",
    WebkitBackdropFilter: "blur(14px) saturate(1.2)",
    border: "1px solid rgba(255,255,255,0.08)",
    maxWidth: "100%",
  },
  kind: { fontSize: 10, color: "rgba(255,255,255,0.75)", letterSpacing: "0.12em", fontWeight: 700 },
  titre: {
    fontSize: 16,
    fontWeight: 600,
    color: "white",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  meta: { fontSize: 11.5, color: "rgba(255,255,255,0.65)" },
};
