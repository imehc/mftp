// @vitest-environment happy-dom
import gsap from "gsap";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { GameAnimatedNumber } from "./GameAnimatedNumber";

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

it("得分立即提供真实语义值，视觉值渐变并能衔接连续得分", async () => {
  await act(async () =>
    root.render(<GameAnimatedNumber value={5} sequence={1} />),
  );
  await act(async () =>
    root.render(<GameAnimatedNumber value={12} sequence={2} />),
  );
  expect(host.querySelector(".sr-only")?.textContent).toBe("12");
  const tween = gsap.globalTimeline.getChildren().at(-1)!;
  tween.progress(0.3);
  const middle = Number(
    host.querySelector('[aria-hidden="true"]')?.textContent,
  );
  expect(middle).toBeGreaterThan(5);
  expect(middle).toBeLessThan(12);
  await act(async () =>
    root.render(<GameAnimatedNumber value={19} sequence={3} />),
  );
  expect(Number(host.querySelector('[aria-hidden="true"]')?.textContent)).toBe(
    middle,
  );
  gsap.globalTimeline.getChildren().at(-1)!.progress(1);
  expect(host.querySelector('[aria-hidden="true"]')?.textContent).toBe("19");
});

it("悔棋或定位直接对齐数值，卸载清理动画", async () => {
  await act(async () =>
    root.render(<GameAnimatedNumber value={10} sequence={4} />),
  );
  await act(async () =>
    root.render(<GameAnimatedNumber value={20} sequence={5} />),
  );
  await act(async () =>
    root.render(<GameAnimatedNumber value={3} sequence={2} />),
  );
  expect(host.querySelector('[aria-hidden="true"]')?.textContent).toBe("3");
  expect(gsap.globalTimeline.getChildren()).toHaveLength(0);
});
