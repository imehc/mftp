// @vitest-environment happy-dom

import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { MusicTrack } from "~/bindings";
import { messages as zhMessages } from "~/locales/zh-CN/messages";

import PartsDialog from "../library/PartsDialog";
import PlaylistPickerDialog from "../library/PlaylistPickerDialog";

const mocks = vi.hoisted(() => ({
  desktop: true,
  musicLibrary: vi.fn(),
  musicParts: vi.fn(),
  musicLibraryUpdate: vi.fn(),
}));

vi.mock("~/lib/use-desktop-layout", () => ({
  useDesktopLayout: () => mocks.desktop,
}));

vi.mock("~/lib/ipc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("~/lib/ipc")>();
  return {
    ...actual,
    musicLibrary: mocks.musicLibrary,
    musicParts: mocks.musicParts,
    musicLibraryUpdate: mocks.musicLibraryUpdate,
  };
});

const track: MusicTrack = {
  source: "bilibili",
  videoId: "BV1xx411c7mD",
  partId: "101",
  title: "测试歌曲",
  creator: "测试作者",
  artworkUrl: "",
  durationSeconds: 185,
  page: 1,
};

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  mocks.desktop = true;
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

async function renderWithProviders(node: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, networkMode: "always" } },
  });
  await act(async () => {
    root.render(
      <I18nProvider i18n={i18n}>
        <QueryClientProvider client={client}>{node}</QueryClientProvider>
      </I18nProvider>,
    );
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe("音乐分集与歌单选择弹窗", () => {
  it("桌面端查看分集弹窗不出现多余返回按钮，并展示分集信息", async () => {
    mocks.desktop = true;
    mocks.musicParts.mockResolvedValue([track]);
    await renderWithProviders(
      <PartsDialog
        open
        onOpenChange={() => {}}
        track={track}
        displayTitle="测试歌曲"
      />,
    );
    expect(document.body.textContent).toContain("查看分集");
    expect(document.body.textContent).toContain("该视频仅包含 1 个分集");
    expect(document.body.querySelector('[aria-label="返回"]')).toBeNull();
    expect(document.body.textContent).not.toContain("返回");
  });

  it("移动端下钻查看分集在标题栏提供返回图标按钮", async () => {
    mocks.desktop = false;
    mocks.musicParts.mockResolvedValue([track]);
    const onBack = vi.fn();
    await renderWithProviders(
      <PartsDialog
        open
        onOpenChange={() => {}}
        track={track}
        displayTitle="测试歌曲"
        onBack={onBack}
      />,
    );
    const back =
      document.body.querySelector<HTMLButtonElement>('[aria-label="返回"]');
    expect(back).not.toBeNull();
    await act(async () => back?.click());
    expect(onBack).toHaveBeenCalledOnce();
  });

  it("无歌单时展示正确空态与新建歌单入口，不误用音乐为空文案", async () => {
    mocks.desktop = true;
    mocks.musicLibrary.mockResolvedValue({
      favorites: [],
      playlists: [],
      history: [],
    });
    await renderWithProviders(
      <PlaylistPickerDialog open onOpenChange={() => {}} tracks={[track]} />,
    );
    expect(document.body.textContent).toContain("还没有歌单");
    expect(document.body.textContent).toContain("新建歌单");
    expect(document.body.textContent).not.toContain("这里还没有音乐");
  });
});
