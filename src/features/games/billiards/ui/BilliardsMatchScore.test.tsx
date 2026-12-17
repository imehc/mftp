// @vitest-environment happy-dom
import { setupI18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import gsap from "gsap";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { BilliardsMatchContext } from "../billiards-match-view-types";
import { createSnookerState } from "../rules/snooker";
import { BilliardsScoreBar } from "./BilliardsScoreBar";

const i18n = setupI18n({ locale: "zh-CN", messages: { "zh-CN": {} } });
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  gsap.ticker.sleep();
  vi.spyOn(gsap.ticker, "wake").mockImplementation(() => {});
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  gsap.globalTimeline.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function render(scores: number[], shotCount: number, thinking = false) {
  const state = { ...createSnookerState(6, 0, 1), scores, shotCount };
  await act(async () =>
    root.render(
      <I18nProvider i18n={i18n}>
        <BilliardsScoreBar
          match={
            {
              state,
              mode: { kind: "ai" },
              snapshot: { activeSeat: thinking ? 1 : 0, winnerSeat: null },
            } as BilliardsMatchContext
          }
          aiThinking={thinking}
          desktop={false}
        />
      </I18nProvider>,
    ),
  );
}

function scoreNode(side: "local" | "opponent" = "local") {
  return host.querySelector<HTMLSpanElement>(
    `[data-player-side="${side}"] [aria-hidden="true"] > .absolute`,
  )!;
}

it("红球只加一分也有连续位移，真实分数立即可读", async () => {
  await render([0, 0], 0);
  await render([1, 0], 1);
  const node = scoreNode();
  expect(node.textContent).toBe("0");
  expect(
    host.querySelector(
      '[data-player-side="local"] > span > .inline-block > .sr-only',
    )?.textContent,
  ).toBe("1");
  gsap.globalTimeline.getChildren()[0].progress(0.4);
  expect(node.textContent).toBe("0");
  expect(node.style.transform).toMatch(/translateY\(-[1-9]/);
  expect(node.nextElementSibling?.textContent).toBe("1");
  gsap.globalTimeline.getChildren()[0].progress(1);
  expect(node.textContent).toBe("1");
  expect(node.style.transform).toBe("translateY(0%)");
});

it("连续得分衔接当前画面，回合思考状态更新不打断比分", async () => {
  await render([8, 0], 1);
  await render([15, 0], 2);
  gsap.globalTimeline.getChildren()[0].progress(0.3);
  const node = scoreNode();
  const before = { text: node.textContent, transform: node.style.transform };
  await render([22, 0], 3);
  expect(scoreNode()).toBe(node);
  expect({ text: node.textContent, transform: node.style.transform }).toEqual(
    before,
  );
  const animations = gsap.globalTimeline.getChildren();
  await render([22, 0], 3, true);
  expect(gsap.globalTimeline.getChildren()).toEqual(animations);
  animations.forEach((animation) => animation.progress(1));
  expect(node.textContent).toBe("22");
});

it("罚分平滑计入对方，悔棋立即恢复并清理动画", async () => {
  await render([8, 0], 1);
  await render([8, 4], 2, true);
  const animations = gsap.globalTimeline.getChildren();
  animations.forEach((animation) => animation.progress(0.3));
  expect(Number(scoreNode("opponent").textContent)).toBeGreaterThan(0);
  expect(Number(scoreNode("opponent").textContent)).toBeLessThan(4);
  await render([8, 0], 1);
  expect(scoreNode("opponent").textContent).toBe("0");
  expect(scoreNode("opponent").style.transform).toBe("translateY(0%)");
  expect(gsap.globalTimeline.getChildren()).toHaveLength(0);
});

it("减少动态效果时比分直接对齐，无滚动残留", async () => {
  await render([0, 0], 0);
  const matchMedia = window.matchMedia.bind(window);
  vi.spyOn(window, "matchMedia").mockImplementation((query) => {
    const media = matchMedia(query);
    Object.defineProperty(media, "matches", { value: true });
    return media;
  });
  await render([1, 0], 1);
  expect(scoreNode().textContent).toBe("1");
  expect(scoreNode().style.transform).toBe("translateY(0%)");
  expect(gsap.globalTimeline.getChildren()).toHaveLength(0);
});
