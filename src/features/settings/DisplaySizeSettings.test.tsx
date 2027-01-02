// @vitest-environment happy-dom

import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { useSettingsStore } from "~/store/settings";

import DisplaySizeSettings from "./DisplaySizeSettings";

it("当前存储只恢复有效比例，旧比例显示跟随系统", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  i18n.loadAndActivate({ locale: "zh-CN", messages: {} });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <I18nProvider i18n={i18n}>
          <DisplaySizeSettings />
        </I18nProvider>,
      ),
    );
    for (const scale of [0.75, 0.875, 1, 1.125, 1.25, 0.9, 1.1] as const) {
      localStorage.setItem(
        "mftp-settings",
        JSON.stringify({
          version: useSettingsStore.persist.getOptions().version,
          state: { displaySize: { mode: "manual", scale } },
        }),
      );
      await act(async () => useSettingsStore.persist.rehydrate());
      expect(container.querySelector("#settings-display")?.textContent).toBe(
        scale === 0.9 ? "90%" : scale === 1.1 ? "110%" : "跟随系统",
      );
    }
  } finally {
    await act(async () => root.unmount());
    container.remove();
    useSettingsStore.setState(useSettingsStore.getInitialState(), true);
    localStorage.clear();
    vi.unstubAllGlobals();
  }
});
