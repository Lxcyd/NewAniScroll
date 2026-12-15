/**
 * BANC DE LECTURE, la page nue (15/12/2026, Luc) — /fr/lab/lecture/voir?id=&ep=&lecteur=&etage=
 *
 * Etages 0-2 : une <video> et hls.js. Etage 3 : le moteur Vidstack du site
 * (lib/lab/BancVidstack). L'etage 4 ne passe pas ici : la liste ouvre la vraie
 * page de lecture. Etage 5 : l'etage 3 qui reprend la chauffe du survol
 * (lib/lab/etage5).
 * Reprend la resolution lancee au clic par la liste, ou la lance (lien direct :
 * chrono depuis le debut de la navigation). A la premiere image, l'essai et les
 * requetes reseau sont ranges dans l'historique (lib/lab/bancLecture.ts).
 * `window.__bancFini` porte le resultat pour un banc CDP.
 */
import Head from "next/head";
import dynamic from "next/dynamic";
import { useRouter } from "next/router";
import { useEffect, useRef, useState } from "react";
import { froidActif, reglagesFroids, repere, reprends, suisVideo, termineApres, type Essai, type Flux, type Trace } from "@/lib/lab/bancLecture";
import { configHls, gardeUneFamille, poseePlancher } from "@/lib/watch/hlsConfig";

/* Le code du lecteur, demande DES l'ouverture de la page (et non au rendu du
   composant) : le trou de 50 a 400 ms entre « flux prêt » et le moteur Vidstack
   (diagnostic D7, 15/12/2026) se lit dans les reperes « code vidstack prêt »,
   « rendu vidstack », « vidstack : moteur ». */
const chargeVidstack = () => import("@/lib/lab/BancVidstack");
const BancVidstack = dynamic(chargeVidstack, { ssr: false });

export default function BancVoir() {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [essai, setEssai] = useState<Essai | null>(null);
  const [, rafraichis] = useState(0);
  const [fini, setFini] = useState<Trace | null>(null);
  const [erreur, setErreur] = useState("");
  const [fluxVidstack, setFluxVidstack] = useState<Exclude<Flux, { kind: "erreur" }> | null>(null);
  // Une seule fin par essai, quel que soit le moteur.
  const finRef = useRef<() => void>(() => {});
  const suiviRef = useRef<{ v: HTMLVideoElement; stop: () => void } | null>(null);

  const etage = Number(router.query.etage) || 0;

  useEffect(() => {
    const maj = () => rafraichis((n) => n + 1);
    window.addEventListener("banc:repere", maj);
    return () => window.removeEventListener("banc:repere", maj);
  }, []);

  const suis = (e: Essai, v: HTMLVideoElement) => {
    if (suiviRef.current?.v === v) return;
    suiviRef.current?.stop();
    suiviRef.current = { v, stop: suisVideo(e, v, () => finRef.current()) };
  };

  useEffect(() => {
    if (!router.isReady) return;
    const id = Number(router.query.id);
    const ep = Number(router.query.ep) || 1;
    const lecteur = String(router.query.lecteur || "auto");
    if (!id) return;

    const e = reprends(id, ep, lecteur, etage);
    setEssai(e);
    setFini(null);
    setErreur("");
    setFluxVidstack(null);
    repere(e, "page montée");
    if (etage >= 3) void chargeVidstack().then(() => repere(e, "code vidstack prêt"));
    let mort = false;
    let fait = false;
    finRef.current = () => {
      if (fait || mort) return;
      fait = true;
      window.clearTimeout(abandon);
      termineApres(e, (t) => !mort && setFini(t));
    };
    const abandon = window.setTimeout(() => {
      repere(e, "abandon 30 s");
      finRef.current();
    }, 30_000);

    const v = videoRef.current;
    // hls.js part en parallele de la source, comme sur le site (Vidstack charge le sien).
    const hlsLib =
      etage < 3
        ? import("hls.js").then((m: any) => {
            repere(e, "hls.js chargé");
            return m;
          })
        : null;
    if (v && etage < 3) suis(e, v);

    let hls: any = null;
    void (async () => {
      const flux = await e.flux;
      if (mort) return;
      repere(e, "flux prêt");
      if (flux.kind === "erreur") {
        setErreur(flux.message);
        finRef.current();
        return;
      }
      if (etage >= 3) {
        setFluxVidstack(flux);
        return;
      }
      if (!v) return;
      v.muted = true;
      if (flux.kind === "natif") {
        v.removeAttribute("crossorigin");
        v.src = flux.url;
      } else {
        const mod = await hlsLib!;
        const Hls = mod.default || mod;
        if (mort) return;
        if (!Hls?.isSupported?.()) return setErreur("hls.js non supporté");
        const froid = froidActif() ? reglagesFroids(mod.FetchLoader) : null;
        const config = {
          ...(etage >= 2
            ? configHls({ serveur: flux.server, direct: flux.direct, position: 0, fLoader: froid ? undefined : Hls.DefaultConfig.loader })
            : null),
          ...froid,
        };
        hls = new Hls(config);
        const E = Hls.Events;
        hls.on(E.MANIFEST_PARSED, () => {
          repere(e, "manifeste");
          if (etage >= 2) {
            if (flux.server === "megaplay") gardeUneFamille(hls);
            poseePlancher(hls);
          }
        });
        hls.on(E.LEVEL_LOADED, () => repere(e, "playlist niveau"));
        hls.on(E.FRAG_LOADED, () => repere(e, "1er segment"));
        hls.on(E.ERROR, (_: any, d: any) => d?.fatal && setErreur(`hls : ${d.details}`));
        v.crossOrigin = "anonymous";
        hls.loadSource(flux.url);
        hls.attachMedia(v);
      }
      v.play().catch(() => {});
    })();

    return () => {
      mort = true;
      window.clearTimeout(abandon);
      suiviRef.current?.stop();
      suiviRef.current = null;
      hls?.destroy();
      if (v) {
        v.removeAttribute("src");
        v.load();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.isReady, router.query.id, router.query.ep, router.query.lecteur, etage]);

  return (
    <>
      <Head>
        <title>Banc de lecture • AniScroll</title>
        <meta name="robots" content="noindex" />
      </Head>
      <main className="mx-auto max-w-5xl px-4 py-6 font-karla text-white">
        {/* Un vrai chargement, pas le routeur : la liste repart a froid (cf. index.tsx). */}
        <a href="/fr/lab/lecture" className="text-sm text-white/60 underline">
          ← liste
        </a>
        {etage >= 3 ? (
          essai && fluxVidstack ? (
            <BancVidstack essai={essai} flux={fluxVidstack} surVideo={(v) => suis(essai, v)} chaud={etage === 5} />
          ) : (
            <div className="mt-3 aspect-video w-full bg-black" />
          )
        ) : (
          <video ref={videoRef} controls playsInline muted className="mt-3 aspect-video w-full bg-black" />
        )}
        {essai && (
          <div className="mt-3 text-sm">
            <div className="flex items-start justify-between gap-4">
            <div className="text-white/60">
              {essai.id} ép.{essai.ep} · lecteur {essai.server || essai.lecteur} · étage {essai.etage} · départ{" "}
              {essai.depart}
              {essai.qualite ? ` · qualité ${essai.qualite}p` : ""}
              {essai.qualiteMax ? ` (max du fichier ${essai.qualiteMax}p)` : ""}
              {router.query.deja === "1" && (
                <span className="ml-2 text-amber-300">
                  · déjà ouvert : fichiers en cache, temps faussés (case « épisode neuf » ou autre épisode)
                </span>
              )}
            </div>
            <TempsFinal essai={essai} />
            </div>
            {erreur && <div className="mt-1 text-red-400">{erreur}</div>}
            {essai.server?.startsWith("anizone") && (
              <div className="mt-1 text-amber-300">
                anizone se lit en HLS natif : la page ne peut pas contourner le cache de Chrome. Pour un essai à froid,
                fenêtre privée ou « Disable cache » dans DevTools (onglet Network).
              </div>
            )}
            <table className="mt-2 text-xs" data-banc-reperes>
              <tbody>
                {essai.reperes.map((r, i) => (
                  <tr key={r.nom}>
                    <td className="pr-4">{r.nom}</td>
                    <td className="pr-4 text-right tabular-nums">{r.t} ms</td>
                    <td className="text-right tabular-nums text-white/40">
                      {i ? `+${r.t - essai.reperes[i - 1].t}` : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {fini && (
          <table className="mt-4 text-xs" data-banc-fini>
            <thead className="text-left text-white/50">
              <tr>
                <th className="pr-3">requête</th>
                <th className="pr-3 text-right">début</th>
                <th className="text-right">durée</th>
              </tr>
            </thead>
            <tbody>
              {fini.requetes.map((r, i) => (
                <tr key={i}>
                  <td className="max-w-[40rem] truncate pr-3">{r.nom}</td>
                  <td className="pr-3 text-right tabular-nums">{r.debut}</td>
                  <td className="text-right tabular-nums">{r.duree}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </main>
    </>
  );
}

/** Le temps qui compte (Luc, 16/12) : 1re image affichée, et la vidéo qui
    avance vraiment (« lecture partie »), en ms depuis le clic. */
function TempsFinal({ essai }: { essai: { reperes: { nom: string; t: number }[] } }) {
  const t = (nom: string) => essai.reperes.find((r) => r.nom === nom)?.t;
  const image = t("1re image affichée") ?? t("1re image");
  const joue = t("lecture partie");
  return (
    <div className="shrink-0 text-right tabular-nums" data-banc-final>
      <div className="text-2xl font-bold">{joue != null ? `${joue} ms` : image != null ? `${image} ms` : "…"}</div>
      <div className="text-xs text-white/50">
        1re image {image != null ? `${image} ms` : "…"} · lecture {joue != null ? `${joue} ms` : "…"}
      </div>
    </div>
  );
}
