import { useRef, useState, type ComponentProps, type CSSProperties, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Menu, type MenuInstance } from "@vidstack/react";
import { useTranslation } from "react-i18next";
import { Icone } from "./icones";
import { partageLangues } from "@/lib/watch/langueSousTitres";
import { SettingsActionRow, SettingsSubmenuHeader, SettingsSubmenuRow, SettingsToggleRow } from "./settingsRows";

export type PisteSousTitres = { label: string; language: string };

/** La piste a rallumer : langue retenue, puis francais, puis anglais, puis la premiere. */
export function pisteARallumer(pistes: PisteSousTitres[]): number {
  let voulue = "";
  try {
    voulue = (localStorage.getItem("moopa.subs.lang") || "").toLowerCase();
  } catch {}
  for (const code of [voulue, "fr", "en"]) {
    const i = code ? pistes.findIndex((p) => (p.language || "").toLowerCase() === code) : -1;
    if (i >= 0) return i;
  }
  return 0;
}

/**
 * LE MENU DES SOUS-TITRES, au PC : un vrai menu de Vidstack (Luc, 30/12/2026), bati comme ses menus
 * Chapitres et Reglages. Place, animation, clavier et fermeture viennent de lui.
 * A rendre DANS <MediaPlayer> : ses menus lisent le lecteur par le contexte React.
 */
export default function MenuSousTitres({
  menuRef,
  pistes,
  active,
  onChoix,
  onPersonnaliser,
  className,
  style,
}: {
  menuRef: RefObject<MenuInstance>;
  pistes: PisteSousTitres[];
  /** -1 : eteints. */
  active: number;
  onChoix: (index: number) => void;
  onPersonnaliser: () => void;
  className: string;
  style: CSSProperties;
}) {
  const { t } = useTranslation();
  /* Vidstack arrete les clics au bord de son menu, avant React : nos lignes passent par un portail
     pose dedans, ou React ecoute lui-meme (comme dans le menu Reglages). */
  const [zone, setZone] = useState<HTMLDivElement | null>(null);
  /* La fin du menu : un second portail, sous la liste (« Autres langues »). */
  const [bas, setBas] = useState<HTMLDivElement | null>(null);
  const { premieres, autres } = partageLangues(pistes);
  /* `null` : menu juste ouvert, rien ne glisse. Ensuite, une section est seule a l'ecran, comme dans les reglages. */
  const [section, setSection] = useState<"langues" | "liste" | null>(null);
  const tout = section === "langues" && autres.length > 0;
  const boite = useRef<HTMLDivElement>(null);
  const va = (ou: "langues" | "liste") => {
    setSection(ou);
    if (boite.current) boite.current.scrollTop = 0;
  };
  const nom = (i: number) => pistes[i].label || pistes[i].language || t("player.track", { n: i + 1 });
  const ferme = () => menuRef.current?.close();
  return (
    <Menu.Root
      ref={menuRef}
      className="vds-menu"
      // Apres sa sortie : la liste ne change pas dans un menu qui se ferme.
      onClose={() => window.setTimeout(() => setSection(null), 200)}
    >
      <Menu.Button
        className={`vds-menu-button ${className}`}
        style={style as ComponentProps<typeof Menu.Button>["style"]}
        aria-label={t("player.subtitles")}
        data-bulle={t("player.subtitles")}
      >
        <Icone name="subtitles" className="vds-icon" />
      </Menu.Button>
      {/* `placement` et `offset` : ceux de ses menus. */}
      <Menu.Items ref={boite} className="vds-menu-items as-menu-st" data-section={section ?? undefined} placement="top end" offset={26}>
        <div ref={setZone} style={{ display: "contents" }} />
        {zone &&
          createPortal(
            tout ? (
              <SettingsSubmenuHeader label={t("player.otherLanguages")} onBack={() => va("liste")} />
            ) : (<>
              <SettingsToggleRow
                label={t("player.subtitles")}
                enabled={active >= 0}
                onToggle={(oui) => onChoix(oui ? pisteARallumer(pistes) : -1)}
                icon="subtitles"
              />
              <SettingsActionRow
                label={t("player.customizeSubtitles")}
                onClick={() => {
                  ferme();
                  onPersonnaliser();
                }}
                icon="settings"
              />
            </>),
            zone,
          )}
        <Menu.RadioGroup key={tout ? "autres" : "premieres"} className="vds-radio-group" value={String(active)}>
          {(tout ? autres : premieres).map((i) => (
            <Menu.Radio
              key={i}
              className="vds-radio"
              value={String(i)}
              onSelect={() => {
                onChoix(i);
                ferme();
              }}
            >
              <div className="vds-radio-check" />
              <span className="vds-radio-label">{nom(i)}</span>
            </Menu.Radio>
          ))}
        </Menu.RadioGroup>
        <div ref={setBas} style={{ display: "contents" }} />
        {bas &&
          !tout &&
          autres.length > 0 &&
          createPortal(
            <SettingsSubmenuRow
              label={t("player.otherLanguages")}
              hint={autres.includes(active) ? nom(active) : String(autres.length)}
              onOpen={() => va("langues")}
            />,
            bas,
          )}
      </Menu.Items>
    </Menu.Root>
  );
}
