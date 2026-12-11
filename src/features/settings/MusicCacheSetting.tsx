import { Trans, useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { Music } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Alert, AlertDescription } from "~/components/ui/alert";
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
import { Button } from "~/components/ui/button";
import { clearModuleQueries } from "~/features/about/query-cleanup";
import { downloadsQuery } from "~/features/music/queries";
import { describeError, toIpcError } from "~/lib/errors";
import { formatBytes } from "~/lib/format";
import { appDataClear } from "~/lib/ipc";
import type { AppError } from "~/types";

import SettingsControl from "./SettingsControl";

export default function MusicCacheSetting() {
  const { t } = useLingui();
  const read = useQuery(downloadsQuery());
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [writeError, setWriteError] = useState<AppError | null>(null);

  const count = read.data?.cacheCount ?? 0;
  const bytes = read.data?.cacheBytes ?? 0;
  const hasCache = count > 0 || bytes > 0;
  const formattedBytes = formatBytes(bytes);

  const description = read.error
    ? describeError(read.error, t)
    : read.isLoading
      ? "—"
      : hasCache
        ? t({
            message: `${formattedBytes} · ${count} 首`,
            comment: "设置页音乐播放缓存当前占用大小与曲目数量",
          })
        : t({
            message: "暂无缓存",
            comment: "音乐播放缓存为空时的说明",
          });

  async function clearCache() {
    if (busy) return;
    setBusy(true);
    setWriteError(null);
    try {
      const result = await appDataClear("musicCache");
      clearModuleQueries("musicCache");
      setConfirmOpen(false);
      await read.refetch({ cancelRefetch: false });
      if (result.bytesFreed === null) {
        toast.success(
          t({
            message: "音乐播放缓存已清理",
            comment: "清理音乐缓存成功但容量统计不可用时的提示",
          }),
        );
      } else {
        const freed = formatBytes(result.bytesFreed);
        toast.success(
          t({
            message: `音乐播放缓存已清理，释放 ${freed}`,
            comment: "清理音乐缓存成功时的提示，freed 是释放的字节大小",
          }),
        );
      }
    } catch (cause) {
      setWriteError(toIpcError(cause).payload);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <SettingsControl
        id="settings-music-cache"
        icon={Music}
        title={t({
          message: "音乐播放缓存",
          comment: "设置页中用于查看和清除最近播放音乐缓存的设置项",
        })}
        description={description}
        error={!!read.error}
        compact
      >
        {read.error ? (
          <Button
            id="settings-music-cache"
            variant="outline"
            size="sm"
            density="adaptive"
            disabled={read.isFetching || busy}
            onClick={() => void read.refetch()}
          >
            <Trans>重试</Trans>
          </Button>
        ) : (
          <Button
            id="settings-music-cache"
            variant="outline"
            size="sm"
            density="adaptive"
            aria-describedby="settings-music-cache-description"
            disabled={read.isLoading || busy || !hasCache}
            onClick={() => {
              setWriteError(null);
              setConfirmOpen(true);
            }}
          >
            <Trans>清理</Trans>
          </Button>
        )}
      </SettingsControl>
      <AlertDialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!busy) setConfirmOpen(open);
        }}
      >
        <AlertDialogContent className="ui-density-adaptive md:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>
              <Trans>清理音乐播放缓存？</Trans>
            </AlertDialogTitle>
            <AlertDialogDescription>
              <Trans>
                将删除最近播放缓存（最多 50
                首），不影响已下载歌曲、收藏、歌单和播放历史。
              </Trans>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="flex items-center justify-between gap-3 text-sm">
            <span>
              <Trans>清理范围</Trans>
            </span>
            <span className="tabular-nums">
              {t({
                message: `${formattedBytes} · ${count} 首`,
                comment: "设置页音乐播放缓存当前占用大小与曲目数量",
              })}
            </span>
          </div>
          {writeError ? (
            <Alert variant="destructive">
              <AlertDescription>
                {describeError(writeError, t)}
              </AlertDescription>
            </Alert>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>
              <Trans>取消</Trans>
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={busy}
              onClick={(event) => {
                event.preventDefault();
                void clearCache();
              }}
            >
              {busy ? <Trans>正在清理…</Trans> : <Trans>确认清理</Trans>}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
