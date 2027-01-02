// @vitest-environment happy-dom

import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { McpServiceStatus } from "~/bindings";

const state = vi.hoisted(() => ({
  query: {
    isPending: false,
    isError: false,
    data: {
      state: "running",
      error: null,
    } as McpServiceStatus | undefined,
  },
}));

vi.mock("./status", () => ({
  useMcpServiceStatus: () => state.query,
}));

import McpStatusBadge from "./McpStatusEntry";

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  state.query = {
    isPending: false,
    isError: false,
    data: { state: "running", error: null },
  };
  i18n.load("zh-CN", {});
  i18n.activate("zh-CN");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

async function render(variant: "trailing" | "overlay" = "trailing") {
  await act(async () =>
    root.render(
      <I18nProvider i18n={i18n}>
        <McpStatusBadge variant={variant} />
      </I18nProvider>,
    ),
  );
}

describe("MCP 设置行状态徽标", () => {
  it("运行中只显示行右侧状态点，不单独提供入口", async () => {
    await render();
    const badge = container.querySelector("[data-entry-status]");
    expect(badge?.tagName).toBe("SPAN");
    expect(badge?.textContent).toBe("");
    expect(badge?.getAttribute("aria-label")).toBe("MCP 服务：运行中");
    expect(badge?.querySelector(".bg-success")).not.toBeNull();
    expect(badge?.className).toContain("ml-auto");
    expect(container.querySelector("a")).toBeNull();
  });

  it("折叠时与活动日志一致，使用叠在设置图标上的圆点徽标", async () => {
    await render("overlay");
    const badge = container.querySelector("[data-entry-status]");
    expect(badge?.className).toContain("absolute");
    expect(badge?.className).toContain("-top-0.5");
    expect(badge?.className).toContain("-right-0.5");
    expect(badge?.querySelector(".ring-sidebar")).not.toBeNull();
  });

  it("停止完成后不显示徽标", async () => {
    state.query = {
      isPending: false,
      isError: false,
      data: { state: "stopped", error: null },
    };
    await render();
    expect(container.querySelector("[data-entry-status]")).toBeNull();
  });

  it("启动失败显示异常状态点与错误说明", async () => {
    state.query = {
      isPending: false,
      isError: false,
      data: {
        state: "error",
        error: {
          kind: "custom",
          code: "mcp:transport",
          message: "bind failed",
          args: {},
        },
      },
    };
    await render();
    const badge = container.querySelector("[data-entry-status]");
    expect(badge?.querySelector(".bg-destructive")).not.toBeNull();
    expect(badge?.getAttribute("aria-label")).toContain("MCP 服务连接失败");
  });

  it("状态读取失败显示状态不可用且不伪装为运行", async () => {
    state.query = {
      isPending: false,
      isError: true,
      data: { state: "running", error: null },
    };
    await render();
    const badge = container.querySelector("[data-entry-status]");
    expect(badge?.getAttribute("aria-label")).toContain("状态不可用");
    expect(badge?.querySelector(".bg-success")).toBeNull();
  });
});
