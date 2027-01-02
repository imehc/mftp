// @vitest-environment happy-dom
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import QueryProvider from "~/app/QueryProvider";
import type {
  AgentSessionScanProgress,
  AgentSessionsSnapshot,
  AgentSessionStorage,
  SessionAgent,
} from "~/bindings";
import { TooltipProvider } from "~/components/ui/tooltip";
import { listenAgentSessionScan } from "~/lib/events";
import * as ipc from "~/lib/ipc";
import { createAppQueryClient } from "~/lib/query-client";
import { useSettingsStore } from "~/store/settings";

import AgentSessionsTool from "./AgentSessionsTool";
import { agentSourcesQuery, agentStorageQuery } from "./queries";

vi.mock("~/lib/events", async (original) => ({
  ...(await original<typeof import("~/lib/events")>()),
  listenAgentSessionScan: vi.fn(),
}));

vi.mock("~/lib/ipc", () => ({
  agentSessionsSnapshot: vi.fn(),
  agentSessionsStorage: vi.fn(),
  agentSessionsQuery: vi.fn(),
  agentSessionsCancel: vi.fn(),
  agentSessionMutate: vi.fn(),
}));

vi.mock("~/components/AppPageLayout", () => ({
  default: ({
    actions,
    children,
  }: {
    actions: ReactNode;
    children: ReactNode;
  }) => (
    <main>
      {actions}
      {children}
    </main>
  ),
}));

i18n.load("zh-CN", {});
i18n.activate("zh-CN");

const agents: SessionAgent[] = [
  "claude",
  "codex",
  "workbuddy",
  "opencode",
  "copilot",
  "qoder",
  "codebuddy",
  "gemini",
  "antigravity",
];
const snapshot: AgentSessionsSnapshot = {
  generation: "fixture",
  scannedAt: 0,
  total: agents.length,
  sources: agents.map((agent) => ({
    agent,
    root: `/fixture/${agent}`,
    available: true,
    count: 1,
  })),
  issues: [],
  complete: true,
};
const storage: AgentSessionStorage = {
  generation: "fixture",
  sources: agents.map((agent) => ({
    agent,
    bytes: 1024 * 1024,
    allocatedBytes: 1024 * 1024,
    complete: true,
  })),
  items: [],
  complete: true,
};
const client = createAppQueryClient();
let root: Root;
let element: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.clearAllMocks();
  client.setQueryData(agentSourcesQuery().queryKey, snapshot);
  client.setQueryData(agentStorageQuery("fixture").queryKey, storage);
  vi.mocked(ipc.agentSessionsQuery).mockResolvedValue({
    generation: "fixture",
    items: [],
    total: 0,
    nextOffset: null,
    complete: true,
    issues: [],
  });
  vi.mocked(ipc.agentSessionsCancel).mockResolvedValue();
  element = document.createElement("div");
  document.body.append(element);
  root = createRoot(element);
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.useRealTimers();
  client.clear();
  element.remove();
  useSettingsStore.setState({ material: "standard" });
  vi.unstubAllGlobals();
});

describe("Agent 会话原页面布局", () => {
  it("桌面液态切换排序、归档和清除时保留原图标、搜索框与面板", async () => {
    useSettingsStore.setState({ material: "liquid" });
    await act(async () =>
      root.render(
        <QueryProvider client={client}>
          <I18nProvider i18n={i18n}>
            <TooltipProvider>
              <AgentSessionsTool />
            </TooltipProvider>
          </I18nProvider>
        </QueryProvider>,
      ),
    );
    const bar = element.querySelector("[data-agent-filter-controls]")!;
    const search = bar.querySelector("input")!;
    expect(search.placeholder).toBe("搜索");
    expect(search.getAttribute("aria-label")).toContain("session ID");
    const trigger = bar.querySelector<HTMLButtonElement>(
      "[data-filter-trigger]",
    )!;
    await act(async () => trigger.click());
    const panel = document.querySelector("[data-agent-filters-popover]")!;
    const button = (name: string) =>
      [...panel.querySelectorAll("button")].find(
        (item) => item.textContent === name,
      )!;
    const clear = button("清除筛选");
    expect(clear.disabled).toBe(true);
    await act(async () => button("占用最大优先").click());
    expect(trigger.textContent).toBe("1");
    expect(clear.disabled).toBe(false);
    await act(async () => button("已归档").click());
    expect(trigger.textContent).toBe("2");
    expect(trigger.dataset.size).toBe("icon");
    expect(bar.querySelectorAll("button")).toHaveLength(1);
    await act(async () => clear.click());
    expect(trigger.textContent).toBe("");
    expect(bar.querySelector("input")).toBe(search);
    expect(bar.querySelector("[data-filter-trigger]")).toBe(trigger);
    expect(document.querySelector("[data-agent-filters-popover]")).toBe(panel);
  });

  it("首次进入先显示正在查找的来源，再显示实际已处理数，结束后释放监听", async () => {
    vi.useFakeTimers();
    client.removeQueries({ queryKey: agentSourcesQuery().queryKey });
    let report!: (progress: AgentSessionScanProgress) => void;
    let finish!: (value: AgentSessionsSnapshot) => void;
    const unlisten = vi.fn();
    vi.mocked(listenAgentSessionScan).mockImplementationOnce(
      async (_, receive) => {
        report = receive;
        return unlisten;
      },
    );
    vi.mocked(ipc.agentSessionsSnapshot).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    await act(async () =>
      root.render(
        <QueryProvider client={client}>
          <I18nProvider i18n={i18n}>
            <TooltipProvider>
              <AgentSessionsTool />
            </TooltipProvider>
          </I18nProvider>
        </QueryProvider>,
      ),
    );
    expect(vi.mocked(ipc.agentSessionsSnapshot).mock.lastCall).toEqual([
      false,
      vi.mocked(listenAgentSessionScan).mock.lastCall?.[0],
    ]);
    report({ agent: "gemini", preview: null, processed: 0, total: null });
    await act(async () => vi.advanceTimersByTimeAsync(200));
    expect(element.textContent).toContain("正在查找 Gemini CLI 会话");
    expect(element.textContent).not.toContain("已处理");
    report({ agent: "antigravity", preview: null, processed: 2, total: 18 });
    report({ agent: "antigravity", preview: null, processed: 8, total: 18 });
    await act(async () => vi.advanceTimersByTimeAsync(200));
    expect(element.textContent).toContain(
      "正在读取 Antigravity CLI · 已处理 8 / 18 条",
    );
    await act(async () => {
      report({
        agent: "codex",
        processed: 12,
        total: 18,
        preview: { ...snapshot, generation: "partial", complete: false },
      });
    });
    expect(element.textContent).toContain("正在更新");
    expect(ipc.agentSessionsQuery).toHaveBeenCalledWith(
      expect.objectContaining({ generation: "partial" }),
      expect.any(String),
    );
    expect(ipc.agentSessionsStorage).not.toHaveBeenCalledWith(
      "partial",
      expect.any(String),
    );
    await act(async () => {
      finish(snapshot);
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(unlisten).toHaveBeenCalledTimes(1);
    expect(element.textContent).not.toContain("正在扫描本机会话");
  });

  it("取消后释放迟到的订阅，不启动扫描或回写进度", async () => {
    vi.useFakeTimers();
    client.removeQueries({ queryKey: agentSourcesQuery().queryKey });
    const unlisten = vi.fn();
    const report = vi.fn();
    let ready!: (unlisten: () => void) => void;
    vi.mocked(listenAgentSessionScan).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          ready = resolve;
        }),
    );
    const options = agentSourcesQuery(report);
    const result = client.query(options).catch(() => null);
    await client.cancelQueries({ queryKey: options.queryKey });
    ready(unlisten);
    await result;
    vi.mocked(listenAgentSessionScan).mock.lastCall?.[1]({
      agent: "codex",
      preview: null,
      processed: 1,
      total: 2,
    });
    await vi.advanceTimersByTimeAsync(300);
    expect(unlisten).toHaveBeenCalledTimes(1);
    expect(ipc.agentSessionsSnapshot).not.toHaveBeenCalled();
    expect(report.mock.calls).toEqual([[null]]);
  });

  it("统计接入原三栏，十五rem来源列保留九种完整品牌名称", async () => {
    await act(async () =>
      root.render(
        <QueryProvider client={client}>
          <I18nProvider i18n={i18n}>
            <TooltipProvider>
              <AgentSessionsTool />
            </TooltipProvider>
          </I18nProvider>
        </QueryProvider>,
      ),
    );
    const grid = Array.from(element.querySelectorAll("div")).find((node) =>
      node.className.includes(
        "@[56rem]/session:grid-cols-[15rem_20rem_minmax(0,1fr)]",
      ),
    );
    expect(grid).toBeDefined();
    const names = Array.from(
      element.querySelectorAll('[data-slot="agent-source-name"]'),
    );
    expect(names.map((name) => name.textContent)).toEqual([
      "Claude Code",
      "Codex",
      "WorkBuddy",
      "OpenCode",
      "VS Code Copilot",
      "Qoder",
      "CodeBuddy",
      "Gemini CLI",
      "Antigravity CLI",
    ]);
    expect(names.every((name) => !name.className.includes("truncate"))).toBe(
      true,
    );
    expect(
      element.querySelector('[aria-label="会话数量：1；会话存储占用：1.0 MB"]'),
    ).not.toBeNull();
    expect(element.querySelector('[role="dialog"]')).toBeNull();
  });

  it("切换两个新来源时用各自的标识查询并同步选中状态", async () => {
    await act(async () =>
      root.render(
        <QueryProvider client={client}>
          <I18nProvider i18n={i18n}>
            <TooltipProvider>
              <AgentSessionsTool />
            </TooltipProvider>
          </I18nProvider>
        </QueryProvider>,
      ),
    );
    for (const agent of ["gemini", "antigravity"]) {
      const button = element.querySelector<HTMLButtonElement>(
        `button.agent-${agent}`,
      )!;
      await act(async () => button.click());
      expect(button.getAttribute("aria-pressed")).toBe("true");
      expect(vi.mocked(ipc.agentSessionsQuery).mock.lastCall?.[0].agent).toBe(
        agent,
      );
    }
  });
});
