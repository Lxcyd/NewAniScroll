import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import Sheet from "@/components/mobile/Sheet";
import ColorPicker from "@/components/shared/ColorPicker";
import { getLang, LANG_EVENT, setLang, type Lang } from "@/lib/i18n/languagePref";
import { useTouchUI } from "@/lib/mobile/useTouchUI";
import { ACCENT_PRESETS, DEFAULT_ACCENT, setAccent, useAccent } from "@/lib/prefs/accentColor";
import { setTitlePref, useTitlePref } from "@/lib/prefs/titlePref";
import { Carte, Choix, Ligne, Section } from "./Lignes";

export default function Apparence({ panneau }: { panneau?: boolean }) {
  const { t } = useTranslation();
  const touch = useTouchUI();
  const accent = useAccent();
  const titres = useTitlePref();
  const [libre, setLibre] = useState(false);
  // Rendu « en » avant le montage : le serveur ne connait pas la langue.
  const [langue, setLangue] = useState<Lang>("en");
  useEffect(() => {
    const lis = () => setLangue(getLang());
    lis();
    window.addEventListener(LANG_EVENT, lis);
    return () => window.removeEventListener(LANG_EVENT, lis);
  }, []);

  return (
    <Section id="appearance" titre={t("settings.appearance.title")}>
      <Carte>
        <div className="relative py-4">
          <div className="flex items-center justify-between gap-4">
            <div className="text-sm font-medium">{t("settings.theme.accent")}</div>
            {accent.toLowerCase() !== DEFAULT_ACCENT.toLowerCase() && (
              <button type="button" onClick={() => setAccent(DEFAULT_ACCENT)} className="text-xs text-white/60 underline hover:text-white">
                {t("settings.theme.reset")}
              </button>
            )}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3" data-couleurs="">
            {ACCENT_PRESETS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setAccent(c)}
                aria-label={c}
                aria-pressed={accent.toLowerCase() === c.toLowerCase()}
                className={`h-9 w-9 rounded-full transition-transform hover:scale-110 ${accent.toLowerCase() === c.toLowerCase() ? "ring-2 ring-white ring-offset-2 ring-offset-secondary" : ""}`}
                style={{ background: c }}
              />
            ))}
            <div className={`flex ${panneau ? "" : "relative"}`}>
              <button
                type="button"
                data-couleur-libre=""
                onClick={() => setLibre((o) => !o)}
                title={t("settings.theme.custom")}
                aria-label={t("settings.theme.custom")}
                aria-expanded={libre}
                className={`h-9 w-9 rounded-full transition-transform hover:scale-110 ${libre ? "ring-2 ring-white" : "ring-1 ring-white/20"}`}
                style={{ background: "conic-gradient(red, orange, yellow, lime, cyan, blue, magenta, red)" }}
              />
              {touch ? (
                <Sheet open={libre} onClose={() => setLibre(false)} title={t("settings.theme.custom")} contentClassName="px-4 pb-5">
                  <div data-no-sheet-drag>
                    <ColorPicker value={accent} onChange={setAccent} />
                  </div>
                </Sheet>
              ) : libre ? (
                <>
                  <button type="button" aria-label={t("common.close")} onClick={() => setLibre(false)} className={`fixed ${panneau ? "inset-y-0 left-0 right-0" : "inset-0"} z-40 cursor-default`} />
                  <div className={`absolute left-1/2 ${panneau ? "top-full mt-2" : "top-11"} z-50 w-[290px] max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-2xl bg-[#15161d] p-1.5 shadow-[0_24px_60px_rgba(0,0,0,.7)] ring-1 ring-white/10`}>
                    <ColorPicker value={accent} onChange={setAccent} />
                  </div>
                </>
              ) : null}
            </div>
          </div>
        </div>
        <Ligne large titre={t("settings.interfaceLanguage")}>
          <Choix<Lang> label={t("settings.interfaceLanguage")} value={langue} onChange={(l) => { setLangue(l); setLang(l); }} options={[{ value: "en", label: t("language.en") }, { value: "fr", label: t("language.fr") }]} />
        </Ligne>
        <Ligne large titre={t("settings.animeTitleLanguage")} desc={t("settings.animeTitleLanguageDesc")}>
          <Choix label={t("settings.animeTitleLanguage")} value={titres} onChange={setTitlePref} options={[{ value: "en", label: t("language.en") }, { value: "romaji", label: "Romaji" }]} />
        </Ligne>
      </Carte>
    </Section>
  );
}
