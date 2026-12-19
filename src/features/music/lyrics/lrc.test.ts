import { describe, expect, it } from "vitest";

import {
  findActiveLyricIndex,
  parseLrc,
  previewLyricsLines,
  suggestLyricsQuery,
} from "./lrc";

describe("LRC 歌词解析与标题清洗", () => {
  it("解析标准时间轴、同行多时间戳与双语翻译合并", () => {
    const lrc = [
      "[ti:晴天]",
      "[offset:200]",
      "[00:10.50][01:20.00]故事的小黄花",
      "[00:10.50]The little yellow flower",
      "[00:25.125]从出生那年就飘着",
    ].join("\n");

    const parsed = parseLrc(lrc);
    expect(parsed.synced).toBe(true);
    expect(parsed.offsetMs).toBe(200);
    expect(parsed.lines).toEqual([
      {
        time: 10.5,
        text: "故事的小黄花",
        translation: "The little yellow flower",
      },
      { time: 25.125, text: "从出生那年就飘着" },
      { time: 80, text: "故事的小黄花" },
    ]);
  });

  it("纯文本歌词自动降级为无时间轴模式", () => {
    const parsed = parseLrc("第一句歌词\n\n第二句歌词");
    expect(parsed.synced).toBe(false);
    expect(parsed.lines).toEqual([
      { time: null, text: "第一句歌词" },
      { time: null, text: "第二句歌词" },
    ]);
  });

  it("按播放进度与偏移量二分定位当前高亮行", () => {
    const { lines } = parseLrc("[00:05.00]A\n[00:10.00]B\n[00:20.00]C");
    expect(findActiveLyricIndex(lines, 2, 0)).toBe(-1);
    expect(findActiveLyricIndex(lines, 5, 0)).toBe(0);
    expect(findActiveLyricIndex(lines, 12, 0)).toBe(1);
    expect(findActiveLyricIndex(lines, 9.6, 500)).toBe(1);
    expect(findActiveLyricIndex(lines, 25, 0)).toBe(2);
  });

  it("清洗 B 站噪音标题并保留用户自定义歌名与歌手", () => {
    expect(suggestLyricsQuery("晴天", "周杰伦", true)).toEqual({
      title: "晴天",
      artist: "周杰伦",
    });

    expect(
      suggestLyricsQuery(
        "【Hi-Res无损】周杰伦 - 晴天 (官方完整版MV)",
        "某音乐搬运UP",
        false,
      ),
    ).toEqual({ title: "晴天", artist: "周杰伦" });

    expect(
      previewLyricsLines(
        "[00:01.00]第一句\n[00:02.00]第二句\n[00:03.00]第三句",
      ),
    ).toBe("第一句 / 第二句");
  });
});
