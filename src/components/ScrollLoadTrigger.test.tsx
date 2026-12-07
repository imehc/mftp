// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import ScrollLoadTrigger from "./ScrollLoadTrigger";

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const observers: {
  emit(visible: boolean): void;
  disconnect: ReturnType<typeof vi.fn>;
  options?: IntersectionObserverInit;
}[] = [];

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  observers.length = 0;
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe = vi.fn();
      disconnect = vi.fn();

      constructor(
        callback: IntersectionObserverCallback,
        options?: IntersectionObserverInit,
      ) {
        observers.push({
          emit: (visible) =>
            callback(
              [{ isIntersecting: visible } as IntersectionObserverEntry],
              this as unknown as IntersectionObserver,
            ),
          disconnect: this.disconnect,
          options,
        });
      }
    },
  );
  host = document.createElement("div");
  host.style.overflowY = "auto";
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

it("在所属滚动区触底才加载，同一游标重复通知只加载一次", async () => {
  const load = vi.fn();
  await act(async () =>
    root.render(<ScrollLoadTrigger enabled cursor={20} onLoadMore={load} />),
  );
  expect(observers[0].options?.root).toBe(host);
  await act(async () => observers[0].emit(false));
  expect(load).not.toHaveBeenCalled();
  await act(async () => {
    observers[0].emit(true);
    observers[0].emit(true);
  });
  expect(load).toHaveBeenCalledTimes(1);
  await act(async () =>
    root.render(<ScrollLoadTrigger enabled cursor={40} onLoadMore={load} />),
  );
  await act(async () => observers.at(-1)!.emit(true));
  expect(load).toHaveBeenCalledTimes(2);
});

it("禁用后断开观察并忽略迟到通知，恢复后可以继续加载", async () => {
  const load = vi.fn();
  await act(async () =>
    root.render(<ScrollLoadTrigger enabled cursor={20} onLoadMore={load} />),
  );
  await act(async () =>
    root.render(
      <ScrollLoadTrigger enabled={false} cursor={20} onLoadMore={load} />,
    ),
  );
  expect(observers[0].disconnect).toHaveBeenCalledTimes(1);
  await act(async () => observers[0].emit(true));
  expect(load).not.toHaveBeenCalled();
  await act(async () =>
    root.render(<ScrollLoadTrigger enabled cursor={20} onLoadMore={load} />),
  );
  await act(async () => observers.at(-1)!.emit(true));
  expect(load).toHaveBeenCalledTimes(1);
});
