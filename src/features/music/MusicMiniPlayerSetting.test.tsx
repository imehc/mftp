// @vitest-environment happy-dom
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useSettingsStore } from "~/store/settings";

import {
  MusicMiniPlayerSetting,
  MusicSettingsGroup,
} from "./MusicMiniPlayerSetting";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

describe("通用设置中的音乐迷你播放器配置", () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    i18n.loadAndActivate({ locale: "zh-CN", messages: {} });
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    useSettingsStore.setState({
      ...useSettingsStore.getInitialState(),
      hiddenHomeCategories: ["games"],
      homeEntryVisibility: {},
      musicMiniPlayerMode: "active",
    });
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    host.remove();
    document.body.innerHTML = "";
  });

  it("音乐入口可见时展示迷你播放器设置分组，隐藏后不渲染空分组", async () => {
    await act(async () => {
      root.render(
        <I18nProvider i18n={i18n}>
          <MusicSettingsGroup />
        </I18nProvider>,
      );
    });
    expect(
      document.getElementById("settings-music-mini-player"),
    ).not.toBeNull();
    expect(host.querySelector("section")).not.toBeNull();

    await act(async () => {
      useSettingsStore.setState({
        hiddenHomeCategories: ["games", "music"],
        homeEntryVisibility: { music: false },
      });
    });
    expect(document.getElementById("settings-music-mini-player")).toBeNull();
    expect(host.querySelector("section")).toBeNull();
  });

  it("独立行控件在音乐入口隐藏时同样不渲染", async () => {
    useSettingsStore.setState({
      homeEntryVisibility: { music: false },
    });
    await act(async () => {
      root.render(
        <I18nProvider i18n={i18n}>
          <MusicMiniPlayerSetting />
        </I18nProvider>,
      );
    });
    expect(document.getElementById("settings-music-mini-player")).toBeNull();
  });
});
