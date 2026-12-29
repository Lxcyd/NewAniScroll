/* Lignes a interrupteur du menu Parametres, sorties telles quelles de
   UniversalPlayer (16/12/2026) pour que la bande-annonce de la fiche
   (TrailerVidstack) affiche la meme sans importer tout le lecteur. */
import type React from "react";
import { Rounded, type RoundedName } from "./materialRounded";

// Generic toggle row that matches Vidstack's native menu item layout — same
// icon size (22px), same spacing as Speed/Quality. Used for both Autoplay
// and Ambient lights inside the Settings menu.
export function SettingsToggleRow({
  label,
  enabled,
  onToggle,
  icon,
  iconNode,
}: {
  label: string;
  enabled: boolean;
  onToggle: (next: boolean) => void;
  // Une icone de la famille du lecteur (`icon`), ou un dessin complet
  // (`iconNode` : les badges OP/ED), qui l'emporte.
  icon?: RoundedName;
  iconNode?: React.ReactNode;
}) {
  return (
    <div
      // `menuitemcheckbox` is the role that actually supports aria-checked (a
      // plain `menuitem` doesn't). The .vds-menu-button class — not the role —
      // drives Vidstack's menu-item styling, so the chrome is unchanged.
      role="menuitemcheckbox"
      aria-checked={enabled}
      tabIndex={0}
      onClick={(e) => {
        e.stopPropagation();
        onToggle(!enabled);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onToggle(!enabled);
        }
      }}
      className="vds-menu-button as-menu-row"
      style={{
        display: "flex",
        alignItems: "center",
        cursor: "pointer",
        userSelect: "none",
      }}
    >
      {/* Match Vidstack's native menuitem icon size. Their CSS sets
          --media-menu-item-icon-size: 22px with a 6px right margin; we
          use those exact numbers so the row chrome stays uniform with
          Speed / Quality. */}
      {iconNode ? (
        <svg viewBox="0 0 24 24" fill="currentColor" className="as-ligne-ic">
          {iconNode}
        </svg>
      ) : (
        icon && <Rounded name={icon} className="as-ligne-ic" />
      )}
      <span style={{ flex: 1 }}>{label}</span>
      <TogglePill enabled={enabled} />
    </div>
  );
}

// Pill-style switch drawn by the toggle rows (and the submenu row's shortcut).
export function TogglePill({ enabled }: { enabled: boolean }) {
  return (
    <span
      aria-hidden
      style={{
        width: 28,
        height: 16,
        borderRadius: 999,
        backgroundColor: enabled ? "#E94560" : "rgba(255,255,255,0.18)",
        position: "relative",
        flexShrink: 0,
        transition: "background-color 120ms ease",
      }}
    >
      <span
        style={{
          position: "absolute",
          top: 2,
          left: enabled ? 14 : 2,
          width: 12,
          height: 12,
          borderRadius: "50%",
          backgroundColor: "#fff",
          transition: "left 120ms ease",
        }}
      />
    </span>
  );
}
