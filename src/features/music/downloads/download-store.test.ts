import { beforeEach, describe, expect, it } from "vitest";

import type {
  MusicDownload,
  MusicDownloadsSnapshot,
  MusicTrack,
} from "~/bindings";

import {
  clearActiveDownloads,
  clearFailedDownloads,
  dismissFailedDownload,
  downloadProgressPercent,
  findDownload,
  formatDownloadSpeed,
  isTrackCached,
  MAX_DOWNLOAD_NAME_LENGTH,
  receiveDownloadEvent,
  resolveTrackTitle,
  useMusicDownloads,
  validateDownloadName,
} from "./download-store";

const track: MusicTrack = {
  source: "bilibili",
  videoId: "BV1xx411c7mD",
  partId: "101",
  title: "原始标题",
  creator: "作者",
  artworkUrl: "",
  durationSeconds: 180,
  page: 1,
};

const download: MusicDownload = {
  track,
  displayName: "自定义歌名",
  sizeBytes: 2048,
  downloadedAt: 1000,
  updatedAt: 2000,
};

const snapshot: MusicDownloadsSnapshot = {
  downloads: [download],
  cachedKeys: ["bilibili:BV1xx411c7mD:2"],
  cacheCount: 1,
  cacheBytes: 1024,
  downloadsBytes: 2048,
};

beforeEach(() => {
  clearActiveDownloads();
});

describe("音乐下载状态与名称解析", () => {
  it("优先返回已下载歌曲的重命名展示名称，否则回退原始标题", () => {
    expect(findDownload(track, snapshot)).toEqual(download);
    expect(resolveTrackTitle(track, snapshot)).toBe("自定义歌名");
    expect(resolveTrackTitle({ ...track, page: 2 }, snapshot)).toBe("原始标题");
    expect(isTrackCached({ ...track, page: 2 }, snapshot)).toBe(true);
    expect(isTrackCached(track, snapshot)).toBe(false);
  });

  it("校验重命名输入并拒绝空白、超长、路径分隔符和控制字符", () => {
    expect(validateDownloadName("   ")).toBe("empty");
    expect(validateDownloadName("a".repeat(MAX_DOWNLOAD_NAME_LENGTH + 1))).toBe(
      "tooLong",
    );
    expect(validateDownloadName("歌名/分集")).toBe("invalidChars");
    expect(validateDownloadName("歌名\\分集")).toBe("invalidChars");
    expect(validateDownloadName("歌名\n换行")).toBe("invalidChars");
    expect(validateDownloadName("  晴天 (Live)  ")).toBeNull();
  });

  it("按下载事件更新运行期任务并在终态清理", () => {
    const key = "bilibili:BV1xx411c7mD:1";
    receiveDownloadEvent({
      key,
      track,
      status: "downloading",
      downloadedBytes: 512,
      totalBytes: 1024,
      error: null,
    });
    const active = useMusicDownloads.getState().active[key];
    expect(active?.status).toBe("downloading");
    expect(downloadProgressPercent(active!)).toBe(50);

    receiveDownloadEvent({
      key,
      track,
      status: "completed",
      downloadedBytes: 1024,
      totalBytes: 1024,
      error: null,
    });
    expect(useMusicDownloads.getState().active[key]).toBeUndefined();
  });

  it("保留下载失败任务并支持估算速率、重入清理与手动清除", () => {
    const key = "bilibili:BV1xx411c7mD:1";
    receiveDownloadEvent(
      {
        key,
        track,
        status: "downloading",
        downloadedBytes: 1024,
        totalBytes: 4096,
        error: null,
      },
      1000,
    );
    receiveDownloadEvent(
      {
        key,
        track,
        status: "downloading",
        downloadedBytes: 3072,
        totalBytes: 4096,
        error: null,
      },
      2000,
    );
    const speed =
      useMusicDownloads.getState().metrics[key]?.bytesPerSec ?? null;
    expect(speed).toBe(2048);
    expect(formatDownloadSpeed(speed)).toContain("/s");

    receiveDownloadEvent(
      {
        key,
        track,
        status: "failed",
        downloadedBytes: 3072,
        totalBytes: 4096,
        error: {
          kind: "external",
          code: "network",
          message: "timeout",
          args: {},
        },
      },
      2500,
    );
    expect(useMusicDownloads.getState().active[key]).toBeUndefined();
    expect(useMusicDownloads.getState().failed[key]?.error?.message).toBe(
      "timeout",
    );

    receiveDownloadEvent(
      {
        key,
        track,
        status: "queued",
        downloadedBytes: 0,
        totalBytes: 4096,
        error: null,
      },
      3000,
    );
    expect(useMusicDownloads.getState().failed[key]).toBeUndefined();

    receiveDownloadEvent(
      {
        key,
        track,
        status: "failed",
        downloadedBytes: 0,
        totalBytes: 4096,
        error: null,
      },
      3500,
    );
    dismissFailedDownload(key);
    expect(useMusicDownloads.getState().failed[key]).toBeUndefined();

    receiveDownloadEvent(
      {
        key,
        track,
        status: "failed",
        downloadedBytes: 0,
        totalBytes: 4096,
        error: null,
      },
      4000,
    );
    clearFailedDownloads();
    expect(Object.keys(useMusicDownloads.getState().failed)).toHaveLength(0);
  });
});
