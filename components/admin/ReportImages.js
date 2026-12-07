import { useState } from "react";
import openImageInNewTab from "./openImageInNewTab";

/**
 * LES CAPTURES D'UN RAPPORT, CHARGÉES À LA DEMANDE (V2-A-2, 28/11/2026).
 *
 * La liste des rapports renvoyait jusqu'à 100 × 5 images en base64 (plusieurs
 * Mo par ouverture du panneau). Elle ne porte plus que leur nombre
 * (`image_count`) ; les images arrivent au clic, par
 * GET /api/v2/admin/bug-report?id=<id> (une ligne lue par clé primaire).
 */
export default function ReportImages({ id, count, size = "w-14 h-14" }) {
  const [images, setImages] = useState(null);
  const [busy, setBusy] = useState(false);
  const n = Number(count) || 0;
  if (!n) return null;

  if (!images) {
    return (
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            const r = await fetch(`/api/v2/admin/bug-report?id=${encodeURIComponent(id)}`, { cache: "no-store" });
            const j = r.ok ? await r.json() : null;
            setImages(Array.isArray(j?.images) ? j.images : []);
          } catch {
            setImages([]);
          } finally {
            setBusy(false);
          }
        }}
        className="mt-2 rounded px-2 py-1 font-karla text-[11px] text-white/60 ring-1 ring-white/10 hover:text-white"
      >
        {busy ? "…" : `${n} image${n > 1 ? "s" : ""}`}
      </button>
    );
  }

  return (
    <div className="mt-2 flex flex-wrap gap-1">
      {images
        .filter((src) => typeof src === "string" && /^data:image\/(png|jpeg|webp|gif);base64,/.test(src))
        .map((src, j) => (
          <button type="button" key={j} onClick={() => openImageInNewTab(src)} className={`block ${size}`} title="Open full size">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt="" className="w-full h-full rounded object-cover ring-1 ring-white/10 hover:ring-action transition-[box-shadow]" />
          </button>
        ))}
    </div>
  );
}
