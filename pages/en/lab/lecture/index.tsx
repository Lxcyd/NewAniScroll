/**
 * BANC DE LECTURE, la liste (15/12/2026, Luc) — /fr/lab/lecture
 *
 * Un clic sur un lecteur lance la resolution de la video PUIS change de page
 * (routeur, comme le site) : on mesure le chemin « clic -> premiere image » sans
 * passer par la fiche. Detail des etages : lib/lab/bancLecture.ts.
 *
 * A CHAQUE ARRIVEE sur la liste (Luc, 15/12 : un episode deja vu repartait en
 * 200 ms au lieu de 8 s, meme apres Ctrl+Maj+R) : la page se recharge si l'on
 * revient par le routeur (memoire JS du site), puis `videTout` vide les caches
 * d'API du service worker et les memoires de lecture ; hls.js contourne le
 * cache HTTP (case « video a froid »). Le CODE (pages du banc, hls.js,
 * Vidstack, page de lecture) est recharge aussitot : on mesure la video a
 * froid, pas le telechargement du site.
 */
import Head from "next/head";
import { useRouter } from "next/router";
import { useEffect, useState } from "react";
import {
  basculeAuClic,
  episodeFroid,
  estOuvert,
  historique,
  noteOuvert,
  lance,
  lanceVraiePage,
  LECTEURS,
  repere,
  videHistorique,
  videTout,
  vraiePage,
  type Trace,
} from "@/lib/lab/bancLecture";
import { appuie, approche, garde, quitte, survole } from "@/lib/lab/etage5";

/** Deja montee une fois dans ce document : on revient par le routeur. */
let dejaMontee = false;

const ANIMES: [number, string, number][] = [
  [154587, "Frieren", 28],
  [16498, "Shingeki no Kyojin", 25],
  [101922, "Kimetsu no Yaiba", 26],
  [113415, "Jujutsu Kaisen", 24],
  [21, "One Piece", 1100],
  [140960, "Spy x Family", 12],
  [127230, "Chainsaw Man", 12],
  [171018, "Dandadan", 12],
  [151807, "Solo Leveling", 12],
  [150672, "Oshi no Ko", 11],
  [21459, "Boku no Hero Academia", 13],
  [11061, "Hunter x Hunter (2011)", 148],
  [1535, "Death Note", 37],
  [5114, "Fullmetal Alchemist: Brotherhood", 64],
  [21087, "One Punch Man", 12],
];

const court = (l: string) => l.replace(/-vo$/, "").replace("voiranime-vidmoly", "vidmoly").replace("animesama-ansembed", "ansembed");

export default function BancLecture() {
  const router = useRouter();
  const [etage, setEtage] = useState(0);
  const [depart, setDepart] = useState<"clic" | "page">("clic");
  const [froid, setFroid] = useState(true);
  /** Avancer seul jusqu'au premier episode jamais ouvert (Luc, 15/12 : non par defaut). */
  const [neuf, setNeuf] = useState(false);
  const [eps, setEps] = useState<Record<number, number>>({});
  const [histo, setHisto] = useState<Trace[]>([]);
  /** null : nettoyage en cours ; sinon ce qui a ete vide. */
  const [vide, setVide] = useState<string[] | null>(null);

  useEffect(() => {
    // Retour par le routeur : la memoire JS du site (sources, carte, extraction
    // vidmoly) est encore la. Seul un rechargement l'efface.
    if (dejaMontee) {
      window.location.reload();
      return;
    }
    dejaMontee = true;
    void videTout().then((fait) => {
      setVide(fait);
      // Le code a chaud, la video a froid.
      void router.prefetch("/en/lab/lecture/voir");
      void router.prefetch(vraiePage(1, 1, "x"));
      void import("hls.js");
      void import("@/lib/lab/BancVidstack");
    });
    setHisto(historique());
    try {
      const r = JSON.parse(localStorage.getItem("banc:lecture:reglages") || "{}");
      if (r.etage != null) setEtage(r.etage);
      if (r.depart) setDepart(r.depart);
      if (r.froid === false) setFroid(false);
      if (r.neuf === true) setNeuf(true);
    } catch {
      /* rien */
    }
  }, []);
  useEffect(() => {
    localStorage.setItem("banc:lecture:reglages", JSON.stringify({ etage, depart, froid, neuf }));
  }, [etage, depart, froid, neuf]);

  /** L'episode que ce bouton ouvrira : celui demande ; avec « episode neuf », le
      premier jamais ouvert avec ce lecteur (le meme au survol, a l'appui, au clic). */
  const epDe = (id: number, lecteur: string) => {
    const voulu = eps[id] || 1;
    if (!neuf) return voulu;
    const max = ANIMES.find((a) => a[0] === id)?.[2] || voulu;
    return episodeFroid(id, voulu, Math.max(max, voulu), etage === 4 && lecteur === "auto" ? "site" : lecteur).ep;
  };

  const ouvre = (id: number, lecteur: string) => {
    if (!vide) return;
    const ep = epDe(id, lecteur);
    const cle = etage === 4 && lecteur === "auto" ? "site" : lecteur;
    // Deja ouvert : ses fichiers sont en cache, les temps sont faux (signale sur la page de lecture).
    const deja = estOuvert(id, ep, cle) ? "&deja=1" : "";
    noteOuvert(id, ep, cle);
    if (ep !== (eps[id] || 1)) setEps({ ...eps, [id]: ep });
    if (etage === 4) {
      // La vraie page : `auto` la laisse choisir son lecteur, sinon `?server=` l'impose.
      const e = lanceVraiePage(id, ep, lecteur === "auto" ? "site" : lecteur);
      const monte = () => {
        repere(e, "page montée");
        router.events.off("routeChangeComplete", monte);
      };
      router.events.on("routeChangeComplete", monte);
      void router.push(vraiePage(id, ep, lecteur));
      return;
    }
    if (etage === 5) {
      // La chauffe est partie au survol (ou a l'appui) : le chrono passe au clic.
      const e = appuie(id, ep, lecteur);
      garde();
      basculeAuClic(e);
    } else if (depart === "clic") lance(id, ep, lecteur, etage, "clic");
    void router.push(`/en/lab/lecture/voir?id=${id}&ep=${ep}&lecteur=${lecteur}&etage=${etage}${deja}`);
  };

  const bouton = "rounded px-2 py-1 text-xs font-semibold";
  return (
    <>
      <Head>
        <title>Banc de lecture • AniScroll</title>
        <meta name="robots" content="noindex" />
      </Head>
      <main className="mx-auto max-w-5xl px-4 py-8 font-karla text-white" data-banc-pret={vide ? "1" : undefined}>
        <h1 className="text-2xl font-bold">Banc de lecture</h1>
        <p className={`mt-1 text-xs ${vide ? "text-emerald-400" : "text-amber-300"}`}>
          {vide ? `À froid : ${vide.join(", ")} vidés.` : "Nettoyage des caches…"}
        </p>
        <p className="mt-1 text-xs text-white/40">
          Un épisode déjà ouvert garde ses fichiers dans le cache de Chrome (CDN) et /source dans celui du serveur
          (20 min) : aucune page ne peut les vider. Son essai est signalé « déjà ouvert » sur la page de lecture. La case
          « épisode neuf » fait avancer le numéro jusqu'au premier jamais ouvert avec ce lecteur.
        </p>
        <p className="mt-1 text-sm text-white/60">
          Clic sur un lecteur → page de lecture nue. Les temps sont comptés depuis le clic.
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-4 text-sm">
          <label className="flex items-center gap-2">
            Étage
            {[0, 1, 2, 3, 4, 5].map((n) => (
              <button key={n} onClick={() => setEtage(n)} className={`${bouton} ${etage === n ? "bg-white text-black" : "bg-white/10"}`}>
                {n}
              </button>
            ))}
          </label>
          <span className="text-white/50">
            {etage === 0 && "0 : /source + hls.js d'usine"}
            {etage === 1 && "1 : + carte des lecteurs"}
            {etage === 2 && "2 : + carte + réglages hls.js du site"}
            {etage === 3 && "3 : + Vidstack (moteur du lecteur du site, sans habillage)"}
            {etage === 4 && "4 : la vraie page de lecture (auto : le site choisit ; sinon lecteur imposé)"}
            {etage === 5 && "5 : étage 3 + la chauffe du site lancée au survol (temps négatifs = avant le clic)"}
          </span>
          <label className="flex items-center gap-2">
            Départ
            {(["clic", "page"] as const).map((d) => (
              <button key={d} onClick={() => setDepart(d)} className={`${bouton} ${depart === d ? "bg-white text-black" : "bg-white/10"}`}>
                {d === "clic" ? "au clic" : "à l'arrivée"}
              </button>
            ))}
          </label>
          <label className="flex items-center gap-2" title="épisode jamais ouvert à chaque clic, et hls.js relit manifestes et segments sur le réseau (fetch no-store)">
            <input type="checkbox" checked={froid} onChange={(e) => setFroid(e.target.checked)} />
            vidéo à froid
          </label>
          <label className="flex items-center gap-2" title="le numéro avance seul jusqu'au premier épisode jamais ouvert avec ce lecteur">
            <input type="checkbox" checked={neuf} onChange={(e) => setNeuf(e.target.checked)} />
            épisode neuf
          </label>
        </div>

        <table className="mt-6 w-full text-sm">
          <tbody>
            {ANIMES.map(([id, titre, max]) => (
              <tr
                key={id}
                className="border-b border-white/10"
                onPointerEnter={() => etage === 5 && vide && approche(id, ["auto", ...LECTEURS].map((l) => epDe(id, l)))}
              >
                <td className="py-2 pr-3">{titre}</td>
                <td className="pr-3">
                  ép.{" "}
                  <input
                    type="number"
                    min={1}
                    max={max}
                    value={eps[id] || 1}
                    onChange={(e) => setEps({ ...eps, [id]: Math.max(1, Number(e.target.value) || 1) })}
                    className="w-16 rounded bg-white/10 px-1"
                  />
                </td>
                <td className="flex flex-wrap gap-1 py-2">
                  {["auto", ...LECTEURS].map((l) => (
                    <button
                      key={l}
                      data-banc={`${id}:${l}`}
                      onClick={() => ouvre(id, l)}
                      onPointerEnter={() => etage === 5 && vide && survole(id, epDe(id, l), l)}
                      onPointerDown={() => etage === 5 && vide && appuie(id, epDe(id, l), l)}
                      onPointerLeave={() => etage === 5 && quitte()}
                      disabled={!vide || (l === "auto" && etage === 0)}
                      className={`${bouton} bg-white/10 hover:bg-white/25 disabled:opacity-30`}
                    >
                      {court(l)}
                    </button>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-8 flex items-center gap-4">
          <h2 className="text-lg font-bold">Derniers essais</h2>
          <button
            onClick={() => {
              videHistorique();
              setHisto([]);
            }}
            className={`${bouton} bg-white/10`}
          >
            vider
          </button>
        </div>
        <table className="mt-2 w-full text-xs">
          <thead className="text-left text-white/50">
            <tr>
              <th>anime</th>
              <th>lecteur</th>
              <th>ét.</th>
              <th>départ</th>
              <th className="pr-2 text-right">image / lecture</th>
              <th>repères (ms depuis le clic)</th>
            </tr>
          </thead>
          <tbody>
            {histo.map((h) => (
              <tr key={h.quand} className="border-b border-white/5 align-top">
                <td className="py-1 pr-2">
                  {ANIMES.find((a) => a[0] === h.id)?.[1] || h.id} ép.{h.ep}
                </td>
                <td className="pr-2">{court(h.server || h.lecteur)}</td>
                <td className="pr-2">{h.etage}</td>
                <td className="pr-2">{h.depart}</td>
                <td className="whitespace-nowrap pr-2 text-right font-semibold tabular-nums">
                  {h.reperes.find((r) => r.nom === "1re image affichée" || r.nom === "1re image")?.t ?? "—"} /{" "}
                  {h.reperes.find((r) => r.nom === "lecture partie")?.t ?? "—"} ms
                </td>
                <td>{h.reperes.map((r) => `${r.nom} ${r.t}`).join(" · ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </main>
    </>
  );
}
