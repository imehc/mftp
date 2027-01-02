// @vitest-environment happy-dom

import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useSessionsStore } from "~/store/sessions";

import SshSftpStatusBadge from "./SshSftpStatusBadge";

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  useSessionsStore.setState({ sessions: [], activeId: null });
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
        <SshSftpStatusBadge variant={variant} />
      </I18nProvider>,
    ),
  );
}

function session(
  id: string,
  status: "connecting" | "connected" | "error" | "closed",
) {
  return {
    id,
    hostId: "host",
    title: "host",
    status,
    view: "terminal" as const,
  };
}

describe("SSH / SFTP 侧栏状态徽标", () => {
  it("没有连接时不显示徽标", async () => {
    await render();
    expect(container.querySelector("[data-entry-status]")).toBeNull();
  });

  it("已连接时显示成功状态点与连接数量", async () => {
    useSessionsStore.setState({
      sessions: [session("a", "connected"), session("b", "connected")],
      activeId: "a",
    });
    await render();
    const badge = container.querySelector("[data-entry-status]");
    expect(badge?.querySelector(".bg-success")).not.toBeNull();
    expect(badge?.textContent).toContain("2");
    expect(badge?.getAttribute("aria-label")).toBe("SSH / SFTP：已连接 2");
  });

  it("连接失败优先显示错误状态并保留失败说明", async () => {
    useSessionsStore.setState({
      sessions: [
        session("a", "connected"),
        session("b", "connecting"),
        session("c", "error"),
      ],
      activeId: "a",
    });
    await render();
    const badge = container.querySelector("[data-entry-status]");
    expect(badge?.getAttribute("data-entry-status")).toBe("error");
    expect(badge?.querySelector(".bg-destructive")).not.toBeNull();
    expect(badge?.getAttribute("aria-label")).toContain("连接失败 1");
  });

  it("折叠时只显示叠加在图标上的状态点", async () => {
    useSessionsStore.setState({
      sessions: [session("a", "connecting")],
      activeId: "a",
    });
    await render("overlay");
    const badge = container.querySelector("[data-entry-status]");
    expect(badge?.className).toContain("absolute");
    expect(badge?.querySelector(".bg-warning")).not.toBeNull();
  });
});
