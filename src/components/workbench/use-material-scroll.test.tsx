// @vitest-environment happy-dom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

import { useMaterialScroll } from "./use-material-scroll";

function Pane() {
  const { ref } = useMaterialScroll(true, {
    namespace: "pane",
    shellSelector: "[data-pane]",
    scrollerSelector: "[data-scroll]",
    topSelector: "[data-fixed]",
  });
  return (
    <section ref={ref} data-pane="">
      <header data-fixed="" />
      <div data-scroll="" />
    </section>
  );
}

describe("保活分栏的材质滚动测量", () => {
  it("隐藏时保留有效留白，重新可见时测量新高度，卸载后清理", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

    let resize = () => {};

    let hidden = false;
    let inset = 80;
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          resize = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      function (this: HTMLElement) {
        return new DOMRect(
          0,
          0,
          600,
          hidden ? 0 : this.hasAttribute("data-fixed") ? inset : 500,
        );
      },
    );
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    try {
      await act(async () => root.render(<Pane />));
      const pane = host.querySelector<HTMLElement>("section")!;
      expect(pane.style.getPropertyValue("--pane-top-inset")).toBe("80px");
      hidden = true;
      await act(async () => resize());
      expect(pane.style.getPropertyValue("--pane-top-inset")).toBe("80px");
      hidden = false;
      inset = 120;
      await act(async () => resize());
      expect(pane.style.getPropertyValue("--pane-top-inset")).toBe("120px");
      await act(async () => root.unmount());
      expect(pane.style.length).toBe(0);
      expect(pane.hasAttribute("data-pane-active")).toBe(false);
    } finally {
      host.remove();
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    }
  });
});
