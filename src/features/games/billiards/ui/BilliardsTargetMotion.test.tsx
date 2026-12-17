// @vitest-environment happy-dom
import gsap from "gsap";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { BilliardsTargetMotion } from "./BilliardsTargetMotion";

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  gsap.ticker.sleep();
  vi.spyOn(gsap.ticker, "wake").mockImplementation(() => {});
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    function (this: HTMLElement) {
      return new DOMRect(Number(this.dataset.position ?? 0), 0, 20, 20);
    },
  );
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  gsap.globalTimeline.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("分组更换父容器后仍从原球位置移动，完成后释放变换", async () => {
  await act(async () =>
    root.render(
      <BilliardsTargetMotion sequence={0}>
        <div>
          <span data-ball-motion="1" data-position="80">
            1
          </span>
        </div>
      </BilliardsTargetMotion>,
    ),
  );
  await act(async () =>
    root.render(
      <BilliardsTargetMotion sequence={1}>
        <section>
          <span data-ball-motion="1" data-position="0">
            1
          </span>
        </section>
      </BilliardsTargetMotion>,
    ),
  );
  const ball = host.querySelector('[data-ball-motion="1"]') as HTMLElement;
  expect(gsap.getProperty(ball, "x")).toBe(80);
  const tween = gsap.getTweensOf(ball)[0];
  tween.progress(0.5);
  expect(Number(gsap.getProperty(ball, "x"))).toBeGreaterThan(0);
  expect(Number(gsap.getProperty(ball, "x"))).toBeLessThan(80);
  tween.progress(1);
  expect(ball.style.transform).toBe("");
});

it("进球的离场副本不重复播报也不占布局，结束后移除", async () => {
  await act(async () =>
    root.render(
      <BilliardsTargetMotion sequence={0}>
        <span
          data-ball-motion="1"
          data-position="80"
          role="img"
          aria-label="1 号球"
        >
          1
        </span>
      </BilliardsTargetMotion>,
    ),
  );
  await act(async () =>
    root.render(
      <BilliardsTargetMotion sequence={1}>{null}</BilliardsTargetMotion>,
    ),
  );
  const leaving = host.querySelector('[aria-hidden="true"]') as HTMLElement;
  expect(leaving).not.toBeNull();
  expect(leaving.style.position).toBe("absolute");
  expect(host.querySelector("[data-ball-motion]")).toBeNull();
  gsap.getTweensOf(leaving)[0].progress(1);
  expect(host.querySelector('[role="img"]')).toBeNull();
});

it("悔棋回到旧杆数时直接对齐球列", async () => {
  await act(async () =>
    root.render(
      <BilliardsTargetMotion sequence={3}>
        <span data-ball-motion="1" data-position="0">
          1
        </span>
      </BilliardsTargetMotion>,
    ),
  );
  await act(async () =>
    root.render(
      <BilliardsTargetMotion sequence={2}>
        <span data-ball-motion="1" data-position="80">
          1
        </span>
      </BilliardsTargetMotion>,
    ),
  );
  const ball = host.querySelector('[data-ball-motion="1"]');
  expect(gsap.getTweensOf(ball)).toHaveLength(0);
});

it("进球先原地缩小消失，其余球等待后再平滑补位", async () => {
  await act(async () =>
    root.render(
      <BilliardsTargetMotion sequence={0}>
        <span data-ball-motion="1" data-position="0">
          1
        </span>
        <span data-ball-motion="2" data-position="40">
          2
        </span>
      </BilliardsTargetMotion>,
    ),
  );
  await act(async () =>
    root.render(
      <BilliardsTargetMotion sequence={1}>
        <span data-ball-motion="2" data-position="0">
          2
        </span>
      </BilliardsTargetMotion>,
    ),
  );
  const ball = host.querySelector('[data-ball-motion="2"]') as HTMLElement;
  const leaving = host.querySelector('[aria-hidden="true"]') as HTMLElement;
  const shift = gsap.getTweensOf(ball)[0];
  const shrink = gsap.getTweensOf(leaving)[0];
  expect(shift.startTime()).toBeCloseTo(shrink.endTime(), 3);
  gsap.globalTimeline.time(shrink.startTime() + 0.08);
  expect(Number(gsap.getProperty(leaving, "scaleX"))).toBeGreaterThan(0);
  expect(Number(gsap.getProperty(leaving, "scaleX"))).toBeLessThan(1);
  expect(gsap.getProperty(leaving, "y")).toBe(0);
  expect(gsap.getProperty(ball, "x")).toBe(40);
  await act(async () =>
    root.render(
      <BilliardsTargetMotion sequence={1}>
        <span data-ball-motion="2" data-position="0">
          2
        </span>
      </BilliardsTargetMotion>,
    ),
  );
  expect(leaving.isConnected).toBe(true);
  expect(gsap.getTweensOf(ball)[0]).toBe(shift);
  gsap.globalTimeline.time(shrink.endTime() + 0.08);
  expect(leaving.isConnected).toBe(false);
  expect(Number(gsap.getProperty(ball, "x"))).toBeGreaterThan(0);
  expect(Number(gsap.getProperty(ball, "x"))).toBeLessThan(40);
  shift.progress(1);
  expect(ball.style.transform).toBe("");
});
