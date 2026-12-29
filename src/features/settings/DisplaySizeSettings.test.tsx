// @vitest-environment happy-dom

import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { useSettingsStore } from "~/store/settings";

import DisplaySizeSettings from "./DisplaySizeSettings";

it("历史显示比例只在触发器中回显，切到当前选项后恢复正常标签", async () => {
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
    for (const scale of [0.875, 1, 1.125, 1.25] as const) {
      await act(async () =>
        useSettingsStore.getState().setDisplaySize({ mode: "manual", scale }),
      );
      expect(container.querySelector("#settings-display")?.textContent).toBe(
        `${scale * 100}%`,
      );
    }
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
