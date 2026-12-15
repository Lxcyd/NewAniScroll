/**
 * BANC DE LECTURE, la page nue (15/12/2026, Luc) — /fr/lab/lecture/voir?id=&ep=&lecteur=&etage=
 *
 * Une <video>, rien d'autre. Reprend la resolution lancee au clic par la liste,
 * ou la lance (lien direct : chrono depuis le debut de la navigation). Les
 * reperes s'affichent au fil de l'eau ; a la premiere image, l'essai et les
 * requetes reseau sont ranges dans l'historique (lib/lab/bancLecture.ts).
 * `window.__bancFini` porte le resultat pour un banc CDP.
 */
import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import { useEffect, useRef, useState } from "react";
import { enregistre, repere, reprends, type Essai, type Trace } from "@/lib/lab/bancLecture";
import { configHls, gardeUneFamille, poseePlancher } from "@/lib/watch/hlsConfig";

export default function BancVoir() {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [essai, setEssai] = useState<Essai | null>(null);
  const [, rafraichis] = useState(0);
  const [fini, setFini] = useState<Trace | null>(null);
  const [erreur, setErreur] = useState("");

  useEffect(() => {
    const maj = () => rafraichis((n) => n + 1);
    window.addEventListener("banc:repere", maj);
    return () => window.removeEventListener("banc:repere", maj);
  }, []);

  useEffect(() => {
    if (!router.isReady) return;
    const id = Number(router.query.id);
    const ep = Number(router.query.ep) || 1;
    const lecteur = String(router.query.lecteur || "auto");
    const etage = Number(router.query.etage) || 0;
    const v = videoRef.current;
    if (!id || !v) return;

    const e = reprends(id, ep, lecteur, etage);
    setEssai(e);
    setFini(null);
    setErreur("");
    repere(e, "page montée");
    // hls.js part en parallele de la source, comme sur le site.
    const hlsLib = import("hls.js").then((m: any) => {
      repere(e, "hls.js chargé");
      return m.default || m;
    });

    let hls: any = null;
    let mort = false;
    const termine = () => {
      if (mort) return;
      // Un tour de plus : les dernieres entrees reseau arrivent apres l'image.
      window.setTimeout(() => !mort && setFini(enregistre(e)), 300);
    };
    const abandon = window.setTimeout(() => {
      repere(e, "abandon 30 s");
      termine();
    }, 30_000);

    const evts: [string, () => void][] = [
      ["loadedmetadata", () => repere(e, "métadonnées")],
      ["canplay", () => repere(e, "canplay")],
      ["playing", () => repere(e, "playing")],
    ];
    evts.forEach(([n, f]) => v.addEventListener(n, f));
    const surImage = () => {
      repere(e, "1re image");
      window.clearTimeout(abandon);
      termine();
    };
    const vv: any = v;
    if (typeof vv.requestVideoFrameCallback === "function") vv.requestVideoFrameCallback(surImage);
    else vv.addEventListener("loadeddata", surImage, { once: true });

    void (async () => {
      const flux = await e.flux;
      if (mort) return;
      repere(e, "flux prêt");
      if (flux.kind === "erreur") {
        setErreur(flux.message);
        window.clearTimeout(abandon);
        termine();
        return;
      }
      v.muted = true;
      if (flux.kind === "natif") {
        v.removeAttribute("crossorigin");
        v.src = flux.url;
      } else {
        const Hls = await hlsLib;
        if (mort) return;
        if (!Hls?.isSupported?.()) return setErreur("hls.js non supporté");
        const config =
          e.etage >= 2
            ? configHls({ serveur: flux.server, direct: flux.direct, position: 0, fLoader: Hls.DefaultConfig.loader })
            : {};
        hls = new Hls(config);
        const E = Hls.Events;
        hls.on(E.MANIFEST_PARSED, () => {
          repere(e, "manifeste");
          if (e.etage >= 2) {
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
      evts.forEach(([n, f]) => v.removeEventListener(n, f));
      hls?.destroy();
      v.removeAttribute("src");
      v.load();
    };
  }, [router.isReady, router.query.id, router.query.ep, router.query.lecteur, router.query.etage]);

  return (
    <>
      <Head>
        <title>Banc de lecture • AniScroll</title>
        <meta name="robots" content="noindex" />
      </Head>
      <main className="mx-auto max-w-5xl px-4 py-6 font-karla text-white">
        <Link href="/en/lab/lecture" className="text-sm text-white/60 underline">
          ← liste
        </Link>
        <video ref={videoRef} controls playsInline muted className="mt-3 aspect-video w-full bg-black" />
        {essai && (
          <div className="mt-3 text-sm">
            <div className="text-white/60">
              {essai.id} ép.{essai.ep} · lecteur {essai.server || essai.lecteur} · étage {essai.etage} · départ{" "}
              {essai.depart}
            </div>
            {erreur && <div className="mt-1 text-red-400">{erreur}</div>}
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
