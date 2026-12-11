import { Trans, useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";

import type { MusicTrack } from "~/bindings";

import { resolveTrackTitle } from "./download-store";
import MusicArtwork from "./MusicArtwork";
import { downloadsQuery } from "./queries";
import { enqueueMusic, trackKey } from "./session";
import { useMusicActions } from "./use-music-actions";

export default function MusicHighlights({
  tracks,
  related,
}: {
  tracks: MusicTrack[];
  related?: MusicTrack[];
}) {
  const { t } = useLingui();
  const actions = useMusicActions();
  const downloads = useQuery(downloadsQuery());

  function covers(items: MusicTrack[]) {
    return (
      <div className="grid grid-cols-3 gap-x-3 gap-y-4 xl:grid-cols-6">
        {items.slice(0, 6).map((track) => {
          const title = resolveTrackTitle(track, downloads.data);
          return (
            <button
              key={trackKey(track)}
              type="button"
              disabled={actions.busy}
              onClick={() =>
                void actions.run(() => enqueueMusic([track], "play"))
              }
              aria-label={t({
                message: `播放 ${title}`,
                comment: "播放推荐歌曲",
              })}
              className={cn(
                "group focus-visible:ring-ring flex min-w-0 flex-col gap-2 rounded-lg text-left outline-none focus-visible:ring-2",
              )}
            >
              <span className="aspect-square w-full">
                <MusicArtwork url={track.artworkUrl} />
              </span>
              <span className="line-clamp-2 text-sm font-medium group-hover:underline">
                {title}
              </span>
              <span className="text-muted-foreground w-full truncate text-xs">
                {track.creator}
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 pb-4">
      {tracks.length ? (
        <section className="flex flex-col gap-3">
          <h3 className="text-sm font-medium">
            <Trans>热门推荐</Trans>
          </h3>
          {covers(tracks)}
        </section>
      ) : null}
      {related?.length ? (
        <section className="flex flex-col gap-3">
          <h3 className="text-sm font-medium">
            <Trans>相似推荐</Trans>
          </h3>
          {covers(related)}
        </section>
      ) : null}
      <h3 className="text-sm font-medium">
        <Trans>热门歌曲</Trans>
      </h3>
    </div>
  );
}
