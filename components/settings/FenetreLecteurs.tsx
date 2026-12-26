import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import AdaptiveDialog, { DIALOG_PANEL } from "@/components/mobile/AdaptiveDialog";
import Toggle from "@/components/shared/Toggle";
import { LECTEURS, setLecteurs, SOURCES, useLecteurs } from "@/lib/prefs/lecteursPref";
import SERVERS from "@/lib/servers";
import { serverPerfRankFrozen } from "@/lib/watch/serverPerf";

/**
 * Les lecteurs preferes et interdits (lib/prefs/lecteursPref). On tire une ligne par sa poignee ;
 * comme la fenetre des langues, l'ordre du DOM ne bouge jamais : chaque ligne est posee par un
 * `translateY`, donc rien ne se mesure ni ne saute pendant le geste.
 */
const PAS = 60; // hauteur d'une ligne et son ecart
const NOM_LANGUE: Record<string, string> = { vf: "VF", vo: "VOSTFR", multi: "Multi" };

/** L'ordre du site : le meilleur chip de chaque lecteur. */
const rang = (id: string) => Math.min(...(SERVERS as { id: string; speed?: number }[]).filter((s) => SOURCES[s.id] === id).map(serverPerfRankFrozen));

export default function FenetreLecteurs({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const pref = useLecteurs();
  const [tire, setTire] = useState<{ id: string; dy: number } | null>(null);
  const geste = useRef<{ id: string; y: number; ordre: string[] } | null>(null);

  const range = LECTEURS.map((l) => l.id).sort((a, b) => rang(a) - rang(b));
  const libres = range.filter((id) => !pref.interdits.includes(id));
  const lecteur = (id: string) => LECTEURS.find((l) => l.id === id)!;

  const deplace = (ordre: string[], id: string, vers: number) => {
    const suite = ordre.filter((x) => x !== id);
    suite.splice(Math.max(0, Math.min(suite.length, vers)), 0, id);
    setLecteurs({ auto: false, ordre: suite });
    return suite;
  };
  const bouge = (y: number) => {
    const g = geste.current;
    if (!g) return;
    // L'ordre du geste, pas celui du rendu : deux mouvements peuvent arriver avant lui.
    const de = g.ordre.indexOf(g.id);
    const dy = Math.max(-de * PAS, Math.min((libres.length - 1 - de) * PAS, y - g.y));
    const vers = Math.round(de + dy / PAS);
    if (vers === de) return setTire({ id: g.id, dy });
    // Sa place vient de changer : l'origine du geste aussi, sinon la ligne sauterait d'un cran.
    g.y += (vers - de) * PAS;
    setTire({ id: g.id, dy: dy - (vers - de) * PAS });
    g.ordre = deplace(g.ordre, g.id, vers);
  };
  const lache = () => {
    geste.current = null;
    setTire(null);
  };

  const texte = (id: string) => (
    <span className="min-w-0 flex-1">
      <span className="block truncate text-[15px] font-semibold leading-tight">{lecteur(id).nom}</span>
      <span className="block truncate text-xs text-white/50">{lecteur(id).langues.map((l) => NOM_LANGUE[l]).join(" · ")}</span>
    </span>
  );
  const BOUTON = "min-h-[36px] shrink-0 rounded-lg px-3 text-[13px] font-medium transition max-lg:min-h-[44px] disabled:opacity-30";

  return (
    <AdaptiveDialog open={open} onClose={onClose} label={t("settings.lecteurs.titre")} sheetTitle={t("settings.lecteurs.titre")} escape panelClassName={DIALOG_PANEL.replace("max-w-sm", "max-w-md")}>
      <div data-fenetre-lecteurs="" className="font-karla text-white">
        <h3 className="mb-1 text-lg font-semibold max-lg:hidden">{t("settings.lecteurs.titre")}</h3>
        <p className="mb-2 text-sm text-white/60">{t("settings.lecteurs.desc")}</p>
        <Toggle
          label={t("settings.lecteurs.auto")}
          desc={t("settings.lecteurs.autoDesc")}
          checked={pref.auto}
          // Eteint sans ordre garde : on part de celui qu'on voit.
          onChange={(auto) => setLecteurs(auto || pref.ordre.length ? { auto } : { auto, ordre: libres })}
        />
        <div className="relative mt-2" style={{ height: libres.length * PAS - 8 }} data-no-sheet-drag>
          {LECTEURS.filter((l) => libres.includes(l.id)).map(({ id, nom }) => {
            const place = libres.indexOf(id);
            const enMain = tire?.id === id;
            return (
              <div
                key={id}
                data-lecteur={id}
                data-place={place}
                style={{ transform: `translateY(${place * PAS + (enMain ? tire.dy : 0)}px)`, transition: enMain ? "none" : "transform 220ms cubic-bezier(.2,.8,.2,1)", zIndex: enMain ? 2 : 1 }}
                className={`absolute inset-x-0 top-0 flex h-[52px] items-center gap-2 rounded-xl pl-1 pr-2 ring-1 ${enMain ? "bg-[#2b2c38] ring-white/25" : "bg-[#22232d] ring-white/10"}`}
              >
                <button
                  type="button"
                  data-poignee=""
                  disabled={pref.auto}
                  aria-label={t("settings.lecteurs.deplacer", { nom })}
                  className="grid h-11 w-9 shrink-0 cursor-grab touch-none place-items-center text-white/45 transition-opacity active:cursor-grabbing disabled:cursor-default disabled:opacity-30"
                  onPointerDown={(e) => {
                    // `disabled` n'arrete pas les evenements pointeur.
                    if (pref.auto || (e.pointerType === "mouse" && e.button !== 0)) return;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    geste.current = { id, y: e.clientY, ordre: libres };
                    setTire({ id, dy: 0 });
                  }}
                  onPointerMove={(e) => bouge(e.clientY)}
                  onPointerUp={lache}
                  onPointerCancel={lache}
                  onKeyDown={(e) => {
                    const d = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
                    if (!d) return;
                    e.preventDefault();
                    deplace(libres, id, place + d);
                  }}
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-5 w-5" aria-hidden><path d="M5 9h14M5 15h14" /></svg>
                </button>
                <span className="w-5 shrink-0 text-center text-sm font-bold tabular-nums text-white/50">{place + 1}</span>
                {texte(id)}
                <button type="button" data-interdit="" disabled={libres.length === 1} onClick={() => setLecteurs({ interdits: [...pref.interdits, id] })} className={`${BOUTON} text-white/60 hover:bg-red-500/15 hover:text-red-300`}>
                  {t("settings.lecteurs.interdire")}
                </button>
              </div>
            );
          })}
        </div>
        {pref.interdits.length > 0 && (
          <div className="mt-5" data-interdits="">
            <div className="text-sm font-semibold text-red-300/90">{t("settings.lecteurs.interdits")}</div>
            <div className="mb-2 mt-0.5 text-xs text-white/50">{t("settings.lecteurs.interditsDesc")}</div>
            <div className="flex flex-col gap-2">
              {pref.interdits.map((id) => (
                <div key={id} className="flex h-[52px] items-center gap-2 rounded-xl bg-red-500/[0.07] pl-4 pr-2 ring-1 ring-red-400/20">
                  {texte(id)}
                  <button type="button" data-autorise={id} onClick={() => setLecteurs({ interdits: pref.interdits.filter((x) => x !== id) })} className={`${BOUTON} bg-white/10 text-white hover:bg-white/15`}>
                    {t("settings.lecteurs.autoriser")}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </AdaptiveDialog>
  );
}
