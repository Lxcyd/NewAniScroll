/* Lignes a interrupteur du menu Parametres, sorties telles quelles de
   UniversalPlayer (16/12/2026) pour que la bande-annonce de la fiche
   (TrailerVidstack) affiche la meme sans importer tout le lecteur. */
import type React from "react";
import { Icone, type NomIcone } from "./icones";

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
  icon?: NomIcone;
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
        icon && <Icone name={icon} className="as-ligne-ic" />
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

// Action row (vs toggle row): used on small layout to surface Download /
// Subs / Cast as plain Settings-menu items, since the bottom bar is too
// narrow on phones to host them as standalone buttons. Either renders a
// download link OR fires an onClick — exactly one of `href` / `onClick`
// is required.
export function SettingsActionRow({
  label,
  icon,
  href,
  downloadFilename,
  onClick,
}: {
  label: string;
  icon: NomIcone;
  href?: string;
  downloadFilename?: string;
  onClick?: () => void;
}) {
  const content = (
    <>
      <Icone name={icon} className="as-ligne-ic" />
      <span style={{ flex: 1 }}>{label}</span>
    </>
  );
  const sharedStyle: React.CSSProperties = {
    display: "flex",
    alignItems: "center",
    cursor: "pointer",
    userSelect: "none",
    color: "inherit",
    textDecoration: "none",
  };
  if (href) {
    return (
      <a
        role="menuitem"
        data-menu-action=""
        tabIndex={0}
        className="vds-menu-button as-menu-row"
        href={href}
        download={downloadFilename}
        style={sharedStyle}
      >
        {content}
      </a>
    );
  }
  return (
    <div
      role="menuitem"
      data-menu-action=""
      tabIndex={0}
      onClick={(e) => {
        e.stopPropagation();
        onClick?.();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick?.();
        }
      }}
      className="vds-menu-button as-menu-row"
      style={sharedStyle}
    >
      {content}
    </div>
  );
}

/** Un choix parmi plusieurs dans une de nos sections : le dessin des listes de Vidstack (Vitesse, Qualite). */
export function SettingsRadioRow({ label, checked, onSelect }: { label: string; checked: boolean; onSelect: () => void }) {
  return (
    <div
      role="menuitemradio"
      aria-checked={checked}
      tabIndex={0}
      className="vds-radio"
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
    >
      <div className="vds-radio-check" />
      <span className="vds-radio-label">{label}</span>
    </div>
  );
}

// Row injected into Vidstack's Settings menu (above Speed/Quality/Captions).
// Mirrors the visual style of `.vds-menu-button` so it doesn't look bolted on.
// We render with role=menuitemcheckbox + aria-checked so screen readers announce
// the toggle state correctly.
// Navigational row that opens a sub-panel inside the Settings menu (mirrors how
// Speed / Quality drill into their own panel). Shows a trailing chevron and,
// optionally, the current value as a hint — same chrome as the toggle rows.
export function SettingsSubmenuRow({
  label,
  hint,
  toggle,
  onOpen,
  icon,
  Dessin,
}: {
  label: string;
  hint?: string;
  /** Shortcut switch before the chevron: the pill toggles, the rest of the
   *  row still opens the sub-panel. */
  toggle?: { enabled: boolean; onToggle: (next: boolean) => void; label: string };
  onOpen: () => void;
  icon?: NomIcone;
  /** Une icone de Vidstack, a la place d'une des notres. */
  Dessin?: React.ComponentType<{ className?: string }>;
}) {
  return (
    <div
      role="menuitem"
      tabIndex={0}
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
      }}
      className="vds-menu-button as-menu-row"
      style={{ display: "flex", alignItems: "center", cursor: "pointer", userSelect: "none" }}
    >
      {Dessin ? <Dessin className="as-ligne-ic" /> : icon && <Icone name={icon} className="as-ligne-ic" />}
      <span style={{ flex: 1 }}>{label}</span>
      {hint && (
        <span style={{ opacity: 0.6, marginRight: 4, fontSize: "0.92em" }}>{hint}</span>
      )}
      {toggle && (
        <span
          role="switch"
          aria-checked={toggle.enabled}
          aria-label={toggle.label}
          tabIndex={0}
          onClick={(e) => {
            e.stopPropagation();
            toggle.onToggle(!toggle.enabled);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              e.stopPropagation();
              toggle.onToggle(!toggle.enabled);
            }
          }}
          // Wider hit area than the 28 px pill, so a near miss doesn't open
          // the sub-panel instead.
          style={{ display: "flex", padding: "6px 4px", margin: "-6px 2px -6px 0" }}
        >
          <TogglePill enabled={toggle.enabled} />
        </span>
      )}
      {/* chevron-right */}
      <Icone name="chevronRight" className="as-ligne-chevron" />
    </div>
  );
}

// Header row of a sub-panel: a back arrow + title that returns to the main
// Settings list. Matches Vidstack's own submenu back affordance.
export function SettingsSubmenuHeader({ label, onBack }: { label: string; onBack: () => void }) {
  return (
    <div
      role="menuitem"
      tabIndex={0}
      onClick={(e) => {
        e.stopPropagation();
        onBack();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onBack();
        }
      }}
      className="vds-menu-button as-menu-row"
      style={{
        display: "flex",
        alignItems: "center",
        cursor: "pointer",
        userSelect: "none",
        fontWeight: 600,
      }}
    >
      {/* chevron-left */}
      <Icone name="chevronLeft" className="as-ligne-ic" />
      <span style={{ flex: 1 }}>{label}</span>
    </div>
  );
}
