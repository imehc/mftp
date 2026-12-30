import { msg } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CircleCheck,
  XCircle,
} from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Progress } from "~/components/ui/progress";
import {
  HairlineList,
  InlineErrorBanner,
  StateView,
  SurfacePanel,
} from "~/components/workbench";
import { translate } from "~/i18n/translate";
import { describeError } from "~/lib/errors";
import { formatBytes, formatDuration } from "~/lib/format";
import { TOUCH_TARGET_CLASS } from "~/lib/touch";
import { useSettingsStore } from "~/store/settings";
import type { LanTransferTask } from "~/types";

import LanConfirmDialog from "./LanConfirmDialog";
import { useLanDialogFocus } from "./use-lan-dialog-focus";

function taskStatusLabel(value: string) {
  if (value === "running") return translate(msg`进行中`);
  if (value === "success") return translate(msg`完成`);
  if (value === "failed") return translate(msg`失败`);
  if (value === "canceled") return translate(msg`已取消`);
  return value;
}

function taskSpeed(task: LanTransferTask) {
  const elapsedMs = Math.max(0, task.updatedAt - task.startedAt);
  if (elapsedMs <= 0 || task.transferred <= 0) return 0;
  return task.transferred / (elapsedMs / 1000);
}

function taskEta(task: LanTransferTask) {
  if (task.status !== "running") {
    return formatDuration((task.updatedAt - task.startedAt) / 1000);
  }
  const speed = taskSpeed(task);
  if (speed <= 0 || task.total <= task.transferred) return "--";
  return formatDuration((task.total - task.transferred) / speed);
}

export default function LanTransferActivity({
  tasks,
  cancelTask,
}: {
  tasks: LanTransferTask[];
  cancelTask: (id: string) => void;
}) {
  const { t } = useLingui();
  const liquid = useSettingsStore((state) => state.material === "liquid");
  const [pending, setPending] = useState<LanTransferTask | null>(null);
  const pendingName = pending?.fileName ?? "";
  const dialogFocus = useLanDialogFocus();

  return (
    <>
      {tasks.length === 0 ? (
        <StateView
          kind="empty"
          className="py-14"
          icon={<ArrowUpDown className="size-4" />}
          title={<Trans>暂无任务</Trans>}
          description={
            <Trans>局域网设备的上传与下载进度会实时显示在这里</Trans>
          }
        />
      ) : (
        <SurfacePanel variant="inset">
          <HairlineList>
            {tasks.map((task) => {
              const percent =
                task.status === "success"
                  ? 100
                  : task.total > 0
                    ? Math.min(
                        100,
                        Math.round((task.transferred / task.total) * 100),
                      )
                    : null;
              const speed = taskSpeed(task);
              const taskEtaValue = taskEta(task);
              const isSuccess = task.status === "success";
              const isFailed = task.status === "failed";
              const isRunning = task.status === "running";
              const indicatorTone = isSuccess
                ? "**:data-[slot=progress-indicator]:bg-success"
                : isFailed
                  ? "**:data-[slot=progress-indicator]:bg-destructive/80"
                  : undefined;

              return (
                <div
                  key={task.id}
                  data-lan-record=""
                  className="flex flex-col gap-1.5 py-2.5 first:pt-0.5 last:pb-0.5"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        "flex size-6 shrink-0 items-center justify-center rounded-md",
                        isSuccess
                          ? "bg-success/12 text-success"
                          : isFailed
                            ? "bg-destructive/10 text-destructive"
                            : "bg-primary/10 text-primary",
                      )}
                    >
                      {isSuccess ? (
                        <CircleCheck aria-hidden className="size-3.5" />
                      ) : task.direction === "upload" ? (
                        <ArrowUp aria-hidden className="size-3.5" />
                      ) : (
                        <ArrowDown aria-hidden className="size-3.5" />
                      )}
                    </span>
                    <span
                      data-lan-record-title=""
                      className="min-w-0 flex-1 truncate text-[13px] font-medium"
                    >
                      {task.fileName}
                    </span>
                    <span
                      className={cn(
                        "shrink-0 text-xs font-medium",
                        isSuccess
                          ? "text-success"
                          : isFailed
                            ? "text-destructive"
                            : "text-muted-foreground",
                      )}
                    >
                      {taskStatusLabel(task.status)}
                    </span>
                    {isRunning ? (
                      <Button
                        variant={liquid ? "outline" : "ghost"}
                        size={liquid ? "icon" : "icon-xs"}
                        title={t`取消传输`}
                        aria-label={t`取消传输`}
                        className={`${TOUCH_TARGET_CLASS} text-muted-foreground hover:text-destructive shrink-0`}
                        onClick={(event) => {
                          dialogFocus.remember(event.currentTarget);
                          setPending(task);
                        }}
                      >
                        <XCircle />
                      </Button>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-2">
                    <Progress
                      className={cn(
                        "h-1.5 flex-1",
                        percent === null && "motion-safe:animate-pulse",
                        indicatorTone,
                      )}
                      value={percent ?? undefined}
                      aria-label={t`传输进度`}
                    />
                    <span className="text-muted-foreground min-w-9 text-right font-mono text-[11px] tabular-nums">
                      {percent !== null ? `${percent}%` : "—"}
                    </span>
                  </div>

                  <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11px] tabular-nums">
                    <span className="font-mono">{task.ip}</span>
                    <div className="flex items-center gap-2.5">
                      <span>
                        {formatBytes(task.transferred)} /{" "}
                        {formatBytes(task.total)}
                      </span>
                      {speed > 0 && isRunning ? (
                        <span className="font-mono">
                          {formatBytes(speed)}/s
                        </span>
                      ) : null}
                      <span>
                        {isRunning
                          ? t`剩余 ${taskEtaValue}`
                          : t`耗时 ${taskEtaValue}`}
                      </span>
                    </div>
                  </div>

                  {task.error ? (
                    <InlineErrorBanner className="mt-0.5">
                      {describeError(task.error, t)}
                    </InlineErrorBanner>
                  ) : null}
                </div>
              );
            })}
          </HairlineList>
        </SurfacePanel>
      )}

      <LanConfirmDialog
        open={pending !== null}
        onCloseAutoFocus={dialogFocus.restore}
        onOpenChange={(open) => !open && setPending(null)}
        title={t`取消传输`}
        description={
          <>
            {t`取消“${pendingName}”的传输？`}
            <span className="mt-2 block">
              <Trans>任务会立即停止，之后需要重新发起。</Trans>
            </span>
          </>
        }
        confirmLabel={t`取消传输`}
        onConfirm={() => {
          if (pending) void cancelTask(pending.id);
        }}
      />
    </>
  );
}
