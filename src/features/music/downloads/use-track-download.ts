import { useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";

import type { MusicTrack } from "~/bindings";
import { musicDownload, musicDownloadCancel } from "~/lib/ipc";
import {
  invalidateData,
  queryClient,
  queryScopeGuard,
} from "~/lib/query-client";

import { downloadsQuery } from "../queries";
import { trackKey } from "../session";
import { useMusicActions } from "../tracks/use-music-actions";
import {
  downloadProgressPercent,
  findDownload,
  isTrackCached,
  useMusicDownloads,
} from "./download-store";

/** 单曲下载状态与启停逻辑，供 TrackActions 与 PlayerPage 快捷操作共用。 */
export function useTrackDownload(track: MusicTrack, enabled = true) {
  const { t } = useLingui();
  const actions = useMusicActions();
  const downloads = useQuery({ ...downloadsQuery(), enabled });
  const key = trackKey(track);
  const activeDownload = useMusicDownloads((store) => store.active[key]);
  const downloaded = findDownload(track, downloads.data);
  const cached = isTrackCached(track, downloads.data);
  const percent = activeDownload
    ? downloadProgressPercent(activeDownload)
    : null;

  async function start(): Promise<boolean> {
    const valid = queryScopeGuard(queryClient, "music");
    return actions.run(async () => {
      const result = await musicDownload(track);
      if (result.status === "completed") {
        if (valid()) {
          void invalidateData(["music"]);
          void invalidateData(["about", "usage"]);
        }
        toast.success(
          result.fromCache
            ? t({
                message: "已从播放缓存保存到已下载",
                comment: "已缓存歌曲点击下载后直接本地保存成功的提示",
              })
            : t({
                message: "已保存到已下载",
                comment: "歌曲下载完成的短暂提示",
              }),
        );
      } else {
        toast.success(
          t({
            message: "已开始下载",
            comment: "点击下载歌曲后任务已启动的短暂提示",
          }),
        );
      }
    });
  }

  async function cancel(): Promise<boolean> {
    return actions.run(() => musicDownloadCancel(key));
  }

  return {
    key,
    downloads,
    activeDownload,
    downloaded,
    cached,
    percent,
    busy: actions.busy,
    start,
    cancel,
  };
}
