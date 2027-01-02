import { afterEach, expect, it, vi } from "vitest";

import {
  applyDisplaySize,
  displayScales,
  resolveDisplaySize,
} from "./display-size";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("缺失或损坏倍率跟随系统，不接受范围外或非数字比例", () => {
  expect(resolveDisplaySize(undefined)).toEqual({ mode: "system", scale: 1 });
  for (const scale of [NaN, Infinity, 0, 2, "1.25", null])
    expect(resolveDisplaySize({ mode: "manual", scale })).toEqual({
      mode: "system",
      scale: 1,
    });
  expect(resolveDisplaySize({ mode: "invalid", scale: 1.1 })).toEqual({
    mode: "system",
    scale: 1,
  });
});

it("应用手动比例，恢复系统模式只清理应用倍率", () => {
  const properties = new Map([["--safe-top", "24px"]]);
  vi.stubGlobal("document", {
    documentElement: {
      style: {
        setProperty: (key: string, value: string) => properties.set(key, value),
        removeProperty: (key: string) => properties.delete(key),
      },
    },
  });
  for (const scale of [0.9, 1.1]) {
    applyDisplaySize({ mode: "manual", scale });
    expect(properties.get("--ui-scale")).toBe(String(scale));
  }
  applyDisplaySize({ mode: "system", scale: 1.1 });
  expect(properties.has("--ui-scale")).toBe(false);
  expect(properties.get("--safe-top")).toBe("24px");
});

it("设置迁移保留既有用户偏好，手动选择可持久化并重新读取", async () => {
  const storage = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  });
  vi.stubGlobal("window", { localStorage });
  const { useSettingsStore: store } = await import("../store/settings");
  const migrated = (await store.persist.getOptions().migrate?.(
    {
      locale: "en",
      colorTheme: "tiesen",
      // 旧版本存的是纯西文字体预设，迁移后应被丢弃。
      fontPreset: "outfit",
      cjkFont: "kuaile",
      lastTool: "library",
    },
    5,
  )) as ReturnType<typeof store.getState>;
  expect(migrated).toMatchObject({
    restoreLastTool: true,
    locale: "en",
    colorTheme: "default",
    cjkFont: "kuaile",
    lastTool: "library",
    displaySize: { mode: "system", scale: 1 },
  });
  expect(
    (migrated as unknown as Record<string, unknown>).fontPreset,
  ).toBeUndefined();
  store.getState().setDisplaySize({ mode: "manual", scale: 1.1 });
  const saved = storage.get("mftp-settings")!;
  expect(JSON.parse(saved).state.displaySize).toEqual({
    mode: "manual",
    scale: 1.1,
  });
  store.setState({ displaySize: { mode: "system", scale: 1 } });
  storage.set("mftp-settings", saved);
  await store.persist.rehydrate();
  expect(store.getState().displaySize).toEqual({
    mode: "manual",
    scale: 1.1,
  });
  store.getState().setLocale("en");
  store.getState().setColorTheme("nordic");
  expect(store.getState().displaySize.scale).toBe(1.1);
});

it("当前大小可读取，关闭恢复偏好可持久化", async () => {
  expect(displayScales).toEqual([0.9, 1.1]);
  for (const scale of [0.9, 1.1]) {
    expect(resolveDisplaySize({ mode: "manual", scale })).toEqual({
      mode: "manual",
      scale,
    });
  }
  const { useSettingsStore: store } = await import("../store/settings");
  const migrated = await store.persist
    .getOptions()
    .migrate?.({ restoreLastTool: false, lastTool: "crypto" }, 6);
  expect(migrated).toMatchObject({
    restoreLastTool: false,
    lastTool: "crypto",
  });
  store.getState().setRestoreLastTool(false);
  expect(store.getState().restoreLastTool).toBe(false);
});

it("旧显示比例统一恢复跟随系统", () => {
  for (const scale of [0.75, 0.875, 1, 1.125, 1.25, 1.5]) {
    expect(resolveDisplaySize({ mode: "manual", scale })).toEqual({
      mode: "system",
      scale: 1,
    });
  }
});
