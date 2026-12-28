// @vitest-environment happy-dom

import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  query: {
    isPending: false,
    isError: false,
    data: { running: true } as { running: boolean } | undefined,
  },
}));

vi.mock("./status", () => ({
  useLanServiceStatus: () => state.query,
}));

import LanStatusBadge from "./LanStatusBadge";

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  state.query = {
    isPending: false,
    isError: false,
    data: { running: true },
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
        <LanStatusBadge variant={variant} />
      </I18nProvider>,
    ),
  );
}

describe("局域网传输侧栏状态徽标", () => {
  it("服务运行时显示运行状态点", async () => {
    await render();
    const badge = container.querySelector("[data-entry-status]");
    expect(badge?.querySelector(".bg-success")).not.toBeNull();
    expect(badge?.getAttribute("aria-label")).toBe("局域网传输：运行中");
  });

  it("服务停止时不显示徽标", async () => {
    state.query = {
      isPending: false,
      isError: false,
      data: { running: false },
    };
    await render();
    expect(container.querySelector("[data-entry-status]")).toBeNull();
  });

  it("状态读取失败显示不可用且不伪装为运行", async () => {
    state.query = {
      isPending: false,
      isError: true,
      data: { running: true },
    };
    await render();
    const badge = container.querySelector("[data-entry-status]");
    expect(badge?.getAttribute("aria-label")).toBe("局域网传输：状态不可用");
    expect(badge?.querySelector(".bg-success")).toBeNull();
  });

  it("折叠时使用叠加在图标上的状态点", async () => {
    await render("overlay");
    const badge = container.querySelector("[data-entry-status]");
    expect(badge?.className).toContain("absolute");
  });
});
