import { useState, type ComponentProps, type CSSProperties, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Menu, type MenuInstance } from "@vidstack/react";
import { useTranslation } from "react-i18next";
import { Icone } from "./icones";
import { SettingsActionRow, SettingsToggleRow } from "./settingsRows";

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
  const ferme = () => menuRef.current?.close();
  return (
    <Menu.Root ref={menuRef} className="vds-menu">
      <Menu.Button
        className={`vds-menu-button ${className}`}
        style={style as ComponentProps<typeof Menu.Button>["style"]}
        aria-label={t("player.subtitles")}
        data-bulle={t("player.subtitles")}
      >
        <Icone name="subtitles" className="vds-icon" />
      </Menu.Button>
      {/* `placement` et `offset` : ceux de ses menus. */}
      <Menu.Items className="vds-menu-items" placement="top end" offset={26}>
        <div ref={setZone} style={{ display: "contents" }} />
        {zone &&
          createPortal(
            <>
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
            </>,
            zone,
          )}
        <Menu.RadioGroup className="vds-radio-group" value={String(active)}>
          {pistes.map((p, i) => (
            <Menu.Radio
              key={`${p.language}-${i}`}
              className="vds-radio"
              value={String(i)}
              onSelect={() => {
                onChoix(i);
                ferme();
              }}
            >
              <div className="vds-radio-check" />
              <span className="vds-radio-label">{p.label || p.language || t("player.track", { n: i + 1 })}</span>
            </Menu.Radio>
          ))}
        </Menu.RadioGroup>
      </Menu.Items>
    </Menu.Root>
  );
}
