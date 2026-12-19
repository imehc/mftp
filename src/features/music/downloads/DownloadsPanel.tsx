import { Trans, useLingui } from "@lingui/react/macro";
import type { UseQueryResult } from "@tanstack/react-query";
import { cn } from "cn";
import {
  Compass,
  Download,
  ListChecks,
  Pencil,
  Play,
  RotateCcw,
  Shuffle,
  Trash2,
} from "lucide-react";
import { useState } from "react";

import type { MusicDownload, MusicDownloadsSnapshot } from "~/bindings";
import { Button } from "~/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "~/components/ui/tabs";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { StateView } from "~/components/workbench";
import { formatBytes } from "~/lib/format";
import {
  musicDownload,
  musicDownloadCancel,
  musicDownloadDelete,
} from "~/lib/ipc";
import {
  invalidateData,
  queryClient,
  queryScopeGuard,
} from "~/lib/query-client";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import LocalTrackFilter from "../library/LocalTrackFilter";
import { controlMusic, enqueueMusic, trackKey } from "../session";
import MusicConfirm from "../tracks/MusicConfirm";
import { MusicEmpty, MusicError } from "../tracks/MusicNotice";
import TrackList from "../tracks/TrackList";
import { useMusicActions } from "../tracks/use-music-actions";
import { useMusicBatch } from "../tracks/use-music-batch";
import { useTrackSelection } from "../tracks/use-track-selection";
import { invalidateCustomArtwork } from "./custom-artwork";
import {
  clearFailedDownloads,
  dismissFailedDownload,
  useMusicDownloads,
} from "./download-store";
import DownloadTasksStrip from "./DownloadTasksStrip";
import TrackMetadataDialog from "./TrackMetadataDialog";

type DownloadTab = "all" | "active" | "completed" | "failed";

export default function DownloadsPanel({
  read,
  onDiscover,
}: {
  read: UseQueryResult<MusicDownloadsSnapshot, Error>;
  onDiscover?: () => void;
}) {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const actions = useMusicActions();
  const activeMap = useMusicDownloads((state) => state.active);
  const failedMap = useMusicDownloads((state) => state.failed);
  const metricsMap = useMusicDownloads((state) => state.metrics);
  const activeList = Object.values(activeMap);
  const failedList = Object.values(failedMap);
  const [tab, setTab] = useState<DownloadTab>("all");
  const [editing, setEditing] = useState<MusicDownload | null>(null);
  const [deleting, setDeleting] = useState<MusicDownload | null>(null);
  const [filter, setFilter] = useState("");

  const allDownloads = read.data?.downloads ?? [];
  const query = filter.trim().toLowerCase();
  const filtering = query.length > 0;
  const matchesTask = (title: string, creator: string) =>
    !filtering ||
    title.toLowerCase().includes(query) ||
    creator.toLowerCase().includes(query);

  const visibleActive = activeList.filter((task) =>
    matchesTask(task.track.title, task.track.creator),
  );
  const visibleFailed = failedList.filter((task) =>
    matchesTask(task.track.title, task.track.creator),
  );
  const downloads = filtering
    ? allDownloads.filter(
        (item) =>
          item.displayName.toLowerCase().includes(query) ||
          (item.customCreator?.toLowerCase().includes(query) ?? false) ||
          item.track.title.toLowerCase().includes(query) ||
          item.track.creator.toLowerCase().includes(query),
      )
    : allDownloads;
  const tracks = downloads.map((item) => item.track);
  const count = allDownloads.length;
  const totalSize = formatBytes(read.data?.downloadsBytes ?? 0);
  const selection = useTrackSelection(
    tracks.map(trackKey),
    `downloads:${filter}:${tab}`,
  );
  const batch = useMusicBatch({
    tracks,
    selection,
    scope: "downloads",
  });

  async function confirmDelete() {
    if (!deleting) return;
    const deletedKey = trackKey(deleting.track);
    const valid = queryScopeGuard(queryClient, "music");
    const ok = await actions.run(() => musicDownloadDelete(deletedKey));
    if (ok) {
      invalidateCustomArtwork(deletedKey);
      setDeleting(null);
      if (valid()) {
        void invalidateData(["music"]);
        void invalidateData(["about", "usage"]);
      }
    }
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

  const showActive = tab === "all" || tab === "active";
  const showFailed = tab === "all" || tab === "failed";
  const showCompleted = tab === "all" || tab === "completed";
  const displayedActive = showActive ? visibleActive : [];
  const displayedFailed = showFailed ? visibleFailed : [];
  const allCount = activeList.length + failedList.length + allDownloads.length;
  const hasTasks = displayedActive.length > 0 || displayedFailed.length > 0;
  const deletingName = deleting?.displayName ?? deleting?.track.title ?? "";

  const tasksHeader = hasTasks ? (
    <DownloadTasksStrip
      activeTasks={displayedActive}
      failedTasks={displayedFailed}
      metrics={metricsMap}
      busy={actions.busy}
      onCancel={(key) => void actions.run(() => musicDownloadCancel(key))}
      onRetry={(task) => void actions.run(() => musicDownload(task.track))}
      onDismissFailed={dismissFailedDownload}
    />
  ) : null;

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      {selection.selecting ? (
        batch.header
      ) : (
        <>
          <div className="border-border/80 flex shrink-0 flex-wrap items-center justify-between gap-3 border-b px-3.5 py-3 md:px-4">
            <div className="flex min-w-0 items-center gap-3">
              <span className="bg-muted/70 text-primary ring-border/60 flex size-11 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset">
                <Download className="size-5" aria-hidden />
              </span>
              <div className="flex min-w-0 flex-col gap-0.5">
                <h2 className="truncate text-base font-semibold">
                  <Trans>已下载</Trans>
                </h2>
                <p className="text-muted-foreground font-mono text-xs tabular-nums">
                  {count ? (
                    <Trans comment="已下载音乐数量与占用空间">
                      {count} 首歌曲 · {totalSize}
                    </Trans>
                  ) : (
                    <Trans comment="音乐列表中的歌曲数量">{count} 首歌曲</Trans>
                  )}
                </p>
              </div>
            </div>

            {tracks.length ? (
              <div className="flex shrink-0 items-center gap-1.5">
                <Button
                  type="button"
                  variant="soft"
                  size={desktop ? "sm" : "icon-sm"}
                  aria-label={desktop ? undefined : t`播放全部`}
                  title={desktop ? undefined : t`播放全部`}
                  disabled={actions.busy}
                  onClick={() =>
                    void actions.run(() => enqueueMusic(tracks, "replace"))
                  }
                >
                  <Play
                    data-icon={desktop ? "inline-start" : undefined}
                    aria-hidden
                  />
                  {desktop ? <Trans>播放全部</Trans> : null}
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
              </div>
            ) : null}
          </div>

          {allCount > 0 ? (
            <div className="border-border/75 flex shrink-0 flex-col gap-2 border-b px-3 pt-1 pb-2 md:flex-row md:items-center md:justify-between md:px-4 md:py-0">
              <Tabs
                value={tab}
                onValueChange={(value) => setTab(value as DownloadTab)}
                className="gap-0"
              >
                <TabsList
                  variant="line"
                  className="w-full max-w-full [scrollbar-width:none] justify-start overflow-x-auto md:h-10 md:w-auto md:justify-center"
                >
                  <TabsTrigger value="all" className="gap-1.5 px-2.5 text-xs">
                    <Trans>全部</Trans>
                    <span className="text-muted-foreground font-mono text-[11px] tabular-nums">
                      {allCount}
                    </span>
                  </TabsTrigger>
                  <TabsTrigger
                    value="active"
                    className="gap-1.5 px-2.5 text-xs"
                  >
                    <Trans>正在下载</Trans>
                    <span
                      className={cn(
                        "font-mono text-[11px] tabular-nums",
                        activeList.length > 0
                          ? "text-primary font-medium"
                          : "text-muted-foreground",
                      )}
                    >
                      {activeList.length}
                    </span>
                  </TabsTrigger>
                  <TabsTrigger
                    value="completed"
                    className="gap-1.5 px-2.5 text-xs"
                  >
                    <Trans>已完成</Trans>
                    <span className="text-muted-foreground font-mono text-[11px] tabular-nums">
                      {allDownloads.length}
                    </span>
                  </TabsTrigger>
                  {failedList.length > 0 || tab === "failed" ? (
                    <TabsTrigger
                      value="failed"
                      className="gap-1.5 px-2.5 text-xs"
                    >
                      <Trans>失败</Trans>
                      <span
                        className={cn(
                          "font-mono text-[11px] tabular-nums",
                          failedList.length > 0
                            ? "text-destructive font-medium"
                            : "text-muted-foreground",
                        )}
                      >
                        {failedList.length}
                      </span>
                    </TabsTrigger>
                  ) : null}
                </TabsList>
              </Tabs>

              <div className="flex min-w-0 items-center gap-1.5 md:py-1.5">
                {tab === "failed" && failedList.length > 0 ? (
                  <>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      disabled={actions.busy}
                      onClick={() =>
                        void actions.run(async () => {
                          for (const item of failedList) {
                            await musicDownload(item.track);
                          }
                        })
                      }
                    >
                      {desktop ? (
                        <RotateCcw data-icon="inline-start" aria-hidden />
                      ) : null}
                      <Trans>重试</Trans>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={clearFailedDownloads}
                    >
                      <Trans>清空</Trans>
                    </Button>
                  </>
                ) : null}
                <LocalTrackFilter value={filter} onChange={setFilter} />
              </div>
            </div>
          ) : null}
        </>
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
      ) : showCompleted && tracks.length > 0 ? (
        <>
          <TrackList
            key="downloads"
            identity="downloads"
            tracks={tracks}
            header={tasksHeader}
            showSize
            hideDownloadedAction
            selecting={selection.selecting}
            selectedIds={selection.selectedIds}
            onToggleSelect={selection.toggle}
            rowActions={(index) => {
              const item = downloads[index];
              if (!item) return null;
              return (
                <>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={actions.busy}
                    aria-label={t`编辑歌曲信息`}
                    title={t`编辑歌曲信息`}
                    onClick={() => setEditing(item)}
                  >
                    <Pencil aria-hidden />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={actions.busy}
                    aria-label={t({
                      message: "删除下载",
                      comment: "删除已下载到本地的歌曲文件",
                    })}
                    title={t({
                      message: "删除下载",
                      comment: "删除已下载到本地的歌曲文件",
                    })}
                    className="text-muted-foreground hover:text-destructive"
                    onClick={() => setDeleting(item)}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </>
              );
            }}
            extra={(_track, index) => {
              const item = downloads[index];
              if (!item) return [];
              return [
                {
                  label: t`编辑歌曲信息`,
                  icon: Pencil,
                  disabled: actions.busy,
                  run: () => setEditing(item),
                },
                {
                  label: t({
                    message: "删除下载",
                    comment: "删除已下载到本地的歌曲文件",
                  }),
                  icon: Trash2,
                  disabled: actions.busy,
                  destructive: true,
                  run: () => setDeleting(item),
                },
              ];
            }}
          />
          {batch.dock}
        </>
      ) : hasTasks ? (
        <div className="app-scroll-safe-end min-h-0 flex-1 overflow-y-auto">
          {tasksHeader}
        </div>
      ) : !read.error ? (
        <div className="flex flex-1 items-center justify-center">
          {filtering ? (
            <MusicEmpty filtered reset={() => setFilter("")} />
          ) : (
            <MusicEmpty
              local
              kind="downloads"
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
      <TrackMetadataDialog
        download={editing}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      />
      <MusicConfirm
        open={deleting !== null}
        title={t({
          message: "删除已下载歌曲",
          comment: "确认删除已下载音频文件的弹窗标题",
        })}
        busy={actions.busy}
        onClose={() => setDeleting(null)}
        onConfirm={() => void confirmDelete()}
      >
        {deletingName
          ? t`将删除「${deletingName}」的应用内音频文件，此操作无法撤销。收藏、歌单和播放历史不受影响。`
          : t`将删除应用内保存的音频文件，此操作无法撤销。收藏、歌单和播放历史不受影响。`}
      </MusicConfirm>
    </div>
  );
}
