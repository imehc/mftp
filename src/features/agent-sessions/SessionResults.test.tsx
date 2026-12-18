// @vitest-environment happy-dom

import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AgentSessionPage, AgentSessionSummary } from "~/bindings";

vi.mock("@tanstack/react-virtual", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@tanstack/react-virtual")>();
  return {
    ...actual,
    useVirtualizer: (options: Parameters<typeof actual.useVirtualizer>[0]) =>
      actual.useVirtualizer({
        ...options,
        initialRect: { width: 320, height: 600 },
        observeElementRect: (_instance, callback) => {
          callback({ width: 320, height: 600 });
          return () => {};
        },
      }),
  };
});

import { SessionResults } from "./SessionResults";

i18n.load("zh-CN", {});
i18n.activate("zh-CN");

function session(key: string): AgentSessionSummary {
  return {
    key,
    agent: "codex",
    sessionId: key,
    title: `会话 ${key}`,
    preview: "仍可阅读的正文片段",
    cwd: "/fixture",
    path: `/fixture/${key}`,
    updatedAt: 0,
    createdAt: null,
    messageCount: 1,
    revision: key,
    matchIndex: null,
    model: null,
    archived: false,
    contentAvailability: "full",
    actions: { archive: false, unarchive: false, delete: false },
  };
}

const page: AgentSessionPage = {
  generation: "fixture",
  items: [session("file"), session("database")],
  total: 2,
  nextOffset: null,
  complete: true,
  issues: [],
};

let root: Root;
let container: HTMLDivElement;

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
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("会话列表内联存储占用", () => {
  it("在原副信息行展示文件大小，共享数据库不虚构单个会话大小", async () => {
    await act(async () => {
      root.render(
        <I18nProvider i18n={i18n}>
          <SessionResults
            page={page}
            selected={null}
            busy={false}
            filtered={false}
            loadError={false}
            onSelect={vi.fn()}
            onLoadMore={vi.fn()}
            onClear={vi.fn()}
            sizes={
              new Map([
                ["file", 1024 * 1024],
                ["database", null],
              ])
            }
          />
        </I18nProvider>,
      );
    });
    const html = container.innerHTML;
    expect(html).toContain("1.0 MB");
    expect(html).toContain("无法独立计量");
    expect(html).toContain("共享存储无法独立计量");
    expect(html).toContain("仍可阅读的正文片段");
    expect(html).not.toContain("0 B");
    expect(html).toMatch(
      /data-slot="session-storage-size" class="[^"]*text-muted-foreground/,
    );
    expect(html).toContain('<span aria-hidden="true">·</span>');
  });
});

describe("会话列表虚拟行测量", () => {
  it("扫描完成后列表刷新仍保留已测行高，不回退到估算高度导致重叠", async () => {
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(
      function (this: HTMLElement) {
        return this.classList.contains("agent-session-row") ? 148 : 0;
      },
    );
    const previewPage: AgentSessionPage = {
      generation: "partial",
      items: [session("first"), session("second")],
      total: 2,
      nextOffset: null,
      complete: false,
      issues: [],
    };
    const finalPage: AgentSessionPage = {
      generation: "final",
      items: [session("first"), session("second"), session("third")],
      total: 3,
      nextOffset: null,
      complete: true,
      issues: [],
    };

    const renderPage = (current: AgentSessionPage, updating: boolean) => (
      <I18nProvider i18n={i18n}>
        <SessionResults
          updating={updating}
          page={current}
          selected={null}
          busy={false}
          filtered={false}
          loadError={false}
          onSelect={vi.fn()}
          onLoadMore={vi.fn()}
          onClear={vi.fn()}
        />
      </I18nProvider>
    );

    await act(async () => {
      root.render(renderPage(previewPage, true));
    });
    const previewRows = Array.from(
      container.querySelectorAll<HTMLButtonElement>("button.agent-session-row"),
    );
    expect(previewRows.map((row) => row.style.transform)).toEqual([
      "translateY(0px)",
      "translateY(148px)",
    ]);

    await act(async () => {
      root.render(renderPage(finalPage, false));
    });
    const finalRows = Array.from(
      container.querySelectorAll<HTMLButtonElement>("button.agent-session-row"),
    );
    expect(finalRows.map((row) => row.style.transform)).toEqual([
      "translateY(0px)",
      "translateY(148px)",
      "translateY(296px)",
    ]);

    const prependedPage: AgentSessionPage = {
      generation: "final-2",
      items: [session("newest"), session("first"), session("second")],
      total: 3,
      nextOffset: null,
      complete: true,
      issues: [],
    };
    await act(async () => {
      root.render(renderPage(prependedPage, false));
    });
    const prependedRows = Array.from(
      container.querySelectorAll<HTMLButtonElement>("button.agent-session-row"),
    );
    expect(prependedRows.map((row) => row.style.transform)).toEqual([
      "translateY(0px)",
      "translateY(148px)",
      "translateY(296px)",
    ]);
  });

  it("全文检索忙碌时复用状态槽和空态描述展示扫描计数", async () => {
    await act(async () => {
      root.render(
        <I18nProvider i18n={i18n}>
          <SessionResults
            page={page}
            selected={null}
            busy={true}
            searchProgress={{ scanned: 12, total: 40 }}
            filtered={true}
            loadError={false}
            onSelect={vi.fn()}
            onLoadMore={vi.fn()}
            onClear={vi.fn()}
          />
        </I18nProvider>,
      );
    });
    expect(container.querySelector('[role="status"]')?.textContent).toContain(
      "已扫描 12 / 40",
    );
    expect(container.textContent).toContain("会话 file");

    await act(async () => {
      root.render(
        <I18nProvider i18n={i18n}>
          <SessionResults
            page={null}
            selected={null}
            busy={true}
            searchProgress={{ scanned: 7, total: 30 }}
            filtered={true}
            loadError={false}
            onSelect={vi.fn()}
            onLoadMore={vi.fn()}
            onClear={vi.fn()}
          />
        </I18nProvider>,
      );
    });
    expect(container.textContent).toContain("正在检索会话");
    expect(container.textContent).toContain("已扫描 7 / 30");
  });
});
