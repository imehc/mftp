// @vitest-environment happy-dom

import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { messages as zhMessages } from "~/locales/zh-CN/messages";

import MusicCacheSetting from "./MusicCacheSetting";

const ipcMocks = vi.hoisted(() => ({
  musicDownloads: vi.fn(),
  appDataClear: vi.fn(),
}));

vi.mock("~/lib/ipc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("~/lib/ipc")>();
  return {
    ...actual,
    musicDownloads: ipcMocks.musicDownloads,
    appDataClear: ipcMocks.appDataClear,
  };
});

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  i18n.load("zh-CN", zhMessages);
  i18n.activate("zh-CN");
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

async function renderSetting() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, networkMode: "always" },
    },
  });
  await act(async () => {
    root.render(
      <I18nProvider i18n={i18n}>
        <QueryClientProvider client={client}>
          <MusicCacheSetting />
        </QueryClientProvider>
      </I18nProvider>,
    );
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe("设置页音乐播放缓存清理", () => {
  it("无缓存时禁用清理按钮", async () => {
    ipcMocks.musicDownloads.mockResolvedValue({
      downloads: [],
      cachedKeys: [],
      cacheCount: 0,
      cacheBytes: 0,
      downloadsBytes: 0,
    });
    await renderSetting();
    const button = container.querySelector<HTMLButtonElement>(
      "#settings-music-cache",
    );
    expect(button?.disabled).toBe(true);
    expect(container.textContent).toContain("暂无缓存");
  });

  it("有缓存时展示占用并在二次确认后仅清理音乐缓存", async () => {
    ipcMocks.musicDownloads.mockResolvedValue({
      downloads: [],
      cachedKeys: ["bilibili:BV1xx411c7mD:1"],
      cacheCount: 1,
      cacheBytes: 2 * 1024 * 1024,
      downloadsBytes: 5 * 1024 * 1024,
    });
    ipcMocks.appDataClear.mockResolvedValue({
      module: "musicCache",
      recordsDeleted: 1,
      bytesFreed: 2 * 1024 * 1024,
      usageError: null,
      preserved: [],
    });

    await renderSetting();
    const button = container.querySelector<HTMLButtonElement>(
      "#settings-music-cache",
    );
    expect(button?.disabled).toBe(false);
    expect(container.textContent).toContain("1 首");

    await act(async () => {
      button?.click();
    });
    expect(document.body.textContent).toContain("不影响已下载歌曲");

    const confirmBtn = Array.from(
      document.body.querySelectorAll("button"),
    ).find((item) => item.textContent?.includes("确认清理"));
    await act(async () => {
      confirmBtn?.click();
    });
    expect(ipcMocks.appDataClear).toHaveBeenCalledWith("musicCache");
  });
});
