// @vitest-environment happy-dom
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { useSettingsStore } from "~/store/settings";

import FeatureEntrySettings from "./FeatureEntrySettings";

it("切换文库入口时同步更新分类与单项的可见性", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  i18n.loadAndActivate({ locale: "zh-CN", messages: {} });
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  useSettingsStore.setState(useSettingsStore.getInitialState(), true);
  try {
    await act(async () => {
      root.render(
        <I18nProvider i18n={i18n}>
          <FeatureEntrySettings />
        </I18nProvider>,
      );
    });
    const toggle = host.querySelector<HTMLButtonElement>(
      "#settings-feature-library",
    )!;
    for (const visible of [false, true]) {
      await act(async () => toggle.click());
      const { hiddenHomeCategories, homeEntryVisibility } =
        useSettingsStore.getState();
      expect(hiddenHomeCategories.includes("library")).toBe(!visible);
      expect(homeEntryVisibility.library).toBe(visible);
      expect(hiddenHomeCategories).toContain("games");
    }
  } finally {
    await act(async () => root.unmount());
    host.remove();
    useSettingsStore.setState(useSettingsStore.getInitialState(), true);
    vi.unstubAllGlobals();
  }
});
