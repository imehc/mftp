// @vitest-environment happy-dom
import { setupI18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { messages as englishMessages } from "~/locales/en/messages";

import {
  applyNineBallAction,
  createNineBallState,
} from "../../billiards/rules/nine-ball";
import { createInitialState } from "../../billiards/rules/rules";
import { createSnookerState } from "../../billiards/rules/snooker";
import { applySnookerAction } from "../../billiards/rules/snooker-actions";
import type { BilliardsState, SnookerState } from "../../billiards/types";
import { billiardsReplayFeedback } from "../adapters/billiards-feedback";
import type { ReplayFrame } from "../types";
import { BilliardsReplayNotices } from "./BilliardsReplayNotices";

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function frame(state: BilliardsState): ReplayFrame {
  return {
    positions: [state],
    activeSeat: state.turnSeat,
    finished: state.finished,
  };
}

const outcome = {
  shooter: 0,
  foul: "cue-potted" as const,
  potted: [],
  continueTurn: false,
  respottedEight: false,
};

function foul(): SnookerState {
  return {
    ...createSnookerState(15),
    shotCount: 1,
    turnSeat: 1,
    scores: [0, 4],
    lastOutcome: outcome,
    lastScore: { points: 0, penalty: 4, miss: false, respotted: [] },
    ballInHand: true,
    placementRegion: "d",
    decision: {
      kind: "foul",
      seat: 1,
      shooter: 0,
      replace: null,
      anywhere: false,
      warning: null,
    },
  };
}

async function render(
  frames: ReplayFrame[],
  extra: Partial<ComponentProps<typeof BilliardsReplayNotices>> = {},
  locale = "zh-CN",
) {
  const i18n = setupI18n({
    locale,
    messages: { "zh-CN": {}, en: englishMessages },
  });
  await act(async () =>
    root.render(
      <I18nProvider i18n={i18n}>
        <BilliardsReplayNotices
          frames={frames}
          index={1}
          starts={[0, 2, 5, 7, 10]}
          elapsed={2}
          playing={false}
          motion={false}
          seekVersion={0}
          mode={{ kind: "hotseat", discipline: "snooker", reds: 15 }}
          {...extra}
        />
      </I18nProvider>,
    ),
  );
}

function visible() {
  return [
    ...host.querySelectorAll(
      "[data-slot=light-notice] span[aria-hidden=false]",
    ),
  ]
    .map((node) => node.textContent)
    .join(" ");
}

describe("台球回放只读犯规反馈", () => {
  it("显示实际犯规者、原因和罚分，轨迹中隐藏，结算后出现", async () => {
    const frames = [frame(createSnookerState(15)), frame(foul())];
    await render(frames, { index: 0, motion: true, playing: true });
    expect(host.textContent).toBe("");
    await render(frames);
    expect(visible()).toContain("玩家 1犯规：母球落袋，玩家 2获得 4 分。");
    expect(visible()).toContain("等待玩家 2选择接打方式。");
    expect(host.querySelectorAll("button")).toHaveLength(0);
    expect(host.querySelectorAll("[data-slot=light-notice]")).toHaveLength(2);
    await render(frames, { motion: true, playing: true });
    expect(host.textContent).toBe("");
  });

  it("淡出由回放时间控制，暂停与回退重新可读而无关闭计时器", async () => {
    const frames = [frame(createSnookerState(15)), frame(foul())];
    await render(frames, { playing: true, elapsed: 4.9 });
    expect(visible()).toContain("犯规");
    await act(async () => vi.advanceTimersByTime(20_000));
    expect(visible()).toContain("犯规");
    expect(vi.getTimerCount()).toBe(0);
    await render(frames, { playing: true, elapsed: 5 });
    expect(visible()).toBe("");
    await render(frames, { elapsed: 5 });
    expect(visible()).toContain("犯规");
    await render(frames, { seekVersion: 1, elapsed: 2 });
    expect(visible()).toContain("犯规");
  });

  it("接打后显示 D 区权利，旧记录没有明确选择时不猜测", async () => {
    const previous = foul();
    const current = applySnookerAction(previous, {
      type: "decision",
      choice: "accept",
    });
    const frames = [
      frame(createSnookerState(15)),
      frame(previous),
      {
        ...frame(current),
        presentation: {
          frames: [],
          events: [],
          decision: { seat: 1, choice: "accept" },
        },
      },
    ];
    await render(frames, { index: 2, elapsed: 5 });
    expect(visible()).toContain("玩家 2选择接打。");
    expect(visible()).toContain("玩家 2获得 D 区手中球。");
    frames[2].presentation = undefined;
    await render([...frames], { index: 2, elapsed: 5 });
    expect(visible()).not.toContain("选择接打");
    expect(visible()).toContain("D 区手中球");
  });

  it("斯诺克漏击与两种警告区分犯规者和选择者", async () => {
    const state = foul();
    state.lastScore!.miss = true;
    await render([frame(createSnookerState(15)), frame(state)]);
    expect(visible()).toContain("本杆判为漏击，等待玩家 2选择接打方式。");
    if (state.decision?.kind !== "foul") throw new Error("缺少犯规选择");
    state.decision.warning = "three-miss";
    await render([
      frame(createSnookerState(15)),
      frame(structuredClone(state)),
    ]);
    expect(visible()).toContain("玩家 1可整球直击却连续两次漏击");
    state.decision.warning = "six-red";
    await render([
      frame(createSnookerState(15)),
      frame(structuredClone(state)),
    ]);
    expect(visible()).toContain("玩家 1已原位连续漏击四次。");
  });

  it.each([
    ["return", "玩家 2要求玩家 1从当前球位重打。"],
    ["replace", "玩家 2要求恢复原位重打。"],
    ["anywhere", "玩家 2选择全台手中球。"],
  ] as const)("斯诺克 %s 展示已记录的选择", async (choice, expected) => {
    const previous = foul();
    if (previous.decision?.kind !== "foul") throw new Error("缺少选择");
    previous.decision.replace = {
      balls: previous.balls,
      on: previous.on,
      placementRegion: null,
      freeBall: false,
      nominatedFree: null,
    };
    previous.decision.anywhere = true;
    const current = applySnookerAction(previous, { type: "decision", choice });
    const frames = [
      frame(createSnookerState(15)),
      frame(previous),
      {
        ...frame(current),
        presentation: { frames: [], events: [], decision: { seat: 1, choice } },
      },
    ];
    await render(frames, { index: 2, elapsed: 5 });
    expect(visible()).toContain(expected);
    if (choice === "anywhere")
      expect(visible().match(/全台手中球/g)).toHaveLength(1);
  });

  it("八球自由球、九球两犯警告和三犯终局均按记录显示", async () => {
    const eight = {
      ...createInitialState("eight-ball"),
      shotCount: 1,
      turnSeat: 1,
      ballInHand: true,
      lastOutcome: outcome,
    };
    await render([frame(createInitialState("eight-ball")), frame(eight)]);
    expect(visible()).toContain("玩家 2获得自由球。");
    const nine = {
      ...createNineBallState(),
      shotCount: 2,
      lastOutcome: outcome,
      consecutiveFouls: [2, 0],
      decision: { kind: "warning" as const, seat: 0 },
    };
    await render([frame(createNineBallState()), frame(nine)]);
    expect(visible()).toContain("玩家 1已连续两次犯规，再次连续犯规将判负。");
    await render([
      frame(nine),
      frame({
        ...nine,
        finished: true,
        winnerSeat: 1,
        consecutiveFouls: [3, 0],
        decision: null,
      }),
    ]);
    expect(visible()).toContain("玩家 2获胜。");
    expect(visible()).not.toContain("自由球");
  });

  it("摆球不重置提示起点，相同原因的下一杆仍能再次显示", async () => {
    const current = foul();
    current.decision = null;
    const placed = { ...current, ballInHand: false };
    const next = { ...current, shotCount: 2 };
    const frames = [
      frame(createSnookerState(15)),
      frame(current),
      frame(placed),
      frame(next),
    ];
    expect(billiardsReplayFeedback(frames, 2).index).toBe(1);
    await render(frames, { index: 2, playing: true, elapsed: 6 });
    expect(visible()).toBe("");
    await render(frames, { index: 3, playing: true, elapsed: 7 });
    expect(visible()).toContain("犯规");
  });

  it("九球重摆清零杆数后仍显示实际选择且摆球不重新计时", async () => {
    const played = { ...createNineBallState(), shotCount: 1 };
    const pending = applyNineBallAction(played, { type: "propose-stalemate" });
    const reracked = applyNineBallAction(pending, {
      type: "decision",
      choice: "rerack",
    });
    const frames = [
      frame(createNineBallState()),
      frame(played),
      frame(pending),
      {
        ...frame(reracked),
        presentation: {
          frames: [],
          events: [],
          decision: { seat: 1, choice: "rerack" },
        },
      },
      frame({ ...reracked, ballInHand: false, placementRegion: null }),
    ];
    await render(frames, { index: 3, elapsed: 7 });
    expect(visible()).toBe("玩家 2同意重摆。");
    expect(billiardsReplayFeedback(frames, 4).index).toBe(3);
    await render(frames, { index: 4, elapsed: 11, playing: true });
    expect(visible()).toBe("");
  });

  it("英文说明保留犯规身份与罚分且没有操作指令", async () => {
    await render([frame(createSnookerState(15)), frame(foul())], {}, "en");
    expect(visible()).toContain(
      "Foul by Player 1: cue ball potted. 4 points awarded to Player 2.",
    );
    expect(visible()).toContain("Player 2");
    expect(visible()).not.toContain("[object Object]");
    expect(visible()).not.toContain("拖动");
  });
});
