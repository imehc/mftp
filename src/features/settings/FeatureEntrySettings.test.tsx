// @vitest-environment happy-dom
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { toastInfoMock, toastErrorMock, controlMusicMock } = vi.hoisted(() => ({
  toastInfoMock: vi.fn(),
  toastErrorMock: vi.fn(),
  controlMusicMock: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: {
    info: toastInfoMock,
    error: toastErrorMock,
  },
}));

vi.mock("~/lib/ipc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/lib/ipc")>()),
  musicControl: controlMusicMock,
}));

import { useMusicSession } from "~/features/music/session";
import { useSettingsStore } from "~/store/settings";

import FeatureEntrySettings from "./FeatureEntrySettings";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

describe("功能入口管理中的音乐隐藏联动", () => {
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
    useMusicSession.setState({
      snapshot: {
        revision: 1,
        queue: [],
        currentId: null,
        status: "paused",
        position: 0,
        duration: 0,
        mode: "sequential",
        volume: 1,
        sleepTimer: null,
        error: null,
      },
      sessionActivated: true,
      miniPlayerDismissed: false,
    });
    toastInfoMock.mockReset();
    toastErrorMock.mockReset();
    controlMusicMock.mockReset();
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    host.remove();
    document.body.innerHTML = "";
  });

  function renderSettings() {
    return act(async () => {
      root.render(
        <I18nProvider i18n={i18n}>
          <FeatureEntrySettings />
        </I18nProvider>,
      );
    });
  }

  it("功能入口仅管理开关不混入播放栏偏好，未播放时关闭音乐入口静默隐藏", async () => {
    await renderSettings();
    expect(document.getElementById("settings-music-mini-player")).toBeNull();

    const musicSwitch = document.getElementById(
      "settings-feature-music",
    ) as HTMLButtonElement | null;
    expect(musicSwitch).not.toBeNull();

    await act(async () => {
      musicSwitch!.click();
    });

    expect(useSettingsStore.getState().hiddenHomeCategories).toContain("music");
    expect(useSettingsStore.getState().homeEntryVisibility.music).toBe(false);
    expect(controlMusicMock).not.toHaveBeenCalled();
    expect(toastInfoMock).not.toHaveBeenCalled();
    expect(useMusicSession.getState().miniPlayerDismissed).toBe(true);
  });

  it("音乐正在播放时关闭入口会自动暂停、隐藏播放条并提示", async () => {
    useMusicSession.setState((state) => ({
      ...state,
      snapshot: { ...state.snapshot, status: "playing" },
    }));
    controlMusicMock.mockResolvedValueOnce({
      ...useMusicSession.getState().snapshot,
      revision: 2,
      status: "paused",
    });

    await renderSettings();
    const musicSwitch = document.getElementById(
      "settings-feature-music",
    ) as HTMLButtonElement | null;

    await act(async () => {
      musicSwitch!.click();
      await Promise.resolve();
    });

    expect(controlMusicMock).toHaveBeenCalledWith({ type: "pause" });
    expect(useMusicSession.getState().snapshot.status).toBe("paused");
    expect(useMusicSession.getState().miniPlayerDismissed).toBe(true);
    expect(toastInfoMock).toHaveBeenCalledTimes(1);
    expect(toastErrorMock).not.toHaveBeenCalled();
  });

  it("暂停失败时提示错误且不强行置为已关闭，保留兜底控制条", async () => {
    useMusicSession.setState((state) => ({
      ...state,
      snapshot: { ...state.snapshot, status: "playing" },
    }));
    controlMusicMock.mockRejectedValueOnce({
      kind: "external",
      code: "music:control",
      message: "pause failed",
      args: {},
    });

    await renderSettings();
    const musicSwitch = document.getElementById(
      "settings-feature-music",
    ) as HTMLButtonElement | null;

    await act(async () => {
      musicSwitch!.click();
      await Promise.resolve();
    });

    expect(controlMusicMock).toHaveBeenCalledWith({ type: "pause" });
    expect(useMusicSession.getState().miniPlayerDismissed).toBe(false);
    expect(toastInfoMock).not.toHaveBeenCalled();
    expect(toastErrorMock).toHaveBeenCalledTimes(1);
  });
});
