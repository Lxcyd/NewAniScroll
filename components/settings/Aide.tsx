import dynamic from "next/dynamic";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { IdAide } from "./AideFenetre";
import { Fenetres } from "./Fenetres";

/** L'intention suffit a preparer la fenetre, et la connexion a YouTube pour la seule scene qui en a besoin. */
function prepare(id: IdAide) {
  void import("./AideFenetre");
  if (id !== "ambiance") return;
  void import("./aides/Ambiance");
  for (const href of ["https://www.youtube-nocookie.com", "https://i.ytimg.com"]) {
    if (document.head.querySelector(`link[rel="preconnect"][href="${href}"]`)) continue;
    document.head.append(Object.assign(document.createElement("link"), { rel: "preconnect", href }));
  }
}

const AideFenetre = dynamic(() => import("./AideFenetre"), { ssr: false });

/** Le petit « i » d'un reglage complique (docs/COMPOSANTS.md) : il ouvre son explication, chargee a ce
    moment-la. A passer en `aide` a une ligne ; textes dans `settings.aide.<id>`. */
export default function Aide({ id }: { id: IdAide }) {
  const { t } = useTranslation();
  const [vue, setVue] = useState(false);
  const [ouverte, setOuverte] = useState(false);
  const titre = String(t(`settings.aide.${id}.titre`));
  return (
    <>
      <button
        type="button"
        data-aide={id}
        aria-haspopup="dialog"
        aria-label={String(t("settings.aide.ouvrir", { nom: titre }))}
        onPointerEnter={() => prepare(id)}
        onFocus={() => prepare(id)}
        onClick={() => {
          setVue(true);
          setOuverte(true);
        }}
        // 18 px dessines, 44 au doigt.
        className="relative ml-1.5 inline-grid h-[18px] w-[18px] place-items-center rounded-full align-[-3px] text-white/45 transition-colors before:absolute before:-inset-1.5 before:content-[''] hover:text-white max-lg:before:-inset-[13px]"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="h-[18px] w-[18px]">
          <circle cx="12" cy="12" r="9.5" />
          <path d="M12 11v5.5M12 7.6v.1" />
        </svg>
      </button>
      {vue && (
        <Fenetres>
          <AideFenetre id={id} titre={titre} open={ouverte} onClose={() => setOuverte(false)} />
        </Fenetres>
      )}
    </>
  );
}
