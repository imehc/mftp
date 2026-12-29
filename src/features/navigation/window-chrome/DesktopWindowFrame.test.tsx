// @vitest-environment happy-dom
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useSettingsStore } from "~/store/settings";

import { DesktopWindowFrame } from "./DesktopWindowFrame";

const native = vi.hoisted(() => ({
  platform: vi.fn(),
  wide: vi.fn(),
  fullscreen: vi.fn(),
  maximized: vi.fn(),
  action: vi.fn(),
}));

vi.mock("~/lib/use-desktop-layout", () => ({ useDesktopLayout: native.wide }));
vi.mock("./desktop-window", () => ({
  desktopWindowPlatform: native.platform,
  observeWindowFullscreen: native.fullscreen,
  observeWindowMaximized: native.maximized,
  runWindowAction: native.action,
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  i18n.loadAndActivate({ locale: "zh-CN", messages: {} });
  native.wide.mockReturnValue(true);
  native.platform.mockReturnValue("macos");
  native.fullscreen.mockReturnValue(vi.fn());
  native.maximized.mockReturnValue(vi.fn());
  useSettingsStore.setState({ navCollapsed: true, material: "standard" });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

async function render() {
  await act(async () => {
    root.render(
      <I18nProvider i18n={i18n}>
        <DesktopWindowFrame hasNavigation>
          <h1>测试页面</h1>
        </DesktopWindowFrame>
      </I18nProvider>,
    );
  });
}

describe("桌面顶部与导航协调", () => {
  it("macOS 全屏阶段更新位置且不重挂页面，并在卸载后释放监听", async () => {
    let changed!: (fullscreen: boolean) => void;
    const dispose = vi.fn();
    native.fullscreen.mockImplementation(
      (receive: (value: boolean) => void) => {
        changed = receive;
        return dispose;
      },
    );
    await render();
    const shell = container.querySelector(".app-shell")!;
    const page = container.querySelector("h1");
    const button = container.querySelector('[data-slot="sidebar-toggle"]');
    await act(async () => changed(true));
    expect(shell.hasAttribute("data-window-fullscreen")).toBe(true);
    await act(async () => changed(false));
    expect(shell.hasAttribute("data-window-fullscreen")).toBe(false);
    expect(container.querySelector("h1")).toBe(page);
    expect(container.querySelector('[data-slot="sidebar-toggle"]')).toBe(
      button,
    );
    expect(native.maximized).not.toHaveBeenCalled();
    await act(async () => root.unmount());
    expect(dispose).toHaveBeenCalledOnce();
  });

  it.each(["windows", "linux"])(
    "%s 固定保留左侧折叠入口和右侧窗口控制，不监听 macOS 全屏",
    async (platform) => {
      native.platform.mockReturnValue(platform);
      await render();
      expect(
        container
          .querySelector(".app-shell")
          ?.getAttribute("data-window-chrome"),
      ).toBe(platform);
      const toggle = container.querySelector<HTMLButtonElement>(
        '[data-slot="sidebar-toggle"]',
      )!;
      expect(toggle.getAttribute("aria-expanded")).toBe("false");
      await act(async () => toggle.click());
      expect(
        container
          .querySelector(".app-shell")
          ?.getAttribute("data-window-sidebar"),
      ).toBe("expanded");
      const buttons = container.querySelectorAll<HTMLButtonElement>(
        '[data-slot="window-controls"] button',
      );
      expect(buttons).toHaveLength(3);
      await act(async () => buttons[2].click());
      expect(native.action).toHaveBeenCalledWith("close");
      expect(native.fullscreen).not.toHaveBeenCalled();
    },
  );

  it("侧栏因窄窗口隐藏时仍保留桌面窗口控制", async () => {
    native.platform.mockReturnValue("linux");
    native.wide.mockReturnValue(false);
    await render();
    expect(
      container.querySelector('[data-slot="window-sidebar-toggle"]'),
    ).toBeNull();
    expect(
      container.querySelector('[data-slot="window-controls"]'),
    ).not.toBeNull();
  });

  it("普通浏览器没有桌面控制或原生订阅", async () => {
    native.platform.mockReturnValue(null);
    await render();
    expect(container.querySelector("[data-window-chrome]")).toBeNull();
    expect(container.querySelector('[data-slot="window-controls"]')).toBeNull();
    expect(native.fullscreen).not.toHaveBeenCalled();
    expect(native.maximized).not.toHaveBeenCalled();
  });
});
