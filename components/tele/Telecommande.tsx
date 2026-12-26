import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import AdaptiveDialog from "@/components/mobile/AdaptiveDialog";
import Sheet from "@/components/mobile/Sheet";
import EpisodeLists from "@/components/watch/secondary/episodeLists";
import { usePlayerPrefs } from "@/lib/prefs/playerPrefs";
import { getServer } from "@/lib/servers";
import { Curseur } from "@/components/shared/Curseur";
import { useTouchUI } from "@/lib/mobile/useTouchUI";
import { useTele } from "@/lib/tele/etat";
import { useInfos, voisin } from "@/lib/tele/infos";
import { agrandis, arrete, bascule, cherche, choisis, estVF, installe, muet, nomLecteur, poseTraduction, saute, va, vitesse, volume } from "@/lib/tele/seance";
import BarreChapitres from "./BarreChapitres";
import EcranTele from "./EcranTele";
import { Icone } from "./icones";
import LecteurTele from "./LecteurTele";
import Reduite from "./Reduite";
import SousTitresTele from "./SousTitresTele";

/**
 * LA TELECOMMANDE (proposition 2, choisie par Luc le 25/12/2026). Visible seulement
 * quand la tele a dit qu'elle lit (`prete`) : elle suit d'une page a l'autre. A gauche tout ce qui agit sur
 * l'episode, a droite les episodes ; « Arreter » a cote du nom de la tele.
 */
type Panneau = "lecteur" | "soustitres" | null;
const LANGUE: Record<string, string> = { multi: "player.langMulti", vo: "player.langVO", vf: "player.langVF" };
const VITESSES = [1, 1.25, 1.5, 2, 0.75];
const ROND = "grid h-12 w-12 shrink-0 place-items-center rounded-full transition-colors hover:bg-white/[0.09] active:scale-95 disabled:pointer-events-none disabled:opacity-30";
const PUCE = "inline-flex min-h-[40px] items-center gap-2 rounded-full bg-white/[0.08] px-4 font-karla text-[14px] font-bold transition-colors hover:bg-white/[0.14] aria-pressed:bg-white aria-pressed:text-[#0e0e16]";

export default function Telecommande() {
  const { t } = useTranslation();
  const agrandie = useTele((e) => e.agrandie);
  const la = useTele((e) => e.via != null && e.prete);
  useEffect(() => {
    poseTraduction(t as any);
    installe();
  }, [t]);
  return (
    <>
      {la && !agrandie && <Reduite />}
      <AdaptiveDialog
        open={la && agrandie}
        onClose={() => agrandis(false)}
        escape
        label={t("tele.title")}
        sheetTitle={<EnTete />}
        sheetClassName="as-tele px-4 pb-2"
        panelClassName="as-dialog as-tele-pc flex w-full max-w-[1120px] flex-col gap-4 rounded-[22px] bg-secondary p-5 text-white ring-1 ring-white/10"
      >
        <Corps />
      </AdaptiveDialog>
    </>
  );
}

function EnTete() {
  const { t } = useTranslation();
  const appareil = useTele((e) => e.appareil);
  return (
    <div className="flex items-center gap-2.5 text-white">
      <button type="button" onClick={() => agrandis(false)} aria-label={t("tele.minimize")} title={t("tele.minimize")} className="-ml-2 grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-white/[0.09]">
        <Icone nom="reduire" />
      </button>
      <span className="min-w-0 truncate font-outfit text-[17px] font-semibold">{appareil || t("tele.tv")}</span>
      <button type="button" onClick={arrete} className="ml-1 inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-[rgba(233,69,96,0.15)] pl-2.5 pr-3.5 font-karla text-[14px] font-bold text-[#ff8296] transition-colors hover:bg-action hover:text-white">
        <Icone nom="arreter" taille={17} />
        {t("tele.stop")}
      </button>
    </div>
  );
}

function Corps() {
  const { t } = useTranslation();
  const touch = useTouchUI();
  const media = useTele((e) => e.media);
  const [panneau, setPanneau] = useState<Panneau>(null);
  const ferme = () => setPanneau(null);
  if (!media)
    return (
      <>
        {!touch && <EnTete />}
        <p className="py-14 text-center font-karla text-[15px] text-white/70">{t("tele.idle")}</p>
      </>
    );
  const gauche = <Commandes panneau={panneau} onPanneau={(p) => setPanneau((v) => (v === p ? null : p))} />;
  if (touch)
    return (
      <>
        {gauche}
        <Episodes />
        <Sheet open={panneau === "lecteur"} onClose={ferme} title={t("tele.player")} contentClassName="px-5 pb-6 pt-1">
          <LecteurTele onFini={ferme} />
        </Sheet>
        <Sheet open={panneau === "soustitres"} onClose={ferme} title={t("tele.subsTitle")} contentClassName="px-5 pb-6 pt-1">
          <SousTitresTele />
        </Sheet>
      </>
    );
  return (
    <>
      <EnTete />
      <div className="as-tele-deux">
        <div className="flex min-w-0 flex-col gap-4 overflow-y-auto scrollbar-hide">{gauche}</div>
        {/* Les reglages prennent la place des episodes : la tele reste sous les yeux. La liste
            reste montee, avec sa recherche et son defilement. */}
        {panneau && (
          <div className="min-h-0 overflow-y-auto pr-2">
            <button type="button" onClick={ferme} className="mb-4 inline-flex items-center gap-1.5 font-outfit text-[17px] font-semibold">
              <Icone nom="retour" taille={19} />
              {t(panneau === "lecteur" ? "tele.player" : "tele.subsTitle")}
            </button>
            {panneau === "lecteur" ? <LecteurTele onFini={ferme} /> : <SousTitresTele />}
          </div>
        )}
        <div className={panneau ? "hidden" : "min-h-0"}>
          <Episodes />
        </div>
      </div>
    </>
  );
}

function Commandes({ panneau, onPanneau }: { panneau: Panneau; onPanneau: (p: Panneau) => void }) {
  const { t } = useTranslation();
  const { seekStep } = usePlayerPrefs();
  const media = useTele((e) => e.media)!;
  const lecture = useTele((e) => e.lecture);
  const charge = useTele((e) => e.charge);
  const temps = useTele((e) => Math.floor(e.temps));
  const duree = useTele((e) => e.duree);
  const segments = useTele((e) => e.segments);
  const vol = useTele((e) => e.volume);
  const coupe = useTele((e) => e.muet);
  const v = useTele((e) => e.vitesse);
  const cap = useTele((e) => e.capacites);
  const vf = estVF(media.server);
  const infos = useInfos(media.aniId, vf);
  return (
    <>
      <EcranTele />
      <div className="min-w-0">
        <h2 className="truncate font-outfit text-[20px] font-semibold leading-tight">{media.titre}</h2>
        <p className="truncate font-karla text-[14.5px] text-white/60">{media.sousTitre}</p>
      </div>
      <BarreChapitres temps={temps} duree={duree} segments={segments} onCherche={cherche} />
      <div className="flex items-center justify-center gap-3">
        <button type="button" className={ROND} disabled={!voisin(infos, media.episode, -1)} onClick={() => void va(-1)} aria-label={t("player.previousEpisode")} title={t("player.previousEpisode")}>
          <Icone nom="precedent" />
        </button>
        <button type="button" className={`${ROND} relative`} disabled={charge} onClick={() => saute(-seekStep)} aria-label={t("tele.backN", { n: seekStep })} title={t("tele.backN", { n: seekStep })}>
          <Icone nom="recule" taille={31} />
          <span className="absolute font-karla text-[10px] font-bold tabular-nums">{seekStep}</span>
        </button>
        <button type="button" disabled={charge} onClick={bascule} aria-label={t(lecture ? "player.pause" : "player.play")} className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-white text-[#0e0e16] transition-transform active:scale-95 disabled:opacity-40">
          <Icone nom={lecture ? "pause" : "lecture"} taille={26} />
        </button>
        <button type="button" className={`${ROND} relative`} disabled={charge} onClick={() => saute(seekStep)} aria-label={t("tele.forwardN", { n: seekStep })} title={t("tele.forwardN", { n: seekStep })}>
          <Icone nom="avance" taille={31} />
          <span className="absolute font-karla text-[10px] font-bold tabular-nums">{seekStep}</span>
        </button>
        <button type="button" className={ROND} disabled={!voisin(infos, media.episode, 1)} onClick={() => void va(1)} aria-label={t("player.nextEpisode")} title={t("player.nextEpisode")}>
          <Icone nom="suivant" />
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        {cap.volume && <div className="flex min-w-[150px] flex-1 items-center gap-2" data-no-sheet-drag="">
          <button type="button" onClick={muet} aria-label={t(coupe ? "player.unmute" : "player.mute")} className="grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-white/[0.09]">
            <Icone nom={coupe ? "muet" : "son"} />
          </button>
          <Curseur min={0} max={100} value={coupe ? 0 : Math.round(vol * 100)} label={t("player.volume")} texte={`${Math.round(vol * 100)} %`} onChange={(n) => volume(n / 100)} className="flex-1" />
        </div>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className={PUCE} aria-pressed={panneau === "lecteur"} onClick={() => onPanneau("lecteur")} title={t("tele.player")}>
            {nomLecteur(media.server)} · {t(LANGUE[getServer(media.server)?.lang ?? "vo"])}
          </button>
          <button type="button" className={PUCE} aria-pressed={panneau === "soustitres"} onClick={() => onPanneau("soustitres")}>
            <Icone nom="soustitres" taille={18} />
            {t("player.subtitles")}
          </button>
          {cap.vitesse && (
            <button type="button" className={`${PUCE} tabular-nums`} onClick={() => void vitesse(VITESSES[(VITESSES.indexOf(v) + 1) % VITESSES.length])} aria-label={`${t("tele.speed")} ×${v}`} title={t("tele.speed")}>
              ×{v}
            </button>
          )}
        </div>
      </div>
    </>
  );
}

/** La liste de la page de lecture. Choisir une saison la montre sans toucher a la tele ;
    choisir un episode l'envoie. */
function Episodes() {
  const media = useTele((e) => e.media)!;
  const [saison, setSaison] = useState(media.aniId);
  useEffect(() => setSaison(media.aniId), [media.aniId]);
  const vf = estVF(media.server);
  const infos = useInfos(saison, vf);
  const ici = saison === media.aniId;
  const piste = useMemo(() => (ici ? { playing: { number: media.episode } } : undefined), [ici, media.episode]);
  /* Le temps de la premiere reponse, une fiche minimale : la liste dessine ses formes grises. */
  const attente = useMemo(() => ({ id: saison, title: {} }), [saison]);
  return (
    <div className="as-tele-liste">
      <EpisodeLists
        info={infos?.info ?? attente}
        map={infos?.carte as any}
        providerId={infos?.fournisseur ?? ""}
        watchId={ici ? String(media.episode) : ""}
        episode={infos?.episodes as any}
        track={piste as any}
        dub={vf ? "true" : ""}
        server={media.server}
        onPick={(item) => infos && void choisis(infos, item)}
        onSeason={(s) => setSaison(Number(s.id))}
      />
    </div>
  );
}
