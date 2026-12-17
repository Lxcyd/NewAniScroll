/* Lignes a interrupteur du menu Parametres, sorties telles quelles de
   UniversalPlayer (16/12/2026) pour que la bande-annonce de la fiche
   (TrailerVidstack) affiche la meme sans importer tout le lecteur. */
import type React from "react";

// Generic toggle row that matches Vidstack's native menu item layout — same
// icon size (22px), same spacing as Speed/Quality. Used for both Autoplay
// and Ambient lights inside the Settings menu.
export function SettingsToggleRow({
  label,
  enabled,
  onToggle,
  iconPath,
  iconNode,
}: {
  label: string;
  enabled: boolean;
  onToggle: (next: boolean) => void;
  // Provide EITHER a single-path icon (`iconPath`) or a full SVG body
  // (`iconNode`, for icons that need <rect>/<text>/multiple elements, e.g. the
  // OP/ED badges). `iconNode` wins when both are set.
  iconPath?: string;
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
      <svg
        viewBox="0 0 24 24"
        fill="currentColor"
        style={{ width: 22, height: 22, marginRight: 6, flexShrink: 0 }}
      >
        {iconNode ?? <path d={iconPath} />}
      </svg>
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
