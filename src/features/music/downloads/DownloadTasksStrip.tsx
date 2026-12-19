import { Trans, useLingui } from "@lingui/react/macro";
import { RotateCcw, X } from "lucide-react";

import type { MusicDownloadEvent } from "~/bindings";
import { Button } from "~/components/ui/button";
import { Progress } from "~/components/ui/progress";
import { describeError } from "~/lib/errors";
import { formatBytes } from "~/lib/format";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import MusicArtwork from "../tracks/MusicArtwork";
import {
  type DownloadMetric,
  downloadProgressPercent,
  formatDownloadSpeed,
} from "./download-store";

/** 下载页顶部进行中与失败任务条：统一 Hairline 分割线呈现，无外浮卡片。 */
export default function DownloadTasksStrip({
  activeTasks,
  failedTasks,
  metrics,
  busy,
  onCancel,
  onRetry,
  onDismissFailed,
}: {
  activeTasks: MusicDownloadEvent[];
  failedTasks: MusicDownloadEvent[];
  metrics: Record<string, DownloadMetric>;
  busy: boolean;
  onCancel: (key: string) => void;
  onRetry: (task: MusicDownloadEvent) => void;
  onDismissFailed: (key: string) => void;
}) {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  if (!activeTasks.length && !failedTasks.length) return null;

  return (
    <div className="border-border/75 bg-canvas/35 divide-border/60 divide-y border-b">
      {activeTasks.map((task) => {
        const percent = downloadProgressPercent(task);
        const title = task.track.title;
        const speed = formatDownloadSpeed(
          metrics[task.key]?.bytesPerSec ?? null,
        );
        const detailParts = [
          speed,
          percent !== null
            ? `${formatBytes(task.downloadedBytes)} / ${formatBytes(task.totalBytes ?? 0)}`
            : task.downloadedBytes > 0
              ? formatBytes(task.downloadedBytes)
              : t({
                  message: "正在准备下载…",
                  comment: "音乐下载任务排队或解析中",
                }),
          percent !== null ? `${percent}%` : null,
        ].filter(Boolean);

        return (
          <div
            key={task.key}
            role="status"
            className="flex flex-col gap-1.5 px-3.5 py-2.5 md:px-4"
          >
            <div className="flex items-center gap-2.5">
              <span className="size-9 shrink-0">
                <MusicArtwork
                  url={task.track.artworkUrl}
                  className="rounded-md"
                />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{title}</p>
                <p className="text-muted-foreground truncate font-mono text-xs tabular-nums">
                  {detailParts.join(" · ")}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={busy}
                aria-label={t({
                  message: `取消下载：${title}`,
                  comment: "取消当前歌曲的下载任务，title 是歌名",
                })}
                title={t`取消下载`}
                className="text-muted-foreground hover:text-destructive shrink-0"
                onClick={() => onCancel(task.key)}
              >
                <X aria-hidden />
              </Button>
            </div>
            <Progress
              value={percent ?? 0}
              className={
                percent === null ? "motion-safe:animate-pulse" : undefined
              }
              aria-label={t({
                message: `${title}下载进度`,
                comment: "歌曲下载进度条读屏名称",
              })}
            />
          </div>
        );
      })}

      {failedTasks.map((task) => {
        const title = task.track.title;
        return (
          <div
            key={`failed-${task.key}`}
            role="alert"
            className="bg-destructive/5 flex items-center gap-2.5 px-3.5 py-2.5 md:px-4"
          >
            <span className="size-9 shrink-0">
              <MusicArtwork
                url={task.track.artworkUrl}
                className="rounded-md"
              />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{title}</p>
              <p className="text-destructive truncate text-xs">
                {task.error ? describeError(task.error, t) : t`下载失败`}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <Button
                type="button"
                variant="outline"
                size={desktop ? "sm" : "icon-sm"}
                aria-label={desktop ? undefined : t`重试`}
                title={desktop ? undefined : t`重试`}
                disabled={busy}
                onClick={() => onRetry(task)}
              >
                <RotateCcw
                  data-icon={desktop ? "inline-start" : undefined}
                  aria-hidden
                />
                {desktop ? <Trans>重试</Trans> : null}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t`移除`}
                title={t`移除`}
                onClick={() => onDismissFailed(task.key)}
              >
                <X aria-hidden />
              </Button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
