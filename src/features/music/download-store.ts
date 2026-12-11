import { create } from "zustand";

import type {
  MusicDownload,
  MusicDownloadEvent,
  MusicDownloadsSnapshot,
  MusicTrack,
} from "~/bindings";

import { trackKey } from "./session";

export const MAX_DOWNLOAD_NAME_LENGTH = 120;

/** 仅持有进行中的下载进度投影，已完成记录由 TanStack Query 独占。 */
export const useMusicDownloads = create<{
  active: Record<string, MusicDownloadEvent>;
}>(() => ({
  active: {},
}));

export function receiveDownloadEvent(event: MusicDownloadEvent) {
  useMusicDownloads.setState((state) => {
    const next = { ...state.active };
    if (event.status === "queued" || event.status === "downloading") {
      next[event.key] = event;
    } else {
      delete next[event.key];
    }
    return { active: next };
  });
}

export function clearActiveDownloads() {
  useMusicDownloads.setState({ active: {} });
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
