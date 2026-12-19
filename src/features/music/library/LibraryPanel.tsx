import { Trans, useLingui } from "@lingui/react/macro";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  Clock3,
  Compass,
  Heart,
  ListChecks,
  ListMusic,
  Pencil,
  Play,
  Shuffle,
  Trash2,
  X,
} from "lucide-react";
import { useState } from "react";

import type {
  MusicDownloadsSnapshot,
  MusicLibrary,
  MusicLibraryAction,
  MusicTrack,
} from "~/bindings";
import { Button } from "~/components/ui/button";
import PromptDialog from "~/components/ui/prompt-dialog";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { StateView } from "~/components/workbench";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { resolveTrackMeta } from "../downloads/download-store";
import { downloadsQuery } from "../queries";
import { controlMusic, enqueueMusic, timestamp, trackKey } from "../session";
import MusicArtwork from "../tracks/MusicArtwork";
import MusicConfirm from "../tracks/MusicConfirm";
import { MusicEmpty, MusicError } from "../tracks/MusicNotice";
import TrackList from "../tracks/TrackList";
import { useMusicActions } from "../tracks/use-music-actions";
import { useMusicBatch } from "../tracks/use-music-batch";
import { useTrackSelection } from "../tracks/use-track-selection";
import LocalTrackFilter, { filterLocalTracks } from "./LocalTrackFilter";

function CollectionArtwork({
  tracks,
  downloads,
  history,
  isPlaylist,
}: {
  tracks: MusicTrack[];
  downloads: MusicDownloadsSnapshot | undefined;
  history: boolean;
  isPlaylist: boolean;
}) {
  const seen = new Set<string>();
  const covers = tracks
    .map((track) => ({
      track,
      meta: resolveTrackMeta(track, downloads),
    }))
    .filter(({ track, meta }) => {
      const identity = meta.hasCustomArtwork
        ? `custom:${meta.key}:${meta.artworkRevision}`
        : track.artworkUrl;
      if (!identity || seen.has(identity)) return false;
      seen.add(identity);
      return true;
    })
    .slice(0, 4);

  if (covers.length >= 4 && !history) {
    return (
      <span className="ring-border/60 grid size-11 shrink-0 grid-cols-2 grid-rows-2 gap-px overflow-hidden rounded-lg ring-1 ring-inset">
        {covers.map(({ track, meta }) => (
          <MusicArtwork
            key={meta.key}
            url={track.artworkUrl}
            customKey={meta.key}
            hasCustomArtwork={meta.hasCustomArtwork}
            customRevision={meta.artworkRevision}
            className="rounded-none ring-0"
          />
        ))}
      </span>
    );
  }
  if (covers.length >= 1 && !history) {
    const first = covers[0];
    return (
      <span className="size-11 shrink-0">
        <MusicArtwork
          url={first.track.artworkUrl}
          customKey={first.meta.key}
          hasCustomArtwork={first.meta.hasCustomArtwork}
          customRevision={first.meta.artworkRevision}
        />
      </span>
    );
  }
  const Icon = history ? Clock3 : isPlaylist ? ListMusic : Heart;
  return (
    <span className="bg-muted/70 text-primary ring-border/60 flex size-11 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset">
      <Icon className="size-5" aria-hidden />
    </span>
  );
}

export default function LibraryPanel({
  history,
  read,
  selected,
  onDiscover,
}: {
  selected: string;
  history: boolean;
  read: UseQueryResult<MusicLibrary, Error>;
  onDiscover?: () => void;
}) {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const [renaming, setRenaming] = useState(false);
  const [filter, setFilter] = useState("");
  const [confirm, setConfirm] = useState<{
    action: MusicLibraryAction;
    title: string;
    description: string;
  } | null>(null);
  const actions = useMusicActions();
  const downloads = useQuery(downloadsQuery());
  const playlist = read.data?.playlists.find((item) => item.id === selected);
  const allTracks = history
    ? (read.data?.history.map((entry) => entry.track) ?? [])
    : (playlist?.tracks ?? read.data?.favorites ?? []);
  const filtering = filter.trim().length > 0;
  const tracks = filterLocalTracks(allTracks, filter, downloads.data);

  const count = allTracks.length;
  const totalSeconds = allTracks.reduce(
    (sum, item) => sum + (item.durationSeconds || 0),
    0,
  );
  const scope = history ? "recent" : playlist ? "playlist" : "favorites";
  const selection = useTrackSelection(
    tracks.map(trackKey),
    `${history ? "history" : selected}:${filter}`,
  );
  const batch = useMusicBatch({
    tracks,
    selection,
    scope,
    playlistId: playlist?.id,
  });

  function reorderPlaylist(active: string, over: string) {
    if (!playlist) return;
    const keys = playlist.tracks.map(trackKey);
    const from = keys.indexOf(active);
    const to = keys.indexOf(over);
    if (from < 0 || to < 0) return;
    keys.splice(to, 0, ...keys.splice(from, 1));
    void actions.run(() =>
      actions.update({ type: "reorderPlaylist", id: playlist.id, keys }),
    );
  }

  function remove(track: MusicTrack) {
    setConfirm({
      action: history
        ? { type: "removeHistory", key: trackKey(track) }
        : playlist
          ? {
              type: "removeFromPlaylist",
              id: playlist.id,
              key: trackKey(track),
            }
          : { type: "favorite", track, favorite: false },
      title: t({
        message: "移除歌曲",
        comment: "从收藏、歌单或历史移除音乐的确认标题",
      }),
      description: t({
        message: "将从当前列表移除这条记录，播放队列不受影响。",
        comment: "删除本地音乐资料的确认后果",
      }),
    });
  }

  function move(index: number, direction: number) {
    if (!playlist) return;
    const keys = playlist.tracks.map(trackKey);
    const target = index + direction;
    if (target < 0 || target >= keys.length) return;
    [keys[index], keys[target]] = [keys[target], keys[index]];
    void actions.run(() =>
      actions.update({ type: "reorderPlaylist", id: playlist.id, keys }),
    );
  }

  async function playShuffled() {
    if (!tracks.length) return;
    const copy = [...tracks];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    await actions.run(async () => {
      await enqueueMusic(copy, "replace");
      await controlMusic({ type: "mode", value: "shuffle" });
    });
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      {selection.selecting ? (
        batch.header
      ) : (
        <div className="border-border/80 flex shrink-0 flex-col gap-2.5 border-b px-3.5 py-3 md:px-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <CollectionArtwork
                tracks={allTracks}
                downloads={downloads.data}
                history={history}
                isPlaylist={Boolean(playlist)}
              />
              <div className="flex min-w-0 flex-col gap-0.5">
                <h2 className="truncate text-base font-semibold">
                  {history ? (
                    <Trans>最近播放</Trans>
                  ) : playlist ? (
                    playlist.name
                  ) : (
                    <Trans>我喜欢的</Trans>
                  )}
                </h2>
                <p className="text-muted-foreground font-mono text-xs tabular-nums">
                  <Trans comment="音乐列表中的歌曲数量">{count} 首歌曲</Trans>
                  {totalSeconds > 0 ? ` · ${timestamp(totalSeconds)}` : null}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 max-md:w-full">
              {allTracks.length ? (
                <div className="w-full md:w-auto">
                  <LocalTrackFilter value={filter} onChange={setFilter} />
                </div>
              ) : null}
              {tracks.length ? (
                <>
                  <Button
                    type="button"
                    variant="soft"
                    size={desktop ? "sm" : "icon-sm"}
                    aria-label={desktop ? undefined : t`播放列表`}
                    title={desktop ? undefined : t`播放列表`}
                    disabled={actions.busy}
                    onClick={() =>
                      void actions.run(() => enqueueMusic(tracks, "replace"))
                    }
                  >
                    <Play
                      data-icon={desktop ? "inline-start" : undefined}
                      aria-hidden
                    />
                    {desktop ? <Trans>播放列表</Trans> : null}
                  </Button>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        disabled={actions.busy}
                        aria-label={t({
                          message: "随机播放",
                          comment: "随机选择下一首歌曲",
                        })}
                        onClick={() => void playShuffled()}
                      >
                        <Shuffle aria-hidden />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                      <Trans>随机播放</Trans>
                    </TooltipContent>
                  </Tooltip>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        disabled={actions.busy}
                        aria-label={t({
                          message: "多选",
                          comment: "进入歌曲多选模式进行批量操作",
                        })}
                        onClick={selection.enter}
                      >
                        <ListChecks aria-hidden />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                      <Trans>多选</Trans>
                    </TooltipContent>
                  </Tooltip>
                </>
              ) : null}

              {playlist && !history ? (
                <>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t({
                          message: "重命名歌单",
                          comment: "修改当前歌单名称",
                        })}
                        onClick={() => setRenaming(true)}
                      >
                        <Pencil aria-hidden />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                      <Trans>重命名歌单</Trans>
                    </TooltipContent>
                  </Tooltip>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t({
                          message: "删除歌单",
                          comment: "删除当前本地歌单",
                        })}
                        className="text-muted-foreground hover:text-destructive"
                        onClick={() =>
                          setConfirm({
                            action: { type: "deletePlaylist", id: playlist.id },
                            title: t({ message: "删除歌单" }),
                            description: t({
                              message:
                                "将删除歌单及其中的记录，收藏和播放队列不受影响。",
                            }),
                          })
                        }
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                      <Trans>删除歌单</Trans>
                    </TooltipContent>
                  </Tooltip>
                </>
              ) : null}

              {history && tracks.length ? (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t({
                        message: "清空播放历史",
                        comment: "删除全部本地音乐播放历史",
                      })}
                      className="text-muted-foreground hover:text-destructive"
                      onClick={() =>
                        setConfirm({
                          action: { type: "clearHistory" },
                          title: t({ message: "清空播放历史" }),
                          description: t({
                            message:
                              "将删除本机的全部播放历史，此操作无法撤销。",
                          }),
                        })
                      }
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>
                    <Trans>清空播放历史</Trans>
                  </TooltipContent>
                </Tooltip>
              ) : null}
            </div>
          </div>
        </div>
      )}

      {read.error ? (
        <div className="shrink-0 p-3 md:px-4">
          <MusicError
            error={read.error}
            busy={read.isFetching}
            retry={() => void read.refetch()}
          />
        </div>
      ) : null}

      {read.isLoading ? (
        <StateView
          kind="loading"
          className="flex-1"
          title={<Trans>正在加载</Trans>}
        />
      ) : tracks.length ? (
        <>
          <TrackList
            key={history ? "history" : selected}
            identity={history ? "history" : selected}
            tracks={tracks}
            selecting={selection.selecting}
            selectedIds={selection.selectedIds}
            onToggleSelect={selection.toggle}
            reorder={
              playlist && !history && !filtering ? reorderPlaylist : undefined
            }
            extra={(track, index) => [
              ...(playlist && !history && !filtering
                ? [
                    {
                      label: t({
                        message: "上移",
                        comment: "将歌单歌曲向前移动一位",
                      }),
                      icon: ArrowUp,
                      disabled: actions.busy || index === 0,
                      run: () => move(index, -1),
                    },
                    {
                      label: t({
                        message: "下移",
                        comment: "将歌单歌曲向后移动一位",
                      }),
                      icon: ArrowDown,
                      disabled: actions.busy || index === tracks.length - 1,
                      run: () => move(index, 1),
                    },
                  ]
                : []),
              {
                label: t({ message: "移除歌曲" }),
                icon: X,
                disabled: actions.busy,
                destructive: true,
                run: () => remove(track),
              },
            ]}
          />
          {batch.dock}
        </>
      ) : !read.error ? (
        <div className="flex flex-1 items-center justify-center">
          {filtering ? (
            <MusicEmpty filtered reset={() => setFilter("")} />
          ) : (
            <MusicEmpty
              local
              kind={scope}
              action={
                onDiscover ? (
                  <Button variant="soft" size="sm" onClick={onDiscover}>
                    <Compass data-icon="inline-start" aria-hidden />
                    <Trans>发现音乐</Trans>
                  </Button>
                ) : undefined
              }
            />
          )}
        </div>
      ) : null}

      {batch.dialogs}
      <PromptDialog
        busy={actions.busy}
        open={renaming && Boolean(playlist)}
        title={t({ message: "重命名歌单" })}
        initialValue={playlist?.name ?? ""}
        onOpenChange={(open) => {
          if (!open) setRenaming(false);
        }}
        validate={(value) =>
          value.length > 80 ? t({ message: "歌单名称最多 80 个字符" }) : null
        }
        onConfirm={(value) => {
          if (!playlist) return;
          void actions
            .run(() =>
              actions.update({
                type: "renamePlaylist",
                id: playlist.id,
                name: value,
              }),
            )
            .then((success) => {
              if (success) setRenaming(false);
            });
        }}
      />
      <MusicConfirm
        open={!!confirm}
        title={confirm?.title}
        busy={actions.busy}
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          if (confirm)
            void actions
              .run(() => actions.update(confirm.action))
              .then((success) => {
                if (success) setConfirm(null);
              });
        }}
      >
        {confirm?.description}
      </MusicConfirm>
    </div>
  );
}
