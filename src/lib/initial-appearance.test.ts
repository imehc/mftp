import { afterEach, expect, it, vi } from "vitest";

import {
  applyAppearanceSnapshot,
  restoreStoredAppearance,
} from "./initial-appearance";

afterEach(() => {
  vi.unstubAllGlobals();
});

function setup(saved: string | null, systemDark: boolean, denied = false) {
  const classes = new Set(["dark", "other"]);
  const attrs = new Map<string, string>();
  const styleProps = new Map<string, string>();
  const root = {
    classList: {
      remove: (...values: string[]) =>
        values.forEach((value) => classes.delete(value)),
      add: (value: string) => classes.add(value),
    },
    setAttribute: (name: string, value: string) => attrs.set(name, value),
    removeAttribute: (name: string) => attrs.delete(name),
    style: {
      colorScheme: "",
      setProperty: (name: string, value: string) => styleProps.set(name, value),
      removeProperty: (name: string) => styleProps.delete(name),
    },
  };
  vi.stubGlobal("document", { documentElement: root });
  vi.stubGlobal("window", { matchMedia: () => ({ matches: systemDark }) });
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => {
      if (denied) throw new Error("Storage unavailable");
      return key === "theme" ? saved : null;
    },
  });
  return { root, classes, attrs, styleProps };
}

it("首屏使用已保存的明暗模式，保留其他根元素类名", () => {
  for (const theme of ["light", "dark"]) {
    const { root, classes } = setup(theme, theme !== "dark");
    restoreStoredAppearance();
    expect([...classes]).toEqual(["other", theme]);
    expect(root.style.colorScheme).toBe(theme);
  }
});

it("系统模式、缺失或损坏偏好都采用系统明暗模式", () => {
  for (const saved of ["system", null, "invalid"]) {
    for (const systemDark of [true, false]) {
      const { root } = setup(saved, systemDark);
      restoreStoredAppearance();
      expect(root.style.colorScheme).toBe(systemDark ? "dark" : "light");
    }
  }
});

it("存储访问被拒绝时仍可初始化系统主题", () => {
  const { root } = setup(null, false, true);
  expect(() => restoreStoredAppearance()).not.toThrow();
  expect(root.style.colorScheme).toBe("light");
});

it("外观快照同步主题、字体、字号倍率与明暗模式", () => {
  const { root, classes, attrs, styleProps } = setup(null, false);
  applyAppearanceSnapshot({
    mode: "dark",
    colorTheme: "nordic",
    material: "liquid",
    cjkFont: "wenkai",
    displaySize: { mode: "manual", scale: 1.25 },
  });
  expect(attrs.get("data-material")).toBe("liquid");
  expect(attrs.get("data-theme")).toBe("nordic");
  expect(attrs.get("data-cjk")).toBe("wenkai");
  expect(styleProps.get("--ui-scale")).toBe("1.25");
  expect([...classes]).toEqual(["other", "dark"]);
  expect(root.style.colorScheme).toBe("dark");

  applyAppearanceSnapshot({
    mode: "system",
    colorTheme: "default",
    cjkFont: "system",
    displaySize: { mode: "system", scale: 1 },
  });
  expect(attrs.has("data-material")).toBe(false);
  expect(attrs.has("data-theme")).toBe(false);
  expect(attrs.has("data-cjk")).toBe(false);
  expect(styleProps.has("--ui-scale")).toBe(false);
  expect(root.style.colorScheme).toBe("light");
});

it("主窗与辅助窗首屏从同一份偏好恢复外观，存储损坏后清理旧值", () => {
  const { root, attrs, styleProps } = setup("light", false);
  let raw = JSON.stringify({
    state: {
      colorTheme: "aurora",
      material: "frosted",
      cjkFont: "wenkai",
      displaySize: { mode: "manual", scale: 1.25 },
    },
  });
  const getItem = vi.fn((key: string) => (key === "theme" ? "dark" : raw));
  vi.stubGlobal("localStorage", { getItem });
  restoreStoredAppearance();
  expect(getItem).toHaveBeenCalledTimes(2);
  expect(attrs.get("data-material")).toBe("frosted");
  expect(attrs.get("data-theme")).toBe("aurora");
  expect(attrs.get("data-cjk")).toBe("wenkai");
  expect(styleProps.get("--ui-scale")).toBe("1.25");
  raw = "broken";
  restoreStoredAppearance();
  expect(root.style.colorScheme).toBe("dark");
  expect(attrs.size).toBe(0);
  expect(styleProps.has("--ui-scale")).toBe(false);
});
