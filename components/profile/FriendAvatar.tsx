import MediaThumb from "@/components/profile/MediaThumb";
import { cropStyle, FrameTileImage } from "@/components/profile/FramedAvatar";
import type { FriendCard } from "@/lib/friends/client";

/**
 * L'avatar de quelqu'un dans une LISTE (amis, demandes, recherche, affinité) : la photo choisie
 * au studio, son cadrage et son cadre, comme sur son profil (29/12/2026, Luc). Le cadre a la
 * géométrie de FramedAvatar (1,2 fois la photo) et ne s'anime qu'à l'approche de l'écran.
 */
export default function FriendAvatar({ card, size, className = "" }: { card: Pick<FriendCard, "name" | "avatar" | "frame" | "crop">; size: number; className?: string }) {
  const anneau = card.frame ? "" : "ring-2 ring-white/10";
  return (
    <span className={`relative block shrink-0 ${className}`} style={{ width: size, height: size }}>
      {card.avatar ? (
        <span className={`block h-full w-full overflow-hidden rounded-full ${anneau}`}>
          <MediaThumb src={card.avatar} lazy className="h-full w-full object-cover" style={cropStyle(card.crop)} />
        </span>
      ) : (
        <span
          className={`flex h-full w-full items-center justify-center rounded-full bg-gradient-to-br from-white/[0.14] to-white/[0.04] font-outfit font-bold text-white ${anneau}`}
          style={{ fontSize: size * 0.4 }}
        >
          {card.name.charAt(0).toUpperCase()}
        </span>
      )}
      {card.frame ? (
        <FrameTileImage asset={card.frame} className="pointer-events-none absolute -left-[10%] -top-[10%] h-[120%] w-[120%] max-w-none select-none" />
      ) : null}
    </span>
  );
}
