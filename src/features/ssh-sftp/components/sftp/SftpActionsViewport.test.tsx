// @vitest-environment happy-dom

import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { useSettingsStore } from "~/store/settings";

import {
  SftpActionsViewport,
  useSftpActionsVisibility,
} from "./SftpActionsViewport";

function Actions({ hide }: { hide: () => void }) {
  const { ref, visible } = useSftpActionsVisibility(hide);
  return <div ref={ref}>{visible ? <button>更多</button> : null}</div>;
}

function Files({ hide }: { hide: () => void }) {
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  return (
    <main data-ssh-workspace="">
      <div data-ssh-session-bar="" />
      <section data-ssh-sftp="">
        <div ref={setScroller} data-ssh-pane-scroller="">
          <SftpActionsViewport scroller={scroller} topInset={107}>
            <Actions hide={hide} />
          </SftpActionsViewport>
        </div>
        <footer data-ssh-pane-footer="" />
      </section>
    </main>
  );
}

it("固定栏遮挡时卸载行操作并关闭菜单，恢复会话后重测，切换材质后清理", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

  let resize = () => {};

  let hidden = false;
  let sessionHeight = 73;
  let rootMargin: string | undefined;

  let report = (_ratio: number) => {};

  const hide = vi.fn();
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
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(
        private callback: (
          entries: Partial<IntersectionObserverEntry>[],
        ) => void,
        options: IntersectionObserverInit,
      ) {
        rootMargin = options.rootMargin;
      }
      observe(target: Element) {
        report = (ratio) =>
          this.callback([
            { target, isIntersecting: ratio > 0, intersectionRatio: ratio },
          ]);
      }
      disconnect() {}
    },
  );
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    function (this: HTMLElement) {
      if (hidden) return new DOMRect();
      if (this.tagName === "FOOTER") return new DOMRect(0, 732, 800, 28);
      const top = this.tagName === "SECTION" ? sessionHeight : 0;
      return new DOMRect(0, top, 800, 760 - top);
    },
  );
  const host = document.createElement("div");
  const root = createRoot(host);
  const { material, setMaterial } = useSettingsStore.getState();
  try {
    setMaterial("liquid");
    await act(async () => root.render(<Files hide={hide} />));
    const pane = host.querySelector("section")!;
    expect(rootMargin).toBe("-180px 0px -28px 0px");
    await act(async () => report(1));
    expect(host.querySelector("button")).not.toBeNull();
    await act(async () => report(0.9));
    expect(host.querySelector("button")).toBeNull();
    expect(hide).toHaveBeenCalledTimes(1);
    const stale = report;
    hidden = true;
    await act(async () => resize());
    expect(pane.hasAttribute("data-ssh-sftp-window-scroll-active")).toBe(false);
    expect(pane.style.getPropertyValue("--ssh-sftp-window-inset")).toBe("73px");
    hidden = false;
    sessionHeight = 91;
    await act(async () => resize());
    expect(rootMargin).toBe("-198px 0px -28px 0px");
    await act(async () => stale(1));
    expect(host.querySelector("button")).toBeNull();
    await act(async () => report(1));
    expect(host.querySelector("button")).not.toBeNull();
    await act(async () => setMaterial("standard"));
    expect(pane.style.getPropertyValue("--ssh-sftp-window-inset")).toBe("");
    expect(pane.hasAttribute("data-ssh-sftp-window-scroll-active")).toBe(false);
    await act(async () => report(0));
    expect(host.querySelector("button")).not.toBeNull();
    expect(hide).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => root.unmount());
    setMaterial(material);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});
