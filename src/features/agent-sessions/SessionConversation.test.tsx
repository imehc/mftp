// @vitest-environment happy-dom
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AgentSessionMessage } from "~/bindings";

import { SessionConversation } from "./SessionConversation";

i18n.load("zh-CN", {});
i18n.activate("zh-CN");

let root: Root;
let container: HTMLDivElement;
let positions: Map<number, number>;

function message(index: number): AgentSessionMessage {
  return {
    index,
    role: "user",
    text: "隔离阅读记录",
    timestamp: null,
    truncated: false,
    model: null,
    images: [],
    continuation: false,
  };
}

function renderConversation(
  indices: number[],
  matchIndex: number | null,
  topInset = 80,
) {
  root.render(
    <I18nProvider i18n={i18n}>
      <SessionConversation
        messages={indices.map(message)}
        topInset={topInset}
        matchIndex={matchIndex}
        search=""
        agent="codex"
        generation="fixture"
        sessionKey="fixture"
        expanded={false}
        hasMore={false}
        loadCursor={0}
        loadingMore={false}
        onLoadMore={vi.fn().mockResolvedValue(undefined)}
      />
    </I18nProvider>,
  );
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  positions = new Map();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(200);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    function (this: HTMLElement) {
      const scroller = container.querySelector<HTMLElement>(
        "[data-agent-conversation]",
      );
      const index = this.dataset.messageIndex;
      const top =
        index === undefined
          ? 100
          : 100 +
            (positions.get(Number(index)) ?? 0) -
            (scroller?.scrollTop ?? 0);
      return new DOMRect(0, top, 600, 200);
    },
  );
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("对话固定栏下的阅读坐标", () => {
  it("搜索命中按真实滚动坐标定位，留出固定标题而不依赖内层包装的偏移", async () => {
    positions.set(2, 580);
    await act(async () => renderConversation([0, 1, 2], 2));
    const scroller = container.querySelector<HTMLElement>(
      "[data-agent-conversation]",
    )!;
    expect(scroller.scrollTop).toBe(500);
  });

  it("加载较早记录后保留固定栏下同一条消息和阅读偏移", async () => {
    positions.set(10, 80);
    positions.set(11, 280);
    await act(async () => renderConversation([10, 11], null));
    const scroller = container.querySelector<HTMLElement>(
      "[data-agent-conversation]",
    )!;
    scroller.scrollTop = 300;
    await act(async () => scroller.dispatchEvent(new Event("scroll")));
    positions.set(9, 80);
    positions.set(10, 280);
    positions.set(11, 480);
    await act(async () => renderConversation([9, 10, 11], null));
    expect(scroller.scrollTop).toBe(500);
  });

  it("固定栏延后测量完成后仍将搜索命中留在可读起点", async () => {
    positions.set(2, 580);
    await act(async () => renderConversation([0, 1, 2], 2, 0));
    const scroller = container.querySelector<HTMLElement>(
      "[data-agent-conversation]",
    )!;
    await act(async () => renderConversation([0, 1, 2], 2, 80));
    expect(scroller.scrollTop).toBe(500);
  });

  it("切回普通材质后保留同一条消息及阅读偏移", async () => {
    positions.set(0, 80);
    positions.set(1, 280);
    await act(async () => renderConversation([0, 1], null));
    const scroller = container.querySelector<HTMLElement>(
      "[data-agent-conversation]",
    )!;
    scroller.scrollTop = 250;
    await act(async () => scroller.dispatchEvent(new Event("scroll")));
    positions.set(0, 0);
    positions.set(1, 200);
    await act(async () => renderConversation([0, 1], null, 0));
    expect(scroller.scrollTop).toBe(250);
  });
});
