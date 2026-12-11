import { Trans, useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { Check } from "lucide-react";

import type { MusicTrack } from "~/bindings";

import { findDownload } from "./download-store";
import MusicArtwork from "./MusicArtwork";
import { downloadsQuery } from "./queries";
import { enqueueMusic, trackKey } from "./session";
import TrackActions from "./TrackActions";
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
          const downloaded = findDownload(track, downloads.data);
          const title = downloaded?.displayName ?? track.title;
          return (
            <div key={trackKey(track)} className="flex min-w-0 flex-col gap-1">
              <button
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
              </button>
              <div className="flex items-center justify-between gap-1">
                <span className="text-muted-foreground flex min-w-0 flex-1 items-center gap-1 text-xs">
                  <span className="truncate">{track.creator}</span>
                  {downloaded ? (
                    <span
                      className="inline-flex shrink-0 items-center"
                      title={t({
                        message: "已下载",
                        comment: "歌曲已下载到应用内的状态标识",
                      })}
                    >
                      <Check aria-hidden className="size-3 shrink-0" />
                      <span className="sr-only">
                        {t({
                          message: "已下载",
                          comment: "歌曲已下载到应用内的状态标识",
                        })}
                      </span>
                    </span>
                  ) : null}
                </span>
                <TrackActions track={track} />
              </div>
            </div>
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
