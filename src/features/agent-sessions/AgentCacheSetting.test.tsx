// @vitest-environment happy-dom

import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { messages as zhMessages } from "~/locales/zh-CN/messages";

import AgentCacheSetting from "./AgentCacheSetting";

const clear = vi.hoisted(() => vi.fn());
vi.mock("~/lib/ipc", () => ({ agentSessionsClearCache: clear }));
vi.mock("~/lib/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/lib/platform")>()),
  isMacosPlatform: () => true,
}));

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  i18n.load("zh-CN", zhMessages);
  i18n.activate("zh-CN");
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("Agent 会话设置", () => {
  it("无缓存时展示 0 B 并禁用清理按钮", async () => {
    const client = new QueryClient();
    await act(async () =>
      root.render(
        <I18nProvider i18n={i18n}>
          <QueryClientProvider client={client}>
            <AgentCacheSetting bytes={0} />
          </QueryClientProvider>
        </I18nProvider>,
      ),
    );
    const button = container.querySelector<HTMLButtonElement>(
      "#settings-agent-cache",
    );
    expect(container.textContent).toContain("0 B");
    expect(button?.disabled).toBe(true);
    client.clear();
  });

  it("取消后不清除，确认后只清除会话分区并触发刷新", async () => {
    const client = new QueryClient();
    const onCleared = vi.fn();
    client.setQueryData(["agent-sessions", "sources"], "cached");
    client.setQueryData(["poetry"], "kept");
    await act(async () =>
      root.render(
        <I18nProvider i18n={i18n}>
          <QueryClientProvider client={client}>
            <AgentCacheSetting bytes={2048} onCleared={onCleared} />
          </QueryClientProvider>
        </I18nProvider>,
      ),
    );
    expect(container.textContent).toContain("2.0 KB");
    const open = () =>
      container
        .querySelector<HTMLButtonElement>("#settings-agent-cache")
        ?.click();
    const action = (name: string) =>
      Array.from(document.body.querySelectorAll("button"))
        .find((b) => b.textContent === name)
        ?.click();
    await act(async () => open());
    expect(document.body.textContent).toContain("保留所有原始会话");
    expect(document.body.textContent).toContain("2.0 KB");
    await act(async () => action("取消"));
    expect(clear).not.toHaveBeenCalled();
    await act(async () => open());
    await act(async () => action("确认清理"));
    expect(clear).toHaveBeenCalledTimes(1);
    expect(onCleared).toHaveBeenCalledTimes(1);
    expect(client.getQueryData(["agent-sessions", "sources"])).toBeUndefined();
    expect(client.getQueryData(["poetry"])).toBe("kept");
    client.clear();
  });
});
