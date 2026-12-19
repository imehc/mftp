// @vitest-environment happy-dom

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { observeRootFontSize, useVirtualizerFontSize } from "./root-font-size";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("根字号变化重新测量，相同尺寸不重复通知并释放探针", () => {
  let height = 16;
  let notify!: () => void;
  const remove = vi.fn(),
    disconnect = vi.fn();
  const probe = {
    setAttribute: vi.fn(),
    style: { cssText: "" },
    getBoundingClientRect: () => ({ height }),
    remove,
  };
  vi.stubGlobal("document", {
    createElement: () => probe,
    body: { appendChild: vi.fn() },
  });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        notify = callback;
      }
      observe() {}
      disconnect = disconnect;
    },
  );
  const changed = vi.fn();
  const stop = observeRootFontSize(changed);
  expect(changed).toHaveBeenLastCalledWith(16);
  notify();
  expect(changed).toHaveBeenCalledTimes(1);
  height = 20;
  notify();
  expect(changed).toHaveBeenLastCalledWith(20);
  stop();
  expect(disconnect).toHaveBeenCalledOnce();
  expect(remove).toHaveBeenCalledOnce();
});

it("虚拟列表根字号监听首次挂载不清空行高缓存，仅在字号变化时重新测量", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  let height = 16;
  let notify!: () => void;
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    () => ({ height }) as DOMRect,
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        notify = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  const measure = vi.fn();
  const virtualizer = { measure };

  function Probe() {
    useVirtualizerFontSize(virtualizer);
    return null;
  }

  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(createElement(Probe));
  });
  expect(measure).not.toHaveBeenCalled();

  notify();
  expect(measure).not.toHaveBeenCalled();

  height = 20;
  notify();
  expect(measure).toHaveBeenCalledTimes(1);

  await act(async () => root.unmount());
  container.remove();
});
