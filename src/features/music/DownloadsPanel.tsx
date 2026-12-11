import { Trans, useLingui } from "@lingui/react/macro";
import type { UseQueryResult } from "@tanstack/react-query";
import { ListChecks, Pencil, Play, Trash2, X } from "lucide-react";
import { useState } from "react";

import type { MusicDownload, MusicDownloadsSnapshot } from "~/bindings";
import { Button } from "~/components/ui/button";
import { Progress } from "~/components/ui/progress";
import PromptDialog from "~/components/ui/prompt-dialog";
import { Spinner } from "~/components/ui/spinner";
import { formatBytes } from "~/lib/format";
import {
  musicDownloadCancel,
  musicDownloadDelete,
  musicDownloadRename,
} from "~/lib/ipc";
import {
  invalidateData,
  queryClient,
  queryScopeGuard,
} from "~/lib/query-client";

import {
  downloadProgressPercent,
  useMusicDownloads,
  validateDownloadName,
} from "./download-store";
import LocalTrackFilter from "./LocalTrackFilter";
import MusicConfirm from "./MusicConfirm";
import { MusicEmpty, MusicError } from "./MusicNotice";
import { enqueueMusic, trackKey } from "./session";
import TrackList from "./TrackList";
import { useMusicActions } from "./use-music-actions";
import { useMusicBatch } from "./use-music-batch";
import { useTrackSelection } from "./use-track-selection";

export default function DownloadsPanel({
  read,
}: {
  read: UseQueryResult<MusicDownloadsSnapshot, Error>;
}) {
  const { t } = useLingui();
  const actions = useMusicActions();
  const activeMap = useMusicDownloads((state) => state.active);
  const activeList = Object.values(activeMap);
  const [renaming, setRenaming] = useState<MusicDownload | null>(null);
  const [deleting, setDeleting] = useState<MusicDownload | null>(null);
  const [filter, setFilter] = useState("");

  const allDownloads = read.data?.downloads ?? [];
  const query = filter.trim().toLowerCase();
  const filtering = query.length > 0;
  const downloads = filtering
    ? allDownloads.filter(
        (item) =>
          item.displayName.toLowerCase().includes(query) ||
          item.track.title.toLowerCase().includes(query) ||
          item.track.creator.toLowerCase().includes(query),
      )
    : allDownloads;
  const tracks = downloads.map((item) => item.track);
  const count = allDownloads.length;
  const totalSize = formatBytes(read.data?.downloadsBytes ?? 0);
  const selection = useTrackSelection(
    tracks.map(trackKey),
    `downloads:${filter}`,
  );
  const batch = useMusicBatch({
    tracks,
    selection,
    scope: "downloads",
  });

  function validateName(value: string) {
    const issue = validateDownloadName(value);
    if (issue === "tooLong") {
      return t({
        message: "歌曲名称最多 120 个字符",
        comment: "重命名已下载歌曲时的长度上限校验提示",
      });
    }
    if (issue === "invalidChars") {
      return t({
        message: "歌曲名称不能包含 / 或 \\",
        comment: "重命名已下载歌曲时的非法字符校验提示",
      });
    }
    return null;
  }

  async function confirmRename(value: string) {
    if (!renaming) return;
    const valid = queryScopeGuard(queryClient, "music");
    const ok = await actions.run(() =>
      musicDownloadRename(trackKey(renaming.track), value),
    );
    if (ok) {
      setRenaming(null);
      if (valid()) {
        void invalidateData(["music"]);
        void invalidateData(["about", "usage"]);
      }
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    const valid = queryScopeGuard(queryClient, "music");
    const ok = await actions.run(() =>
      musicDownloadDelete(trackKey(deleting.track)),
    );
    if (ok) {
      setDeleting(null);
      if (valid()) {
        void invalidateData(["music"]);
        void invalidateData(["about", "usage"]);
      }
    }
  }

  return (
    <>
      {selection.selecting ? (
        batch.header
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 className="truncate text-sm font-semibold">
              <Trans>已下载</Trans>
            </h2>
            <p className="app-description tabular-nums">
              {count ? (
                <Trans comment="已下载音乐数量与占用空间">
                  {count} 首歌曲 · {totalSize}
                </Trans>
              ) : (
                <Trans comment="音乐列表中的歌曲数量">{count} 首歌曲</Trans>
              )}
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
                  <Trans>播放全部</Trans>
                </Button>
              </>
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
      {activeList.length ? (
        <section
          aria-label={t({
            message: "正在下载",
            comment: "正在下载中的音乐任务列表",
          })}
          className="flex shrink-0 flex-col gap-2 rounded-xl border p-3"
        >
          {activeList.map((task) => {
            const percent = downloadProgressPercent(task);
            const title = task.track.title;
            return (
              <div
                key={task.key}
                role="status"
                className="flex flex-col gap-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{title}</p>
                    <p className="app-description tabular-nums">
                      {percent !== null
                        ? `${percent}% · ${formatBytes(task.downloadedBytes)} / ${formatBytes(task.totalBytes ?? 0)}`
                        : task.downloadedBytes > 0
                          ? formatBytes(task.downloadedBytes)
                          : t({
                              message: "正在准备下载…",
                              comment: "音乐下载任务排队或解析中",
                            })}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    disabled={actions.busy}
                    aria-label={t({
                      message: `取消下载：${title}`,
                      comment: "取消当前歌曲的下载任务，title 是歌名",
                    })}
                    onClick={() =>
                      void actions.run(() => musicDownloadCancel(task.key))
                    }
                  >
                    <X />
                  </Button>
                </div>
                <Progress
                  value={percent ?? 0}
                  aria-label={t({
                    message: `${title}下载进度`,
                    comment: "歌曲下载进度条读屏名称",
                  })}
                />
              </div>
            );
          })}
        </section>
      ) : null}
      {allDownloads.length && !selection.selecting ? (
        <LocalTrackFilter value={filter} onChange={setFilter} />
      ) : null}
      {read.isLoading ? (
        <div role="status" className="flex flex-1 items-center justify-center">
          <Spinner />
          <span className="sr-only">
            <Trans>正在加载</Trans>
          </span>
        </div>
      ) : tracks.length ? (
        <>
          <TrackList
            key="downloads"
            identity="downloads"
            tracks={tracks}
            showSize
            hideDownloadedAction
            selecting={selection.selecting}
            selectedIds={selection.selectedIds}
            onToggleSelect={selection.toggle}
            extra={(_track, index) => {
              const item = downloads[index];
              if (!item) return [];
              return [
                {
                  label: t({
                    message: "重命名",
                    comment: "重命名已下载歌曲的展示名称",
                  }),
                  icon: Pencil,
                  disabled: actions.busy,
                  run: () => setRenaming(item),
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
      ) : !read.error && !activeList.length ? (
        filtering ? (
          <MusicEmpty filtered reset={() => setFilter("")} />
        ) : (
          <MusicEmpty local />
        )
      ) : null}
      {batch.dialogs}
      <PromptDialog
        busy={actions.busy}
        open={renaming !== null}
        title={t({
          message: "重命名歌曲",
          comment: "修改已下载歌曲名称的弹窗标题",
        })}
        initialValue={renaming?.displayName ?? ""}
        onOpenChange={(open) => {
          if (!open) setRenaming(null);
        }}
        validate={validateName}
        onConfirm={(value) => void confirmRename(value)}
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
        <Trans>
          将删除应用内保存的音频文件，此操作无法撤销。收藏、歌单和播放历史不受影响。
        </Trans>
      </MusicConfirm>
    </>
  );
}
