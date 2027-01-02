import { Trans, useLingui } from "@lingui/react/macro";
import { ArrowUp, Ellipsis, FolderOpen, RefreshCw, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import type { AppError } from "~/bindings";
import { ActionGroup, ActionGroupItem } from "~/components/ui/action-group";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { InlineErrorBanner } from "~/components/workbench";
import { describeError, toIpcError } from "~/lib/errors";
import { logsOpenDirectory } from "~/lib/ipc";
import { isIosPlatform } from "~/lib/platform";

import { useActivityViewStore } from "../activity-view-store";
import type { ExecutionLogs } from "./use-execution-logs";

export default function ExecutionLogToolbar({ logs }: { logs: ExecutionLogs }) {
  const { t } = useLingui();
  const { following, saveScroll } = useActivityViewStore();
  const [confirming, setConfirming] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const processedFiles = logs.readProgress?.processedFiles;
  const totalFiles = logs.readProgress?.totalFiles;
  const onLatest = () =>
    saveScroll(useActivityViewStore.getState().scrollTop, true);

  async function openDirectory() {
    try {
      await logsOpenDirectory();
    } catch (cause) {
      toast.error(describeError(cause, t));
    }
  }

  async function clear() {
    if (clearing) return;
    setClearing(true);
    setError(null);
    try {
      await logs.clear();
      saveScroll(0, true);
      setConfirming(false);
    } catch (cause) {
      setError(toIpcError(cause).payload);
    } finally {
      setClearing(false);
    }
  }

  return (
    <>
      <div
        data-activity-log-actions=""
        className="flex min-w-0 flex-1 items-center gap-2 py-1"
      >
        {logs.readProgress ? (
          <span role="status" className="app-description truncate tabular-nums">
            <Trans comment="读取日志文件耗时超过阈值时的进度计数">
              已读取 {processedFiles} / {totalFiles} 个文件
            </Trans>
          </span>
        ) : null}
        <ActionGroup
          className="ml-auto"
          aria-label={t({
            comment: "统一日志工具栏的刷新、跟随和清理菜单",
            message: "日志操作",
          })}
        >
          {!following ? (
            <ActionGroupItem
              variant="ghost"
              size="icon-sm"
              onClick={onLatest}
              aria-label={t({
                comment: "跳到运行期日志列表顶部并恢复跟随",
                message: "最新",
              })}
              title={t({
                comment: "跳到运行期日志列表顶部并恢复跟随",
                message: "最新",
              })}
            >
              <ArrowUp />
            </ActionGroupItem>
          ) : null}
          <ActionGroupItem
            variant="ghost"
            size="icon-sm"
            disabled={logs.loading}
            aria-label={t`刷新`}
            title={t`刷新`}
            onClick={() => {
              logs.refresh();
            }}
          >
            <RefreshCw
              className={logs.loading ? "motion-safe:animate-spin" : undefined}
            />
          </ActionGroupItem>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <ActionGroupItem
                variant="ghost"
                size="icon-sm"
                aria-label={t({
                  comment: "统一日志工具栏的刷新、跟随和清理菜单",
                  message: "日志操作",
                })}
              >
                <Ellipsis />
              </ActionGroupItem>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuGroup>
                <DropdownMenuCheckboxItem
                  checked={following}
                  onCheckedChange={(checked) => {
                    if (checked) onLatest();
                    else
                      saveScroll(
                        useActivityViewStore.getState().scrollTop,
                        false,
                      );
                  }}
                >
                  <Trans comment="日志菜单选项，持续滚动到新记录">
                    跟随最新
                  </Trans>
                </DropdownMenuCheckboxItem>
                {!isIosPlatform() ? (
                  <DropdownMenuItem
                    disabled={logs.loading}
                    onSelect={() => void openDirectory()}
                  >
                    <FolderOpen />
                    <Trans comment="打开应用专属日志文件夹">
                      打开日志文件夹
                    </Trans>
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  disabled={logs.loading}
                  variant="destructive"
                  onSelect={() => {
                    setError(null);
                    setConfirming(true);
                  }}
                >
                  <Trash2 />
                  <Trans comment="清理统一日志文件和当前活动日志">
                    清空日志
                  </Trans>
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </ActionGroup>
      </div>
      <AlertDialog
        open={confirming}
        onOpenChange={(open) => {
          if (!clearing) setConfirming(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <Trans comment="手动清理统一日志文件的确认标题">清空日志？</Trans>
            </AlertDialogTitle>
            <AlertDialogDescription>
              <Trans>
                当前日志文件和活动日志会被移除，正在运行的任务不受影响。
              </Trans>
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error ? (
            <InlineErrorBanner>{describeError(error, t)}</InlineErrorBanner>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={clearing}>
              <Trans>取消</Trans>
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={clearing}
              onClick={(event) => {
                event.preventDefault();
                void clear();
              }}
            >
              <Trans comment="确认清空当前运行期日志的按钮">清空</Trans>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
