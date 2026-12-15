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
vi.mock("~/lib/platform", () => ({ isMacosPlatform: () => true }));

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
  it("取消后不清除，确认后只清除会话分区", async () => {
    const client = new QueryClient();
    client.setQueryData(["agent-sessions", "sources"], "cached");
    client.setQueryData(["music"], "kept");
    await act(async () =>
      root.render(
        <I18nProvider i18n={i18n}>
          <QueryClientProvider client={client}>
            <AgentCacheSetting />
          </QueryClientProvider>
        </I18nProvider>,
      ),
    );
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
    await act(async () => action("取消"));
    expect(clear).not.toHaveBeenCalled();
    await act(async () => open());
    await act(async () => action("确认清理"));
    expect(clear).toHaveBeenCalledTimes(1);
    expect(client.getQueryData(["agent-sessions", "sources"])).toBeUndefined();
    expect(client.getQueryData(["music"])).toBe("kept");
    client.clear();
  });
});
