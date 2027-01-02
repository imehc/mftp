// @vitest-environment happy-dom

import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useVirtualScrollMargin } from "./use-virtual-scroll-margin";

function Harness({
  enabled = true,
  inset = 80,
}: {
  enabled?: boolean;
  inset?: number;
}) {
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const { ref, margin } = useVirtualScrollMargin(scroller, enabled, inset);
  return (
    <div ref={setScroller} data-viewport="">
      <div ref={ref} data-records="" />
      <output data-margin={margin} />
    </div>
  );
}

describe("虚拟列表在固定栏与异步卡片后的定位", () => {
  let host: HTMLDivElement;
  let root: Root;
  let prefix: number;
  let resize: () => void;
  let disconnect: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    prefix = 80;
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
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      function (this: HTMLElement) {
        const scrollTop = this.parentElement?.scrollTop ?? 0;
        return new DOMRect(
          0,
          this.hasAttribute("data-records") ? 20 + prefix - scrollTop : 20,
          600,
          400,
        );
      },
    );
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function margin() {
    return Number(host.querySelector("output")?.getAttribute("data-margin"));
  }

  it("已滚动时仍按内容起点计量，固定栏变高后更新留白", async () => {
    await act(async () => root.render(<Harness />));
    expect(margin()).toBe(80);
    host.querySelector<HTMLElement>("[data-viewport]")!.scrollTop = 300;
    await act(async () => resize());
    expect(margin()).toBe(80);
    prefix = 120;
    await act(async () => root.render(<Harness inset={120} />));
    expect(margin()).toBe(120);
  });

  it("异步任务卡插入与移除后更新列表起点", async () => {
    await act(async () => root.render(<Harness />));
    const viewport = host.querySelector("[data-viewport]")!;
    const card = document.createElement("section");
    prefix = 240;
    await act(async () => {
      viewport.prepend(card);
    });
    expect(margin()).toBe(240);
    prefix = 80;
    await act(async () => {
      card.remove();
    });
    expect(margin()).toBe(80);
  });

  it("分栏隐藏时不把滚动偏移误作内容留白", async () => {
    await act(async () => root.render(<Harness />));
    const viewport = host.querySelector<HTMLElement>("[data-viewport]")!;
    viewport.scrollTop = 500;
    const bounds = vi
      .spyOn(viewport, "getBoundingClientRect")
      .mockReturnValue(new DOMRect());
    await act(async () => resize());
    expect(margin()).toBe(80);
    bounds.mockRestore();
    await act(async () => resize());
    expect(margin()).toBe(80);
  });

  it("退出液态时停止观察并清零，重新启用时读取最新布局", async () => {
    await act(async () => root.render(<Harness />));
    await act(async () => root.render(<Harness enabled={false} />));
    expect(disconnect).toHaveBeenCalled();
    expect(margin()).toBe(0);
    const calls = disconnect.mock.calls.length;
    prefix = 160;
    await act(async () => {
      host
        .querySelector("[data-viewport]")!
        .prepend(document.createElement("section"));
    });
    expect(disconnect.mock.calls).toHaveLength(calls);
    await act(async () => root.render(<Harness />));
    expect(margin()).toBe(160);
  });
});
