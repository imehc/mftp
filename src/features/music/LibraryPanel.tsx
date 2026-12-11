import { Trans, useLingui } from "@lingui/react/macro";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  ListChecks,
  Pencil,
  Play,
  Trash2,
  X,
} from "lucide-react";
import { useState } from "react";

import type { MusicLibrary, MusicLibraryAction, MusicTrack } from "~/bindings";
import { Button } from "~/components/ui/button";
import PromptDialog from "~/components/ui/prompt-dialog";
import { Spinner } from "~/components/ui/spinner";

import LocalTrackFilter, { filterLocalTracks } from "./LocalTrackFilter";
import MusicConfirm from "./MusicConfirm";
import { MusicEmpty, MusicError } from "./MusicNotice";
import { downloadsQuery } from "./queries";
import { enqueueMusic, trackKey } from "./session";
import TrackList from "./TrackList";
import { useMusicActions } from "./use-music-actions";
import { useMusicBatch } from "./use-music-batch";
import { useTrackSelection } from "./use-track-selection";

export default function LibraryPanel({
  history,
  read,
  selected,
}: {
  selected: string;
  history: boolean;
  read: UseQueryResult<MusicLibrary, Error>;
}) {
  const { t } = useLingui();
  const [name, setName] = useState<"create" | "rename" | null>(null);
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

  return (
    <>
      {selection.selecting ? (
        batch.header
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 className="truncate text-sm font-semibold">
              {history ? (
                <Trans>最近播放</Trans>
              ) : playlist ? (
                playlist.name
              ) : (
                <Trans>我喜欢的</Trans>
              )}
            </h2>
            <p className="app-description">
              <Trans comment="音乐列表中的歌曲数量">{count} 首歌曲</Trans>
            </p>
          </div>
          <div className="flex items-center gap-1">
            {tracks.length ? (
              <>
                <Button
                  variant="outline"
                  disabled={actions.busy}
                  onClick={selection.enter}
                >
                  <ListChecks data-icon="inline-start" />
                  <Trans comment="进入歌曲多选模式进行批量操作">多选</Trans>
                </Button>
                <Button
                  variant="outline"
                  disabled={actions.busy}
                  onClick={() =>
                    void actions.run(() => enqueueMusic(tracks, "replace"))
                  }
                >
                  <Play data-icon="inline-start" />
                  <Trans>播放列表</Trans>
                </Button>
              </>
            ) : null}
            {playlist && !history ? (
              <>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t({
                    message: "重命名歌单",
                    comment: "修改当前歌单名称",
                  })}
                  onClick={() => setName("rename")}
                >
                  <Pencil />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t({
                    message: "删除歌单",
                    comment: "删除当前本地歌单",
                  })}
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
                  <Trash2 />
                </Button>
              </>
            ) : null}
            {history && tracks.length ? (
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t({
                  message: "清空播放历史",
                  comment: "删除全部本地音乐播放历史",
                })}
                onClick={() =>
                  setConfirm({
                    action: { type: "clearHistory" },
                    title: t({ message: "清空播放历史" }),
                    description: t({
                      message: "将删除本机的全部播放历史，此操作无法撤销。",
                    }),
                  })
                }
              >
                <Trash2 />
              </Button>
            ) : null}
          </div>
        </div>
      )}
      {read.error ? (
        <MusicError
          error={read.error}
          busy={read.isFetching}
          retry={() => void read.refetch()}
        />
      ) : null}
      {allTracks.length && !selection.selecting ? (
        <LocalTrackFilter value={filter} onChange={setFilter} />
      ) : null}
      {read.isLoading ? (
        <div className="flex flex-1 items-center justify-center">
          <Spinner />
        </div>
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
        filtering ? (
          <MusicEmpty filtered reset={() => setFilter("")} />
        ) : (
          <MusicEmpty local />
        )
      ) : null}
      {batch.dialogs}
      <PromptDialog
        busy={actions.busy}
        open={name !== null}
        title={
          name === "rename"
            ? t({ message: "重命名歌单" })
            : t({ message: "新建歌单" })
        }
        initialValue={name === "rename" ? playlist?.name : ""}
        onOpenChange={(open) => {
          if (!open) setName(null);
        }}
        validate={(value) =>
          value.length > 80 ? t({ message: "歌单名称最多 80 个字符" }) : null
        }
        onConfirm={(value) => {
          void actions
            .run(() =>
              actions.update(
                name === "rename" && playlist
                  ? { type: "renamePlaylist", id: playlist.id, name: value }
                  : { type: "createPlaylist", name: value },
              ),
            )
            .then((success) => {
              if (success) setName(null);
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
    </>
  );
}
