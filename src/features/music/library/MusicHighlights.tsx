import { Trans, useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { Check, Play, RefreshCw } from "lucide-react";

import type { MusicTrack } from "~/bindings";
import { Button } from "~/components/ui/button";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { resolveTrackMeta } from "../downloads/download-store";
import { downloadsQuery } from "../queries";
import { enqueueMusic } from "../session";
import MusicArtwork from "../tracks/MusicArtwork";
import TrackActions from "../tracks/TrackActions";
import { useMusicActions } from "../tracks/use-music-actions";

export default function MusicHighlights({
  tracks,
  related,
  relatedSeedTitle,
  relatedStale = false,
  relatedFetching = false,
  onRefreshRelated,
  onPlayTrack,
  hasMoreTracks = true,
}: {
  tracks: MusicTrack[];
  related?: MusicTrack[];
  relatedSeedTitle?: string | null;
  relatedStale?: boolean;
  relatedFetching?: boolean;
  onRefreshRelated?: () => void;
  onPlayTrack?: (track: MusicTrack, source: "hot" | "related") => void;
  hasMoreTracks?: boolean;
}) {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const actions = useMusicActions();
  const downloads = useQuery(downloadsQuery());

  function covers(items: MusicTrack[], source: "hot" | "related") {
    return (
      <div className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3 xl:grid-cols-6">
        {items.slice(0, 6).map((track) => {
          const meta = resolveTrackMeta(track, downloads.data);
          const { title, creator, download: downloaded } = meta;
          return (
            <div
              key={meta.key}
              className="group/card flex min-w-0 flex-col gap-1.5"
            >
              <button
                type="button"
                disabled={actions.busy}
                onClick={() => {
                  onPlayTrack?.(track, source);
                  void actions.run(() => enqueueMusic([track], "play"));
                }}
                aria-label={t({
                  message: `播放 ${title}`,
                  comment: "播放推荐歌曲",
                })}
                className="group/play focus-visible:ring-ring flex min-w-0 cursor-pointer flex-col gap-2 rounded-lg text-left outline-none focus-visible:ring-2"
              >
                <span className="relative aspect-square w-full overflow-hidden rounded-lg">
                  <MusicArtwork
                    url={track.artworkUrl}
                    customKey={meta.key}
                    hasCustomArtwork={meta.hasCustomArtwork}
                    customRevision={meta.artworkRevision}
                  />
                  <span
                    aria-hidden
                    className="bg-background/85 text-foreground ring-border/70 absolute right-2 bottom-2 flex size-8 items-center justify-center rounded-full opacity-0 shadow-sm ring-1 backdrop-blur-xs transition-opacity group-hover/card:opacity-100 group-focus-visible/play:opacity-100 motion-reduce:transition-none"
                  >
                    <Play className="size-3.5 translate-x-px fill-current" />
                  </span>
                </span>
                <span className="line-clamp-2 text-xs leading-snug font-medium group-hover/card:underline">
                  {title}
                </span>
              </button>
              <div className="flex items-center justify-between gap-1">
                <span className="text-muted-foreground flex min-w-0 flex-1 items-center gap-1 text-[11px]">
                  <span className="truncate">{creator}</span>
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
                <span className="shrink-0 transition-opacity group-has-data-[state=open]/card:opacity-100 motion-reduce:transition-none md:opacity-0 md:group-focus-within/card:opacity-100 md:group-hover/card:opacity-100 pointer-coarse:opacity-100">
                  <TrackActions track={track} triggerSize="icon-xs" />
                </span>
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="flex flex-col">
      {tracks.length ? (
        <section className="border-border/60 flex flex-col gap-3 border-b px-3.5 py-4 md:px-4">
          <h3 className="text-muted-foreground text-xs font-medium">
            <Trans>热门推荐</Trans>
          </h3>
          {covers(tracks, "hot")}
        </section>
      ) : null}
      {related?.length ? (
        <section className="border-border/60 flex flex-col gap-3 border-b px-3.5 py-4 md:px-4">
          <div className="flex min-w-0 items-center justify-between gap-2">
            <div className="flex min-w-0 items-baseline gap-2">
              <h3 className="text-muted-foreground shrink-0 text-xs font-medium">
                <Trans>相似推荐</Trans>
              </h3>
              {relatedSeedTitle ? (
                <span
                  title={relatedSeedTitle}
                  className="text-muted-foreground/75 truncate text-[11px]"
                >
                  · {relatedSeedTitle}
                </span>
              ) : null}
            </div>
            {onRefreshRelated && (relatedStale || relatedFetching) ? (
              <Button
                type="button"
                variant="ghost"
                size={desktop ? "xs" : "icon-xs"}
                aria-label={
                  desktop
                    ? undefined
                    : t({
                        message: "按当前播放更新",
                        comment: "按当前正在播放的歌曲手动更新相似推荐列表",
                      })
                }
                title={
                  desktop
                    ? undefined
                    : t({
                        message: "按当前播放更新",
                        comment: "按当前正在播放的歌曲手动更新相似推荐列表",
                      })
                }
                disabled={relatedFetching}
                onClick={onRefreshRelated}
                className="text-muted-foreground hover:text-foreground shrink-0"
              >
                <RefreshCw
                  data-icon={desktop ? "inline-start" : undefined}
                  aria-hidden
                  className={cn(
                    desktop && "size-3",
                    relatedFetching && "motion-safe:animate-spin",
                  )}
                />
                {desktop ? (
                  <Trans comment="按当前正在播放的歌曲手动更新相似推荐列表">
                    按当前播放更新
                  </Trans>
                ) : null}
              </Button>
            ) : null}
          </div>
          <div
            className={cn(
              "transition-opacity duration-200 motion-reduce:transition-none",
              relatedFetching && "opacity-65",
            )}
          >
            {covers(related, "related")}
          </div>
        </section>
      ) : null}
      {hasMoreTracks ? (
        <div className="border-border/60 bg-canvas/45 flex h-8 items-center border-b px-3.5 md:px-4">
          <h3 className="text-muted-foreground text-xs font-medium">
            <Trans>热门歌曲</Trans>
          </h3>
        </div>
      ) : null}
    </div>
  );
}
