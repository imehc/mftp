// @vitest-environment happy-dom

import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LiquidPageScope } from "~/components/workbench/LiquidPageScope";
import { useSettingsStore } from "~/store/settings";
import { useTransfersStore } from "~/store/transfers";

import { useActivityViewStore } from "./activity-view-store";
import { createHistoryController } from "./logs/__fixtures__/history";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, ...props }: { children: React.ReactNode }) => (
    <a {...props}>{children}</a>
  ),
}));
vi.mock("./ActivityProvider", () => ({
  useActivityExecutionLogs: () => ({
    operations: [],
    loading: false,
    error: null,
    discarded: 0,
    clear: vi.fn(),
  }),
}));
vi.mock("~/features/updater/integration", () => ({
  UpdaterActivity: () => null,
}));
vi.mock("./transfers/PoetrySyncActivity", () => ({ default: () => null }));
vi.mock("~/features/transfers/runtime/transferRuntime", () => ({
  retryTransferRuntime: vi.fn(),
}));
vi.mock("~/features/transfers/transfer-actions", () => ({
  createTransferActions: () => ({}),
}));

import { ActivityCenter } from "./ActivityCenter";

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
  i18n.load("zh-CN", {});
  i18n.activate("zh-CN");
  useActivityViewStore.setState({
    tab: "tasks",
    transferFilter: "running",
    filter: "all",
    query: "",
    source: "all",
    range: "all",
    following: true,
    scrollTop: 0,
  });
  useTransfersStore.setState({ transfers: [], runtimeError: undefined });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  useSettingsStore.setState({ material: "standard" });
  vi.unstubAllGlobals();
});

async function render(tab: "tasks" | "logs") {
  await act(async () =>
    root.render(
      <I18nProvider i18n={i18n}>
        <LiquidPageScope>
          <ActivityCenter
            tab={tab}
            onTabChange={() => {}}
            history={createHistoryController()}
          />
        </LiquidPageScope>
      </I18nProvider>,
    ),
  );
}

describe("活动页单行工具栏", () => {
  it.each(["tasks", "logs"] as const)(
    "页签 %s 保留统一页签栏和对应操作菜单",
    async (tab) => {
      await render(tab);
      const toolbar = container.querySelector("[data-activity-toolbar]");
      expect(toolbar?.querySelectorAll("[role=tablist]")).toHaveLength(1);
      expect(toolbar?.querySelectorAll("[role=combobox]")).toHaveLength(
        tab === "tasks" ? 1 : 0,
      );
      expect(toolbar?.querySelectorAll("[aria-haspopup=menu]")).toHaveLength(1);
      expect(container.querySelectorAll("[role=tablist]")).toHaveLength(1);
    },
  );

  it("空日志保留搜索和筛选，不再提供独立历史入口", async () => {
    await render("logs");
    expect(
      container.querySelector(
        "[data-activity-toolbar] a[aria-label='历史日志']",
      ),
    ).toBeNull();
    const search = container.querySelector("input[aria-label='搜索日志']")!;
    expect(search.closest("[data-activity-toolbar]")).toBeNull();
    expect(
      container.querySelector("[role=tabpanel]:not([hidden])")?.textContent,
    ).toContain("暂无日志");
    expect(container.querySelector('[aria-label="清除筛选"]')).toBeNull();
  });

  it("桌面液态日志的三个条件留在同一面板，输入、筛选和清空保留入口与搜索框", async () => {
    useSettingsStore.setState({ material: "liquid" });
    await render("logs");
    const search = container.querySelector<HTMLInputElement>(
      'input[aria-label="搜索日志"]',
    )!;
    const trigger = container.querySelector<HTMLButtonElement>(
      "[data-activity-log-filters] [data-filter-trigger]",
    )!;
    const toolbar = container.querySelector("[data-activity-toolbar]")!;
    expect(toolbar.querySelectorAll("[role=tab]")).toHaveLength(2);
    expect(toolbar.querySelector("[data-activity-log-actions]")).not.toBeNull();
    expect(search.closest("[data-activity-scroll-fixed]")).toBe(toolbar);
    expect(trigger.closest("[data-activity-scroll-fixed]")).toBe(toolbar);
    expect(container.querySelector("[role=combobox]")).toBeNull();
    await act(async () => useActivityViewStore.getState().setLogQuery("周报"));
    expect(search.value).toBe("周报");
    expect(trigger.textContent).toBe("");
    await act(async () => trigger.click());
    const panel = document.querySelector("[data-search-filters]")!;
    expect(panel.hasAttribute("data-liquid-page")).toBe(true);
    expect(panel.querySelectorAll("[role=combobox]")).toHaveLength(3);
    await act(async () => {
      const view = useActivityViewStore.getState();
      view.setLogSource("ai");
      view.setFilter("success");
      view.setLogRange("7d");
    });
    expect(trigger.textContent).toBe("3");
    const clear = [...panel.querySelectorAll("button")].find(
      (button) => button.textContent === "清除筛选",
    )!;
    await act(async () => clear.click());
    expect(search.value).toBe("");
    expect(trigger.textContent).toBe("");
    expect(clear.disabled).toBe(true);
    expect(container.querySelector('input[aria-label="搜索日志"]')).toBe(
      search,
    );
    expect(container.querySelector("[data-filter-trigger]")).toBe(trigger);
    expect(document.querySelector("[data-search-filters]")).toBe(panel);
  });

  it("同栏与分栏切换时保留日志输入节点、关键词与选区", async () => {
    useActivityViewStore.setState({ query: "搜索周报" });
    await render("logs");
    const selector = "[data-activity-search] input";
    const search = container.querySelector<HTMLInputElement>(selector)!;
    search.focus();
    search.setSelectionRange(2, 4);
    for (const material of ["liquid", "frosted", "standard"] as const) {
      await act(async () => useSettingsStore.setState({ material }));
      expect(container.querySelector(selector)).toBe(search);
      expect(document.activeElement).toBe(search);
      expect(search.value).toBe("搜索周报");
      expect([search.selectionStart, search.selectionEnd]).toEqual([2, 4]);
      expect(!!search.closest("[data-activity-toolbar]")).toBe(
        material === "liquid",
      );
    }
  });

  it("桌面液态任务保留主标签，将状态筛选放进已有的任务操作菜单", async () => {
    useSettingsStore.setState({ material: "liquid" });
    await render("tasks");
    const toolbar = container.querySelector("[data-activity-toolbar]")!;
    expect(container.querySelector("[data-activity-log-filters]")).toBeNull();
    expect(toolbar.querySelectorAll("[role=tab]")).toHaveLength(2);
    expect(toolbar.querySelector("[role=combobox]")).toBeNull();
    expect(toolbar.querySelectorAll("[aria-haspopup=menu]")).toHaveLength(1);
  });

  it("任务状态筛选在切换日志页签后保留", async () => {
    await render("tasks");
    await act(async () =>
      useActivityViewStore.getState().setTransferFilter("finished"),
    );
    await render("logs");
    await render("tasks");
    expect(useActivityViewStore.getState().transferFilter).toBe("finished");
    expect(container.querySelector("[role=tabpanel]")?.textContent).toContain(
      "暂无已结束任务",
    );
  });

  it("失败日志筛选无结果时可恢复全部记录", async () => {
    useActivityViewStore.setState({ filter: "failed" });
    await render("logs");
    const button = container.querySelector<HTMLButtonElement>(
      "[role=tabpanel] [data-slot=state-view] button",
    );
    expect(button?.textContent).toBe("显示全部");
    await act(async () => button?.click());
    expect(useActivityViewStore.getState().filter).toBe("all");
  });
});
