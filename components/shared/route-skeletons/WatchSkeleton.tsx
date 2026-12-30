import Skeleton from "react-loading-skeleton";

/** Meme disposition que la page de lecture : lecteur et serveurs a gauche, episodes a
 *  droite, fiche dessous (sous le lecteur puis les episodes au telephone). */
export default function WatchSkeleton({ title }: { title: string | null }) {
  return (
    <div className="mx-auto pt-16 lg:pt-20">
      <div className="lg:max-w-[calc(100%_-_2.25rem)] [--player-col:min(100%_-_26rem,(100dvh_-_143px_-_1.125rem)_*_16_/_9)] lg:grid-cols-[var(--player-col)_minmax(0,1fr)] mx-auto flex w-full flex-col lg:grid">
        <div className="w-full min-w-0 lg:col-start-1 lg:row-start-1">
          <div className="max-lg:px-3 max-lg:pt-3">
            <div className="aspect-video w-full rounded-[12px] bg-black" />
          </div>
          <div className="mt-3 px-3 lg:px-0">
            <Skeleton height={45} borderRadius={12} />
          </div>
        </div>
        <div className="mt-4 px-3 lg:col-span-2 lg:col-start-1 lg:row-start-2 lg:mt-8 lg:px-0">
          {title ? (
            <div className="font-outfit text-lg font-semibold leading-snug text-white lg:text-2xl">{title}</div>
          ) : (
            <Skeleton width="40%" height={28} />
          )}
          <Skeleton width={120} height={16} />
        </div>
        <div className="relative overflow-hidden px-3 pt-4 lg:col-start-2 lg:row-start-1 lg:px-0 lg:pt-0">
          <div className="lg:absolute lg:inset-0 lg:left-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="mb-2 flex gap-3">
                <Skeleton width={190} height={110} borderRadius={8} />
                <div className="flex-1">
                  <Skeleton width="80%" height={14} />
                  <Skeleton width="40%" height={12} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
