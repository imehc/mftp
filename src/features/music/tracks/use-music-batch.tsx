import { Trans, useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import {
  Download,
  Ellipsis,
  Heart,
  ListPlus,
  type LucideIcon,
  Plus,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import type { MusicTrack } from "~/bindings";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Dialog, DialogTitle, DialogTrigger } from "~/components/ui/dialog";
import { ActionListSheetContent } from "~/components/ui/dialog-layout";
import { musicDownload, musicDownloadDeleteMany } from "~/lib/ipc";
import {
  invalidateData,
  queryClient,
  queryScopeGuard,
} from "~/lib/query-client";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { findDownload } from "../downloads/download-store";
import PlaylistPickerDialog from "../library/PlaylistPickerDialog";
import { downloadsQuery } from "../queries";
import { controlMusic, enqueueMusic, trackKey, uniqueTracks } from "../session";
import MusicConfirm from "./MusicConfirm";
import { useMusicActions } from "./use-music-actions";
import type { TrackSelection } from "./use-track-selection";

export type MusicBatchScope =
  | "discover"
  | "search"
  | "favorites"
  | "recent"
  | "playlist"
  | "downloads"
  | "queue";

interface BatchActionItem {
  key: string;
  label: string;
  icon: LucideIcon;
  destructive?: boolean;
  disabled?: boolean;
  run: () => void;
}

interface ConfirmState {
  title: string;
  description: string;
  run: () => Promise<void>;
}

/** 统一管理 7 个音乐列表的批量操作逻辑、桌面头栏、移动底栏和弹窗。 */
export function useMusicBatch({
  tracks,
  itemIds,
  selection,
  scope,
  playlistId,
}: {
  tracks: MusicTrack[];
  itemIds?: string[];
  selection: TrackSelection;
  scope: MusicBatchScope;
  playlistId?: string;
}) {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const actions = useMusicActions();
  const downloads = useQuery({
    ...downloadsQuery(),
    enabled: selection.selecting && scope !== "downloads",
  });
  const [playlistOpen, setPlaylistOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);

  const ids = itemIds ?? tracks.map(trackKey);
  const selectedPairs = tracks
    .map((track, index) => ({ id: ids[index], track }))
    .filter((item) => selection.selectedIds.has(item.id));
  const selectedTracks = uniqueTracks(selectedPairs.map((item) => item.track));
  const selectedIds = selectedPairs.map((item) => item.id);
  const count = selectedPairs.length;
  const noneSelected = count === 0;

  async function batchEnqueue() {
    if (noneSelected) return;
    const ok = await actions.run(() => enqueueMusic(selectedTracks, "append"));
    if (ok) {
      toast.success(
        t({
          message: `已将 ${count} 首歌曲加入播放队列`,
          comment: "批量加入播放队列成功的短暂提示",
        }),
      );
      selection.exit();
    }
  }

  async function batchFavorite() {
    if (noneSelected) return;
    const ok = await actions.run(() =>
      actions.update({
        type: "favoriteMany",
        tracks: selectedTracks,
        favorite: true,
      }),
    );
    if (ok) {
      toast.success(
        t({
          message: `已收藏 ${count} 首歌曲`,
          comment: "批量收藏歌曲成功的短暂提示",
        }),
      );
      selection.exit();
    }
  }

  async function batchDownload() {
    if (noneSelected) return;
    const pending = selectedTracks.filter(
      (track) => !findDownload(track, downloads.data),
    );
    if (!pending.length) {
      toast.success(
        t({
          message: "所选歌曲均已下载",
          comment: "批量下载时所选曲目都已经在本地下载列表中",
        }),
      );
      selection.exit();
      return;
    }
    const valid = queryScopeGuard(queryClient, "music");
    let savedFromCache = 0;
    let started = 0;
    const ok = await actions.run(async () => {
      for (const track of pending) {
        const result = await musicDownload(track);
        if (result.status === "completed") savedFromCache += 1;
        else started += 1;
      }
      if (savedFromCache > 0 && valid()) {
        void invalidateData(["music"]);
        void invalidateData(["about", "usage"]);
      }
    });
    if (ok) {
      if (started > 0) {
        const total = started + savedFromCache;
        toast.success(
          t({
            message: `已开始下载 ${total} 首歌曲`,
            comment: "批量开始下载歌曲的短暂提示",
          }),
        );
      } else if (savedFromCache > 0) {
        toast.success(
          t({
            message: `已从播放缓存保存 ${savedFromCache} 首歌曲`,
            comment: "批量下载全部命中播放缓存直接保存成功提示",
          }),
        );
      }
      selection.exit();
    }
  }

  function requestBatchRemove() {
    if (noneSelected) return;
    if (scope === "favorites") {
      setConfirm({
        title: t({
          message: "取消收藏",
          comment: "批量取消收藏确认弹窗标题",
        }),
        description: t({
          message: `将取消收藏已选的 ${count} 首歌曲，播放队列和已下载文件不受影响。`,
          comment: "批量取消收藏确认说明",
        }),
        run: async () => {
          await actions.update({
            type: "favoriteMany",
            tracks: selectedTracks,
            favorite: false,
          });
        },
      });
      return;
    }
    if (scope === "recent") {
      const keys = selectedTracks.map(trackKey);
      setConfirm({
        title: t({
          message: "移除播放历史",
          comment: "批量移除最近播放记录的确认标题",
        }),
        description: t({
          message: `将移除已选的 ${count} 条播放历史，收藏、歌单和已下载文件不受影响。`,
          comment: "批量移除播放历史确认说明",
        }),
        run: async () => {
          await actions.update({ type: "removeManyHistory", keys });
        },
      });
      return;
    }
    if (scope === "playlist" && playlistId) {
      const keys = selectedTracks.map(trackKey);
      setConfirm({
        title: t({
          message: "移出歌单",
          comment: "批量从歌单移除歌曲的确认标题",
        }),
        description: t({
          message: `将从当前歌单移除已选的 ${count} 首歌曲，收藏和已下载文件不受影响。`,
          comment: "批量移出歌单确认说明",
        }),
        run: async () => {
          await actions.update({
            type: "removeManyFromPlaylist",
            id: playlistId,
            keys,
          });
        },
      });
      return;
    }
    if (scope === "downloads") {
      const keys = selectedTracks.map(trackKey);
      setConfirm({
        title: t({
          message: "删除已下载歌曲",
          comment: "确认删除已下载音频文件的弹窗标题",
        }),
        description: t({
          message: `将删除已选 ${count} 首歌曲的应用内音频文件，此操作无法撤销。收藏、歌单和播放历史不受影响。`,
          comment: "批量删除已下载音频文件确认说明",
        }),
        run: async () => {
          const valid = queryScopeGuard(queryClient, "music");
          await musicDownloadDeleteMany(keys);
          if (valid()) {
            void invalidateData(["music"]);
            void invalidateData(["about", "usage"]);
          }
        },
      });
      return;
    }
    if (scope === "queue") {
      setConfirm({
        title: t({
          message: "移出队列",
          comment: "批量移出播放队列的确认标题",
        }),
        description: t({
          message: `将移出已选的 ${count} 首歌曲，正在播放的歌曲被移出后会自动切换。`,
          comment: "批量移出队列确认说明",
        }),
        run: async () => {
          await controlMusic({ type: "removeMany", value: selectedIds });
        },
      });
    }
  }

  const removeLabel: Partial<Record<MusicBatchScope, string>> = {
    favorites: t({ message: "取消收藏" }),
    recent: t({ message: "移除" }),
    playlist: t({ message: "移出歌单" }),
    downloads: t({ message: "删除下载" }),
    queue: t({ message: "移出队列" }),
  };

  const batchItems: BatchActionItem[] = [
    ...(scope !== "queue"
      ? [
          {
            key: "enqueue",
            label: t({ message: "加入队列" }),
            icon: ListPlus,
            disabled: noneSelected || actions.busy,
            run: () => void batchEnqueue(),
          },
        ]
      : []),
    {
      key: "playlist",
      label: t({ message: "添加到歌单" }),
      icon: Plus,
      disabled: noneSelected || actions.busy,
      run: () => setPlaylistOpen(true),
    },
    ...(scope !== "favorites"
      ? [
          {
            key: "favorite",
            label: t({ message: "收藏" }),
            icon: Heart,
            disabled: noneSelected || actions.busy,
            run: () => void batchFavorite(),
          },
        ]
      : []),
    ...(scope !== "downloads"
      ? [
          {
            key: "download",
            label: t({ message: "下载" }),
            icon: Download,
            disabled: noneSelected || actions.busy,
            run: () => void batchDownload(),
          },
        ]
      : []),
    ...(removeLabel[scope]
      ? [
          {
            key: "remove",
            label: removeLabel[scope]!,
            icon: Trash2,
            destructive: true,
            disabled: noneSelected || actions.busy,
            run: requestBatchRemove,
          },
        ]
      : []),
  ];

  const destructiveItem = batchItems.find((item) => item.destructive);
  const nonDestructiveItems = batchItems.filter((item) => !item.destructive);
  const primaryMobileItems =
    destructiveItem && batchItems.length > 3
      ? [...nonDestructiveItems.slice(0, 2), destructiveItem]
      : batchItems.slice(0, 3);
  const primaryMobileKeys = new Set(primaryMobileItems.map((item) => item.key));
  const overflowMobileItems = batchItems.filter(
    (item) => !primaryMobileKeys.has(item.key),
  );

  const header = selection.selecting ? (
    <div
      role="region"
      aria-label={t({
        message: "批量操作",
        comment: "歌曲多选模式下的顶部操作栏",
      })}
      className="border-border/80 bg-accent-soft/35 flex min-h-11 shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5 md:px-4"
    >
      <div className="flex items-center gap-3">
        <label
          data-slot="touch-label"
          className="flex cursor-pointer items-center gap-2 text-xs font-medium select-none"
        >
          <Checkbox
            checked={
              selection.allSelected
                ? true
                : selection.indeterminate
                  ? "indeterminate"
                  : false
            }
            onCheckedChange={() => selection.toggleAll()}
            aria-label={t({ message: "全选", comment: "全选当前列表歌曲" })}
          />
          <span>
            <Trans>全选</Trans>
          </span>
        </label>
        <span className="text-muted-foreground font-mono text-xs tabular-nums">
          <Trans comment="多选模式下已勾选的歌曲数">已选 {count} 首</Trans>
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {desktop
          ? batchItems.map(
              ({ key, label, icon: Icon, destructive, disabled, run }) => (
                <Button
                  key={key}
                  variant="ghost"
                  size="sm"
                  disabled={disabled}
                  className={
                    destructive
                      ? "text-destructive hover:bg-destructive/10 hover:text-destructive"
                      : undefined
                  }
                  onClick={run}
                >
                  <Icon data-icon="inline-start" />
                  {label}
                </Button>
              ),
            )
          : null}
        {desktop ? (
          <span aria-hidden className="bg-border/80 mx-1 h-3.5 w-px" />
        ) : null}
        <Button
          variant="soft"
          size="sm"
          disabled={actions.busy}
          onClick={selection.exit}
        >
          <Trans>完成</Trans>
        </Button>
      </div>
    </div>
  ) : null;

  const dock =
    !desktop && selection.selecting ? (
      <div
        role="toolbar"
        aria-label={t({
          message: "批量操作",
          comment: "歌曲多选模式下的移动端底部操作条",
        })}
        className="border-border/80 bg-background/95 flex shrink-0 items-center justify-between gap-1 border-t px-2 py-2 backdrop-blur-xs"
      >
        <div className="flex min-w-0 flex-1 items-center gap-1">
          {primaryMobileItems.map(
            ({ key, label, icon: Icon, destructive, disabled, run }) => (
              <Button
                key={key}
                variant={destructive ? "destructive" : "ghost"}
                size="sm"
                className="min-w-0 flex-1"
                disabled={disabled}
                onClick={run}
              >
                <Icon data-icon="inline-start" />
                <span className="truncate">{label}</span>
              </Button>
            ),
          )}
        </div>
        {overflowMobileItems.length ? (
          <Dialog open={moreOpen} onOpenChange={setMoreOpen}>
            <DialogTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                disabled={noneSelected || actions.busy}
                aria-label={t({
                  message: "更多批量操作",
                  comment: "打开移动端其余批量歌曲操作",
                })}
              >
                <Ellipsis />
              </Button>
            </DialogTrigger>
            <ActionListSheetContent
              aria-describedby={undefined}
              header={
                <DialogTitle>
                  <Trans comment="多选模式下已勾选的歌曲数">
                    已选 {count} 首
                  </Trans>
                </DialogTitle>
              }
            >
              {overflowMobileItems.map(
                ({ key, label, icon: Icon, destructive, disabled, run }) => (
                  <Button
                    key={key}
                    type="button"
                    density="row"
                    variant={destructive ? "destructive" : "ghost"}
                    disabled={disabled}
                    onClick={() => {
                      setMoreOpen(false);
                      run();
                    }}
                  >
                    <Icon />
                    {label}
                  </Button>
                ),
              )}
            </ActionListSheetContent>
          </Dialog>
        ) : null}
      </div>
    ) : null;

  const dialogs = (
    <>
      <PlaylistPickerDialog
        open={playlistOpen}
        onOpenChange={setPlaylistOpen}
        tracks={selectedTracks}
        onDone={selection.exit}
      />
      <MusicConfirm
        open={confirm !== null}
        title={confirm?.title}
        busy={actions.busy}
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          if (!confirm) return;
          void actions.run(confirm.run).then((ok) => {
            if (ok) {
              setConfirm(null);
              selection.exit();
            }
          });
        }}
      >
        {confirm?.description}
      </MusicConfirm>
    </>
  );

  return { header, dock, dialogs };
}
