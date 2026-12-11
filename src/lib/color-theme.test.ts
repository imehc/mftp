import { afterEach, expect, it, vi } from "vitest";

import {
  applyCjkFont,
  applyColorTheme,
  resolveCjkFont,
  resolveColorTheme,
} from "./color-theme";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("旧版社区主题平滑迁移到内置精调主题，未知值回退默认", () => {
  expect(resolveColorTheme("default")).toBe("default");
  expect(resolveColorTheme("paper")).toBe("paper");
  expect(resolveColorTheme("nordic")).toBe("nordic");
  expect(resolveColorTheme("contrast")).toBe("contrast");
  expect(resolveColorTheme("tiesen")).toBe("default");
  expect(resolveColorTheme("designbyte")).toBe("nordic");
  expect(resolveColorTheme("mx-brutalist")).toBe("paper");
  expect(resolveColorTheme("cyberpunk")).toBe("default");
  expect(resolveColorTheme("unknown")).toBe("default");
});

it("切换主题写入 data-theme，默认主题仅清理属性", () => {
  const attributes = new Map<string, string>();
  vi.stubGlobal("document", {
    documentElement: {
      setAttribute: (name: string, value: string) =>
        attributes.set(name, value),
      removeAttribute: (name: string) => attributes.delete(name),
    },
  });
  applyColorTheme("nordic");
  expect(attributes.get("data-theme")).toBe("nordic");
  applyColorTheme("default");
  expect(attributes.has("data-theme")).toBe(false);
});

it("未收录的中文字体回退系统默认", () => {
  expect(resolveCjkFont(undefined)).toBe("system");
  expect(resolveCjkFont("")).toBe("system");
  expect(resolveCjkFont("songti")).toBe("system");
  expect(resolveCjkFont("pixel")).toBe("pixel");
});

it("选中文字体写入 data-cjk，系统默认只清理属性", () => {
  const attributes = new Map<string, string>();
  vi.stubGlobal("document", {
    documentElement: {
      setAttribute: (name: string, value: string) =>
        attributes.set(name, value),
      removeAttribute: (name: string) => attributes.delete(name),
    },
  });
  applyCjkFont("wenkai");
  expect(attributes.get("data-cjk")).toBe("wenkai");
  applyCjkFont("system");
  expect(attributes.has("data-cjk")).toBe(false);
});
