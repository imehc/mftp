import { describe, expect, it } from "vitest";

import {
  findActiveLyricIndex,
  parseLrc,
  previewLyricsLines,
  selectPreviewCredits,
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

  it("分离歌词开头的歌手作词作曲等制作信息，不影响正文双语与时间轴定位", () => {
    const lrc = [
      "[00:00.00]晴天 - 周杰伦",
      "[00:00.00]作词：周杰伦",
      "[00:00.00]作曲：周杰伦",
      "[00:01.00]编曲：周杰伦",
      "[00:02.00]混音师：杨瑞代",
      "[00:03.00]母带：杨瑞代",
      "[00:28.50]故事的小黄花",
      "[00:28.50]The little yellow flower",
      "[00:32.90]从出生那年就飘着",
      "[00:40.00]旁白：这句在正文里不能当制作信息",
    ].join("\n");

    const parsed = parseLrc(lrc);
    expect(parsed.synced).toBe(true);
    expect(parsed.credits.map((item) => item.raw)).toEqual([
      "晴天 - 周杰伦",
      "作词：周杰伦",
      "作曲：周杰伦",
      "编曲：周杰伦",
      "混音师：杨瑞代",
      "母带：杨瑞代",
    ]);
    expect(parsed.lines).toEqual([
      {
        time: 28.5,
        text: "故事的小黄花",
        translation: "The little yellow flower",
      },
      { time: 32.9, text: "从出生那年就飘着" },
      { time: 40, text: "旁白：这句在正文里不能当制作信息" },
    ]);
    // 前奏阶段不高亮制作信息，到达第一句正文才激活索引 0。
    expect(findActiveLyricIndex(parsed.lines, 5, 0)).toBe(-1);
    expect(findActiveLyricIndex(parsed.lines, 28.5, 0)).toBe(0);
    // 候选列表预览自动跳过前置制作信息。
    expect(previewLyricsLines(lrc)).toBe("故事的小黄花 / 从出生那年就飘着");
    // 折叠预览优先保留核心制作字段。
    expect(selectPreviewCredits(parsed.credits, 4).map((c) => c.raw)).toEqual([
      "晴天 - 周杰伦",
      "作词：周杰伦",
      "作曲：周杰伦",
      "编曲：周杰伦",
    ]);
  });

  it("整份歌词仅含制作信息时兜底保留为正文，避免误判为空歌词", () => {
    const parsed = parseLrc("[00:00.00]作词：周杰伦\n[00:01.00]作曲：周杰伦");
    expect(parsed.credits).toEqual([]);
    expect(parsed.lines).toEqual([
      { time: 0, text: "作词：周杰伦" },
      { time: 1, text: "作曲：周杰伦" },
    ]);
  });
});
