import { describe, expect, it } from "vitest";

import type { MusicDownloadsSnapshot, MusicTrack } from "~/bindings";

import { extractBilibiliVideoId } from "./bilibili-link";
import { filterLocalTracks } from "./LocalTrackFilter";

const sampleTracks: MusicTrack[] = [
  {
    source: "bilibili",
    videoId: "BV1xx411c7mD",
    partId: "1",
    title: "Original Alpha",
    creator: "Artist One",
    artworkUrl: "",
    durationSeconds: 180,
    page: 1,
  },
  {
    source: "bilibili",
    videoId: "BV1xx411c7mD",
    partId: "2",
    title: "Morning Wind",
    creator: "Jay Chou",
    artworkUrl: "",
    durationSeconds: 210,
    page: 2,
  },
];

const downloads: MusicDownloadsSnapshot = {
  downloads: [
    {
      track: sampleTracks[0],
      displayName: "晴天 珍藏版",
      sizeBytes: 1024,
      downloadedAt: 1000,
      updatedAt: 1000,
    },
  ],
  cachedKeys: [],
  cacheCount: 0,
  cacheBytes: 0,
  downloadsBytes: 1024,
};

describe("B站视频链接解析与本地列表筛选", () => {
  it("正确识别裸 BV 号、完整链接、移动端链接与分享文案", () => {
    expect(extractBilibiliVideoId("BV1xx411c7mD")).toBe("BV1xx411c7mD");
    expect(
      extractBilibiliVideoId(
        "https://www.bilibili.com/video/BV1xx411c7mD/?p=3&spm_id_from=333",
      ),
    ).toBe("BV1xx411c7mD");
    expect(
      extractBilibiliVideoId(
        "【合集】纯音乐 https://m.bilibili.com/video/BV1AB4y1C7dE 快来听",
      ),
    ).toBe("BV1AB4y1C7dE");
    expect(extractBilibiliVideoId("周杰伦 晴天")).toBeNull();
    expect(extractBilibiliVideoId("BV123")).toBeNull();
  });

  it("本地筛选同时匹配重命名展示名称、原始标题与作者", () => {
    expect(filterLocalTracks(sampleTracks, "", downloads)).toHaveLength(2);
    expect(filterLocalTracks(sampleTracks, "晴天", downloads)).toEqual([
      sampleTracks[0],
    ]);
    expect(filterLocalTracks(sampleTracks, "alpha", downloads)).toEqual([
      sampleTracks[0],
    ]);
    expect(filterLocalTracks(sampleTracks, "jay", downloads)).toEqual([
      sampleTracks[1],
    ]);
    expect(filterLocalTracks(sampleTracks, "不存在", downloads)).toEqual([]);
  });
});
