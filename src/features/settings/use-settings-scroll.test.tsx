// @vitest-environment happy-dom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useSettingsScroll } from "./use-settings-scroll";

function Harness({ enabled = true }: { enabled?: boolean }) {
  const ref = useSettingsScroll(enabled);
  return (
    <main data-settings-scroll-shell="">
      <header data-slot="tool-page-header" />
      <div ref={ref} data-settings-scroll-area="">
        <div data-settings-scroll-tabs="" />
        <div data-settings-scroll-content="">
          <div>
            <div />
          </div>
        </div>
        <footer data-settings-scroll-footer="" />
      </div>
    </main>
  );
}

describe("设置页滚动材质的连续边缘与生命周期", () => {
  let host: HTMLDivElement;
  let reactRoot: Root;
  let resize: () => void;
  let disconnect: ReturnType<typeof vi.fn>;
  let area: HTMLElement;
  let shell: HTMLElement;
  let scroller: HTMLElement;
  let contentHeight: number;
  let headerHeight: number;
  let tabsHeight: number;

  beforeEach(async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    disconnect = vi.fn();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          resize = callback;
        }
        observe() {}
        disconnect = disconnect;
      },
    );
    document.documentElement.style.fontSize = "16px";
    host = document.createElement("div");
    document.body.append(host);
    reactRoot = createRoot(host);
    await act(async () => reactRoot.render(<Harness />));
    shell = host.querySelector("main")!;
    area = host.querySelector("[data-settings-scroll-area]")!;
    scroller = host.querySelector("[data-settings-scroll-content] > div")!;
    contentHeight = 900;
    headerHeight = 44;
    tabsHeight = 53;
    Object.defineProperties(scroller, {
      clientHeight: { configurable: true, value: 500 },
      scrollHeight: { configurable: true, get: () => contentHeight },
    });
    vi.spyOn(area, "getBoundingClientRect").mockImplementation(
      () => new DOMRect(0, 20, 600, 500),
    );
    vi.spyOn(
      shell.querySelector("header")!,
      "getBoundingClientRect",
    ).mockImplementation(() => new DOMRect(0, 20, 600, headerHeight));
    vi.spyOn(
      area.querySelector("[data-settings-scroll-tabs]")!,
      "getBoundingClientRect",
    ).mockImplementation(
      () => new DOMRect(0, 20 + headerHeight, 600, tabsHeight),
    );
    vi.spyOn(
      area.querySelector("footer")!,
      "getBoundingClientRect",
    ).mockReturnValue(new DOMRect(0, 467, 600, 53));
    await act(async () => resize());
  });

  afterEach(async () => {
    await act(async () => reactRoot.unmount());
    host.remove();
    document.documentElement.style.removeProperty("font-size");
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function scrollTo(top: number) {
    scroller.scrollTop = top;
    scroller.dispatchEvent(new Event("scroll"));
  }

  function strength(edge: "top" | "bottom") {
    return Number(
      area.style.getPropertyValue(`--settings-scroll-${edge}-strength`),
    );
  }

  it("在边界附近逐渐融合，滚动一像素不会突然盖上完整模糊层", () => {
    expect(strength("top")).toBe(0);
    expect(strength("bottom")).toBe(1);
    scrollTo(1);
    expect(strength("top")).toBeGreaterThan(0);
    expect(strength("top")).toBeLessThan(0.1);
    scrollTo(16);
    expect(strength("top")).toBeCloseTo(0.5);
    scrollTo(399);
    expect(strength("bottom")).toBeGreaterThan(0);
    expect(strength("bottom")).toBeLessThan(0.1);
    scrollTo(400);
    expect(strength("bottom")).toBe(0);
    scrollTo(-20);
    expect(strength("top")).toBe(0);
  });

  it("标题变高和正文变短后更新边界，退出材质时移除监听与样式", async () => {
    expect(area.style.getPropertyValue("--settings-scroll-top-inset")).toBe(
      "97px",
    );
    headerHeight = 64;
    contentHeight = 500;
    await act(async () => resize());
    expect(
      shell.style.getPropertyValue("--settings-scroll-header-height"),
    ).toBe("64px");
    expect(area.style.getPropertyValue("--settings-scroll-top-inset")).toBe(
      "117px",
    );
    expect(strength("bottom")).toBe(0);
    expect(shell.hasAttribute("data-settings-scroll-active")).toBe(true);

    await act(async () => reactRoot.render(<Harness enabled={false} />));
    expect(disconnect).toHaveBeenCalledOnce();
    expect(shell.hasAttribute("data-settings-scroll-active")).toBe(false);
    expect(shell.style.length).toBe(0);
    expect(area.style.length).toBe(0);
    scrollTo(100);
    expect(area.style.length).toBe(0);
  });

  it("没有固定顶部时不渐隐，标题或页签恢复后按实际高度启用", async () => {
    headerHeight = 0;
    tabsHeight = 0;
    await act(async () => resize());
    scrollTo(100);
    expect(strength("top")).toBe(0);
    expect(strength("bottom")).toBe(1);

    tabsHeight = 53;
    await act(async () => resize());
    expect(strength("top")).toBe(1);

    tabsHeight = 0;
    headerHeight = 44;
    await act(async () => resize());
    expect(strength("top")).toBe(1);

    headerHeight = 0;
    await act(async () => resize());
    expect(strength("top")).toBe(0);
    scrollTo(200);
    expect(strength("top")).toBe(0);
  });

  it("页签延后替换正文时监听新滚动节点并解除旧节点", async () => {
    const previous = scroller;
    const next = previous.cloneNode(true) as HTMLElement;
    Object.defineProperties(next, {
      clientHeight: { configurable: true, value: 500 },
      scrollHeight: { configurable: true, value: 900 },
    });
    await act(async () => previous.replaceWith(next));
    scroller = next;
    scrollTo(16);
    expect(strength("top")).toBeCloseTo(0.5);
    previous.scrollTop = 100;
    previous.dispatchEvent(new Event("scroll"));
    expect(strength("top")).toBeCloseTo(0.5);
    await act(async () => reactRoot.render(<Harness enabled={false} />));
    scrollTo(100);
    expect(area.style.length).toBe(0);
  });
});
