// @vitest-environment happy-dom

import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { MotionProvider } from "~/components/motion";
import { LiquidPageScope } from "~/components/workbench/LiquidPageScope";
import { isDesktopPlatform } from "~/lib/platform";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import { useSettingsStore } from "~/store/settings";

import { CompressModeTabs } from "./components/CompressModeTabs";
import { CompressQualityField } from "./components/CompressQualityField";
import { MediaPresets } from "./components/MediaPresets";
import { MediaLiquid } from "./media-liquid";
import { MediaPage } from "./MediaMaterial";

vi.mock("~/features/activity/ActivityEntry", () => ({ default: () => null }));
vi.mock("~/features/navigation/BackLink", () => ({ BackLink: "a" }));
vi.mock("~/lib/platform", () => ({ isDesktopPlatform: vi.fn() }));
vi.mock("~/lib/use-desktop-layout", () => ({ useDesktopLayout: vi.fn() }));
vi.mock(import("~/components/liquid-glass/preload"), async (original) => ({
  ...(await original()),
  preloadLiquidMaterial: async () => false,
  warmLiquidMaterial: vi.fn(),
  loadLiquidLens: async () => ({ default: () => <></> }),
  loadLiquidSurface: async () => ({ default: () => <></> }),
}));

let root: Root;
let host: HTMLDivElement;
const change = vi.fn();

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  i18n.loadAndActivate({ locale: "zh-CN", messages: {} });
  vi.mocked(isDesktopPlatform).mockReturnValue(true);
  vi.mocked(useDesktopLayout).mockReturnValue(true);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  useSettingsStore.setState({ material: "standard" });
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

async function render(material: "standard" | "frosted" | "liquid", value = 70) {
  await act(async () => {
    useSettingsStore.setState({ material });
    root.render(
      <I18nProvider i18n={i18n}>
        <MotionProvider>
          <LiquidPageScope>
            <MediaPage
              tabs={<CompressModeTabs value="image" onChange={vi.fn()} />}
            >
              <div data-material-paint-region="" id="media-panel-image">
                <input type="file" />
                <CompressQualityField
                  value={value}
                  min={1}
                  max={100}
                  step={1}
                  ariaLabel="压缩质量"
                  onChange={change}
                />
                <MediaPresets
                  ariaLabel="压缩程度"
                  presets={[
                    { label: "均衡", value: 80 },
                    { label: "高清", value: 90 },
                  ]}
                  value={value}
                  onChange={change}
                />
              </div>
            </MediaPage>
          </LiquidPageScope>
        </MotionProvider>
      </I18nProvider>,
    );
  });
  expect(host.querySelectorAll("h1")).toHaveLength(1);
  expect(host.querySelectorAll('[role="tablist"]')).toHaveLength(1);
  expect(host.querySelectorAll("#media-tab-image")).toHaveLength(1);
}

it("桌面液态降级时仍保留全宽单行模式栏，往返切换材质不重建文件输入", async () => {
  await render("standard");
  const input = host.querySelector("input")!;
  const files = new DataTransfer();
  files.items.add(new File(["demo"], "demo.jpg"));
  input.files = files.files;
  for (const material of ["liquid", "frosted", "liquid", "standard"] as const) {
    await render(material);
    const liquid = material === "liquid";
    expect(!!host.querySelector("header")).toBe(!liquid);
    expect(
      !!host.querySelector(
        "[data-media-toolbar][data-window-toolbar][data-material-paint-region]",
      ),
    ).toBe(liquid);
    expect(!!host.querySelector(".app-page-width")).toBe(!liquid);
    expect(!!host.querySelector('[data-material-first-paint="fallback"]')).toBe(
      liquid,
    );
    expect(host.querySelector("input")).toBe(input);
    expect(input.files?.[0]?.name).toBe("demo.jpg");
  }
});

it("无侧栏时保留返回与标题，移动平台不启用桌面材质布局", async () => {
  vi.mocked(useDesktopLayout).mockReturnValue(false);
  await render("liquid");
  expect(host.querySelector("header h1")?.textContent).toBe("媒体处理");
  expect(host.querySelector('header a[aria-label="返回首页"]')).not.toBeNull();
  expect(host.querySelector("[data-window-toolbar]")).toBeNull();
  vi.mocked(isDesktopPlatform).mockReturnValue(false);
  await render("liquid");
  expect(host.querySelector("[data-media-page]")).toBeNull();
  expect(host.querySelector(".app-page-width")).not.toBeNull();
});

it("自定义数值不误选预设，重复点击选中项不清空数值", async () => {
  await render("liquid");
  expect(host.querySelector('[role="radio"][aria-checked="true"]')).toBeNull();
  const preset = host.querySelector<HTMLButtonElement>('[role="radio"]')!;
  await act(async () => preset.click());
  expect(change).toHaveBeenCalledWith(80);
  await render("liquid", 80);
  expect(preset.getAttribute("aria-checked")).toBe("true");
  await act(async () => preset.click());
  expect(change).toHaveBeenCalledTimes(1);
});

it("压缩滑块受所属桌面液态页约束且保留原值与标签语义", async () => {
  for (const desktop of [true, false]) {
    vi.mocked(isDesktopPlatform).mockReturnValue(desktop);
    for (const material of ["standard", "liquid", "frosted"] as const) {
      await render(material, 63);
      const slider = host.querySelector('[data-slot="slider"]')!;
      expect(slider.getAttribute("data-material-slider")).toBe(
        desktop && material === "liquid" ? "glass" : null,
      );
      const thumb = slider.querySelector('[role="slider"]')!;
      expect(thumb.getAttribute("aria-valuenow")).toBe("63");
      expect(thumb.getAttribute("aria-label")).toBe("压缩质量");
    }
  }
  await act(async () => {
    useSettingsStore.setState({ material: "liquid" });
    root.render(
      <I18nProvider i18n={i18n}>
        <MediaLiquid value={true}>
          <CompressQualityField
            value={63}
            min={1}
            max={100}
            step={1}
            ariaLabel="压缩质量"
            onChange={change}
          />
        </MediaLiquid>
      </I18nProvider>,
    );
  });
  expect(
    host
      .querySelector('[data-slot="slider"]')
      ?.hasAttribute("data-material-slider"),
  ).toBe(false);
});
