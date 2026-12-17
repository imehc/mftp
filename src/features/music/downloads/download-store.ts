import { create } from "zustand";

import type {
  MusicDownload,
  MusicDownloadEvent,
  MusicDownloadsSnapshot,
  MusicTrack,
} from "~/bindings";
import { formatTransferSpeed } from "~/lib/format";

import { trackKey } from "../session";

export const MAX_DOWNLOAD_NAME_LENGTH = 120;

export interface DownloadMetric {
  lastBytes: number;
  lastTime: number;
  bytesPerSec: number | null;
}

const MIN_SPEED_WINDOW_MS = 250;

/** 持有进行中与本次会话失败的下载进度投影；已完成记录由 TanStack Query 独占。 */
export const useMusicDownloads = create<{
  active: Record<string, MusicDownloadEvent>;
  failed: Record<string, MusicDownloadEvent>;
  metrics: Record<string, DownloadMetric>;
}>(() => ({
  active: {},
  failed: {},
  metrics: {},
}));

export function receiveDownloadEvent(
  event: MusicDownloadEvent,
  now = Date.now(),
) {
  useMusicDownloads.setState((state) => {
    const active = { ...state.active };
    const failed = { ...state.failed };
    const metrics = { ...state.metrics };

    if (event.status === "queued" || event.status === "downloading") {
      active[event.key] = event;
      delete failed[event.key];
      const prev = metrics[event.key];
      if (!prev || event.downloadedBytes < prev.lastBytes) {
        metrics[event.key] = {
          lastBytes: event.downloadedBytes,
          lastTime: now,
          bytesPerSec: null,
        };
      } else {
        const dt = now - prev.lastTime;
        const db = event.downloadedBytes - prev.lastBytes;
        if (dt >= MIN_SPEED_WINDOW_MS && db > 0) {
          const instant = (db / dt) * 1000;
          const smoothed =
            prev.bytesPerSec != null
              ? prev.bytesPerSec * 0.4 + instant * 0.6
              : instant;
          metrics[event.key] = {
            lastBytes: event.downloadedBytes,
            lastTime: now,
            bytesPerSec: smoothed,
          };
        }
      }
    } else if (event.status === "failed") {
      delete active[event.key];
      delete metrics[event.key];
      failed[event.key] = event;
    } else {
      delete active[event.key];
      delete failed[event.key];
      delete metrics[event.key];
    }

    return { active, failed, metrics };
  });
}

export function dismissFailedDownload(key: string) {
  useMusicDownloads.setState((state) => {
    if (!(key in state.failed)) return state;
    const failed = { ...state.failed };
    delete failed[key];
    return { failed };
  });
}

export function clearFailedDownloads() {
  useMusicDownloads.setState({ failed: {} });
}

export function clearActiveDownloads() {
  useMusicDownloads.setState({ active: {}, failed: {}, metrics: {} });
}

export function formatDownloadSpeed(bytesPerSec: number | null): string | null {
  if (!bytesPerSec || !Number.isFinite(bytesPerSec) || bytesPerSec <= 0) {
    return null;
  }
  return formatTransferSpeed(Math.round(bytesPerSec));
}

export function downloadProgressPercent(
  event: Pick<MusicDownloadEvent, "downloadedBytes" | "totalBytes">,
): number | null {
  if (!event.totalBytes || event.totalBytes <= 0) return null;
  return Math.min(
    100,
    Math.max(0, Math.round((event.downloadedBytes / event.totalBytes) * 100)),
  );
}

export function findDownload(
  track: MusicTrack,
  snapshot?: MusicDownloadsSnapshot,
): MusicDownload | undefined {
  if (!snapshot) return undefined;
  const key = trackKey(track);
  return snapshot.downloads.find((item) => trackKey(item.track) === key);
}

/** 优先展示用户重命名后的本地名称，未下载时回退原始标题。 */
export function resolveTrackTitle(
  track: MusicTrack,
  snapshot?: MusicDownloadsSnapshot,
): string {
  return findDownload(track, snapshot)?.displayName ?? track.title;
}

/** 优先展示用户自定义歌手，未设置时回退原 UP 主/歌手名。 */
export function resolveTrackCreator(
  track: MusicTrack,
  snapshot?: MusicDownloadsSnapshot,
): string {
  return findDownload(track, snapshot)?.customCreator ?? track.creator;
}

export interface ResolvedTrackMeta {
  key: string;
  title: string;
  creator: string;
  download?: MusicDownload;
  hasCustomArtwork: boolean;
  artworkRevision: number;
  isCustomRenamed: boolean;
}

/** 统一投影曲目的展示歌名、歌手与自定义本地封面状态，供列表与播放器全端共用。 */
export function resolveTrackMeta(
  track: MusicTrack,
  snapshot?: MusicDownloadsSnapshot,
): ResolvedTrackMeta {
  const key = trackKey(track);
  const download = findDownload(track, snapshot);
  return {
    key,
    title: download?.displayName ?? track.title,
    creator: download?.customCreator ?? track.creator,
    download,
    hasCustomArtwork: download?.hasCustomArtwork ?? false,
    artworkRevision: download?.updatedAt ?? 0,
    isCustomRenamed: download?.isCustomRenamed ?? false,
  };
}

export function isTrackCached(
  track: MusicTrack,
  snapshot?: MusicDownloadsSnapshot,
): boolean {
  if (!snapshot) return false;
  return snapshot.cachedKeys.includes(trackKey(track));
}

export type DownloadNameIssue = "empty" | "tooLong" | "invalidChars" | null;

/** 与后端重命名校验保持一致：去首尾空白、长度上限且禁止路径分隔符与控制字符。 */
export function validateDownloadName(raw: string): DownloadNameIssue {
  const value = raw.trim();
  if (!value) return "empty";
  if ([...value].length > MAX_DOWNLOAD_NAME_LENGTH) return "tooLong";
  for (const ch of value) {
    const code = ch.codePointAt(0) ?? 0;
    if (ch === "/" || ch === "\\" || code < 0x20 || code === 0x7f) {
      return "invalidChars";
    }
  }
  return null;
}
