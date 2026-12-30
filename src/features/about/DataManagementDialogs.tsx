import { Trans, useLingui } from "@lingui/react/macro";
import type { ReactNode, RefObject } from "react";

import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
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
import { InlineErrorBanner } from "~/components/workbench";
import { describeError } from "~/lib/errors";
import { formatBytes } from "~/lib/format";
import { isDesktopPlatform } from "~/lib/platform";
import type { AppDataModule } from "~/types";

import type { AboutController } from "./use-about";

/** 文件类模块没有记录数，确认文案要说清代价与保留范围。 */
function targetDescription(
  target: AppDataModule | "all",
  fileDescriptions: Partial<Record<AppDataModule, string>>,
) {
  const desktop = isDesktopPlatform();
  if (target === "all")
    return desktop ? (
      <Trans>
        将删除所有应用内数据、缓存、日志和设置，并恢复首次打开状态。下载目录和共享目录中的文件会保留。
      </Trans>
    ) : (
      <Trans>
        将删除所有应用内数据、缓存、日志和设置，并恢复首次打开状态。下载目录中的文件会保留。
      </Trans>
    );
  const file = fileDescriptions[target];
  if (file) return file;
  return desktop ? (
    <Trans>
      将删除此设备上该模块的全部记录，此操作无法撤销。其他模块数据、下载文件和共享目录中的文件会保留。
    </Trans>
  ) : (
    <Trans>
      将删除此设备上该模块的全部记录，此操作无法撤销。其他模块数据和下载文件会保留。
    </Trans>
  );
}

/** 清理单模块存储或清空全部数据的二次确认弹窗。 */
export default function DataManagementDialogs({
  controller: c,
  returnFocusRef,
}: {
  controller: AboutController;
  returnFocusRef: RefObject<HTMLButtonElement | null>;
}) {
  const { t } = useLingui();
  const liquid = useLiquidMaterialEffects();
  const title = c.target && c.target !== "all" ? c.moduleTitles[c.target] : "";
  const fileDescriptions: Partial<Record<AppDataModule, string>> = {
    translationModels: t`将删除已下载的翻译模型，之后需要重新下载。`,
    musicCache: t`将删除最近播放缓存（最多 50 首），不影响已下载歌曲、收藏、歌单和播放历史。`,
    cache: t`将删除诗词同步产生的临时文件，不影响已导入的诗词数据。`,
  };
  const description: ReactNode = c.target
    ? targetDescription(c.target, fileDescriptions)
    : null;
  return (
    <AlertDialog
      open={!!c.target}
      onOpenChange={(open) => {
        if (!open) c.selectTarget(null);
      }}
    >
      <AlertDialogContent
        data-about-cleanup-dialog=""
        className="md:max-w-md"
        onCloseAutoFocus={(event) => {
          if (liquid && returnFocusRef.current?.isConnected) {
            event.preventDefault();
            returnFocusRef.current.focus();
          }
        }}
      >
        <div data-about-cleanup-body="" className="contents">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {c.target === "all" ? t`清空所有数据？` : t`清理${title}？`}
            </AlertDialogTitle>
            <AlertDialogDescription>{description}</AlertDialogDescription>
          </AlertDialogHeader>
          {c.target && c.target !== "all" ? (
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="shrink-0">
                <Trans>清理范围</Trans>
              </span>
              <span className="min-w-0 text-right tabular-nums">
                {title} ·{" "}
                {c.moduleBytes ? formatBytes(c.moduleBytes[c.target]) : "—"}
              </span>
            </div>
          ) : null}
          <p className="app-description">
            <Trans>如果相关任务仍在运行，请先完成任务后再清理。</Trans>
          </p>
          {c.writeError ? (
            <InlineErrorBanner>
              {describeError(c.writeError, t)}
            </InlineErrorBanner>
          ) : null}
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={c.busy}>
            <Trans>取消</Trans>
          </AlertDialogCancel>
          <AlertDialogAction
            variant={liquid ? "default" : "destructive"}
            disabled={c.busy}
            onClick={(e) => {
              e.preventDefault();
              void c.confirm();
            }}
          >
            {c.busy ? <Trans>正在清理…</Trans> : <Trans>确认清理</Trans>}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
