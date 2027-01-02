import { describe, expect, it } from "vitest";

import {
  hasPoetryComparisonSpace,
  resolvePoetryReadingView,
} from "./reading-view";

describe("液态诗词对照阅读空间", () => {
  it("最小窗口中的窄阅读区自动使用通读", () => {
    expect(hasPoetryComparisonSpace(440, 16)).toBe(false);
  });

  it("阅读区达到两栏阈值后恢复对照", () => {
    expect(hasPoetryComparisonSpace(575, 16)).toBe(false);
    expect(hasPoetryComparisonSpace(576, 16)).toBe(true);
    expect(hasPoetryComparisonSpace(630, 16)).toBe(true);
  });

  it("显示比例改变时使用实际 rem 尺寸", () => {
    expect(hasPoetryComparisonSpace(630, 20)).toBe(false);
    expect(hasPoetryComparisonSpace(720, 20)).toBe(true);
  });
});

describe("诗词阅读链接兼容", () => {
  it("旧白话和文学链接及设置返回参数均恢复到译文视图", () => {
    expect(resolvePoetryReadingView(undefined, "literal")).toBe("translation");
    expect(resolvePoetryReadingView(undefined, "literary")).toBe("translation");
  });

  it("显式视图优先，不会被旧参数强制切回译文", () => {
    expect(resolvePoetryReadingView("original", "literary")).toBe("original");
    expect(resolvePoetryReadingView("translation")).toBe("translation");
  });

  it("无效参数不创建新的风格或视图", () => {
    expect(resolvePoetryReadingView("literary", "other")).toBeUndefined();
    expect(resolvePoetryReadingView(null, ["literal"])).toBeUndefined();
    expect(resolvePoetryReadingView(undefined)).toBeUndefined();
  });
});
