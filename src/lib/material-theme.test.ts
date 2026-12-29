// @vitest-environment happy-dom

import { afterEach, expect, it } from "vitest";

import { useSettingsStore as store } from "~/store/settings";

import { applyMaterial, resolveMaterial } from "./material-theme";

afterEach(() => {
  applyMaterial("standard");
  store.setState(store.getInitialState(), true);
  localStorage.clear();
});

it("旧设置迁移保留用户的配色、语言、显示比例与窗口偏好，默认标准材质", async () => {
  const state = {
    colorTheme: "paper",
    locale: "en",
    navCollapsed: true,
    cjkFont: "pixel",
    musicMiniPlayerMinimized: true,
    displaySize: { mode: "manual", scale: 1.125 },
  };
  localStorage.setItem("mftp-settings", JSON.stringify({ version: 13, state }));
  await store.persist.rehydrate();
  expect(store.getState()).toMatchObject({ ...state, material: "standard" });
  expect(JSON.parse(localStorage.getItem("mftp-settings")!)).toMatchObject({
    version: 14,
    state: { ...state, material: "standard" },
  });
});

it("材质和配色分别持久化，非法存储值无法启动引擎", async () => {
  store.getState().setMaterial("liquid");
  store.getState().setColorTheme("aurora");
  const valid = localStorage.getItem("mftp-settings")!;
  store.getState().setMaterial("frosted");
  expect(store.getState().colorTheme).toBe("aurora");
  localStorage.setItem("mftp-settings", valid);
  await store.persist.rehydrate();
  expect(store.getState()).toMatchObject({
    material: "liquid",
    colorTheme: "aurora",
  });
  const invalid = JSON.parse(valid);
  invalid.state.material = "glass";
  invalid.state.colorTheme = "constructor";
  localStorage.setItem("mftp-settings", JSON.stringify(invalid));
  await store.persist.rehydrate();
  expect(store.getState()).toMatchObject({
    material: "standard",
    colorTheme: "default",
  });
});

it("切回标准或遇到非法值时移除材质属性，保留其他外观偏好", () => {
  const root = document.documentElement;
  root.dataset.theme = "nordic";
  for (const value of ["standard", "unknown", null, undefined, 1, ["liquid"]]) {
    applyMaterial("liquid");
    expect(root.dataset.material).toBe("liquid");
    applyMaterial("frosted");
    expect(root.dataset.material).toBe("frosted");
    expect(resolveMaterial(value)).toBe("standard");
    applyMaterial(value);
    expect(root.hasAttribute("data-material")).toBe(false);
    expect(root.dataset.theme).toBe("nordic");
  }
  delete root.dataset.theme;
});
