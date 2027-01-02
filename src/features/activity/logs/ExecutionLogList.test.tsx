// @vitest-environment happy-dom

import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DiagnosticOperation } from "~/bindings";
import { messages } from "~/locales/zh-CN/messages";

import { useActivityViewStore } from "../activity-view-store";
import { createHistoryController, summary } from "./__fixtures__/history";

vi.mock("@tanstack/react-virtual", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@tanstack/react-virtual")>();
  return {
    ...actual,
    useVirtualizer: (options: Parameters<typeof actual.useVirtualizer>[0]) =>
      actual.useVirtualizer({
        ...options,
        initialRect: { width: 1024, height: 600 },
        observeElementRect: (_instance, callback) => {
          callback({ width: 1024, height: 600 });
          return () => {};
        },
      }),
  };
});

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, ...props }: { children: React.ReactNode }) => (
    <a {...props}>{children}</a>
  ),
}));

import ExecutionLogList from "./ExecutionLogList";
import type { ExecutionLogs } from "./use-execution-logs";

function operation(
  id: string,
  target: string,
  startedAt: number,
  status: DiagnosticOperation["status"] = "passed",
) {
  return {
    id,
    source: "ssh",
    action: "connect",
    target,
    correlationId: null,
    trace: null,
    progress: null,
    discardedDetails: 0,
    metadataTruncated: false,
    redacted: false,
    startedAt,
    elapsedMs: 0,
    status,
    phase: "finished",
    details: [],
    error: null,
  } satisfies DiagnosticOperation;
}

const older = operation("older", "older@192.0.2.10:22", 1);
const newer = operation("newer", "newer@192.0.2.10:22", 2);
const failed = operation("failed", "failed@192.0.2.10:22", 3, "failed");
const logs = {
  operations: [older, newer, failed],
  discarded: 0,
  error: null,
  loading: false,
  readProgress: null,
  clear: async () => {},
  recordFailure: () => {},
  refresh: () => undefined,
} satisfies ExecutionLogs;

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  i18n.load("zh-CN", messages);
  i18n.activate("zh-CN");
  useActivityViewStore.setState({
    filter: "all",
    query: "",
    source: "all",
    range: "all",
    following: true,
    scrollTop: 0,
    scrollAnchor: null,
    focusedOperation: null,
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function render() {
  await act(async () =>
    root.render(
      <I18nProvider i18n={i18n}>
        <ExecutionLogList
          logs={logs}
          history={createHistoryController({
            logs: [{ ...summary, operationId: "older" }],
          })}
        />
      </I18nProvider>,
    ),
  );
}

describe("统一日志列表顺序", () => {
  it("恢复逻辑锚点时计入完整虚拟项，不累加卡片内部留白", async () => {
    let frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      frames.push(callback);
      return frames.length;
    });
    vi.stubGlobal("cancelAnimationFrame", () => {});
    useActivityViewStore.setState({
      following: false,
      scrollTop: 8,
      scrollAnchor: { id: "operation:failed", offset: 8 },
    });
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      function (this: HTMLElement) {
        if (this.hasAttribute("data-operation")) {
          const item = this.parentElement!.getBoundingClientRect();
          return new DOMRect(0, item.top + 5, 1024, 100);
        }
        if (this.hasAttribute("data-activity-record-item")) {
          const viewport = container.querySelector<HTMLElement>(
            "[data-activity-scroller]",
          );
          const translation = Number(
            this.style.transform.match(/translateY\(([-.\d]+)px\)/)?.[1] ?? 0,
          );
          return new DOMRect(
            0,
            translation - (viewport?.scrollTop ?? 0),
            1024,
            110,
          );
        }
        return new DOMRect(0, 0, 1024, 600);
      },
    );
    await render();
    for (let i = 0; i < 6; i++) {
      await act(async () => {
        const callbacks = frames;
        frames = [];
        for (const callback of callbacks) callback(0);
      });
    }
    expect(container.querySelector("[data-activity-scroller]")?.scrollTop).toBe(
      8,
    );
    expect(useActivityViewStore.getState().scrollAnchor).toEqual({
      id: "operation:failed",
      offset: 8,
    });
  });

  it("倒序展示，最新记录排在最上", async () => {
    await render();
    const rows = Array.from(container.querySelectorAll("[data-log-row]"));
    expect(rows).toHaveLength(3);
    expect(rows[0].textContent).toContain(failed.target);
    expect(rows[1].textContent).toContain(newer.target);
    expect(rows[2].textContent).toContain(older.target);
  });

  it("筛选失败记录后仍保持倒序", async () => {
    useActivityViewStore.setState({ filter: "failed" });
    await render();
    const rows = Array.from(container.querySelectorAll("[data-log-row]"));
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain(failed.target);
  });

  it("首次加载且存在读取进度时在加载态描述展示文件计数", async () => {
    await act(async () =>
      root.render(
        <I18nProvider i18n={i18n}>
          <ExecutionLogList
            logs={{
              ...logs,
              operations: [],
              loading: true,
              readProgress: { processedFiles: 3, totalFiles: 10 },
            }}
            history={createHistoryController({ logs: [], loading: true })}
          />
        </I18nProvider>,
      ),
    );
    expect(container.textContent).toContain("加载中…");
    expect(container.textContent).toContain("已读取 3 / 10 个文件");
  });
});
