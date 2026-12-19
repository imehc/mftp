import { describe, expect, it } from "vitest";

import { createNineBallState } from "../../billiards/rules/nine-ball";
import { createBilliardsGame } from "../../billiards/rules/rules";
import { createSnookerState } from "../../billiards/rules/snooker";
import type {
  BilliardsMove,
  BilliardsState,
  NineBallDecision,
  SnookerState,
} from "../../billiards/types";
import type { ReplayDocument, ReplayFrame } from "../types";
import { validateReplay } from "../validation";
import { validBilliardsDecision } from "./billiards-decision";

const simulate = () => {
  throw new Error("不应运行物理模拟");
};

function frame(state: BilliardsState): ReplayFrame {
  return {
    positions: [state],
    activeSeat: state.finished ? null : state.turnSeat,
    finished: state.finished,
  };
}

function snooker(): SnookerState {
  return {
    ...createSnookerState(15),
    decision: {
      kind: "foul",
      seat: 1,
      shooter: 0,
      replace: null,
      anywhere: true,
      warning: null,
    },
  };
}

describe("台球公开选择表现", () => {
  it.each(["accept", "return", "anywhere"] as const)(
    "斯诺克 %s 只记录规则接受的选择且归档校验前后局面",
    async (choice) => {
      const state = snooker();
      const game = createBilliardsGame("snooker", simulate);
      const result = await game.applyMove(
        state,
        { type: "decision", choice },
        1,
      );
      expect(result.presentation.decision).toEqual({ seat: 1, choice });
      expect(
        validBilliardsDecision(
          state,
          result.state,
          result.presentation.decision,
        ),
      ).toBe(true);
      const terminal = await game.applyMove(
        result.state,
        { type: "concede" },
        game.currentSeat(result.state)!,
      );
      const replay: ReplayDocument = {
        version: 1,
        id: "decision",
        gameId: "billiards",
        rulesVersion: 1,
        views: [0],
        defaultView: 0,
        complete: true,
        finishedAt: 1,
        frames: [
          frame(state),
          { ...frame(result.state), presentation: result.presentation },
          { ...frame(terminal.state), presentation: terminal.presentation },
        ],
      };
      await expect(validateReplay(replay)).resolves.toBe(replay);
      const invalid = structuredClone(replay);
      (
        invalid.frames[1].presentation as typeof result.presentation
      ).decision!.seat = 0;
      await expect(validateReplay(invalid)).rejects.toThrow();
      delete result.presentation.decision;
      // 旧归档缺少明确选择仍可读取，但不会据此猜测选择。
      replay.frames[1].presentation = result.presentation;
      await expect(validateReplay(replay)).resolves.toBe(replay);
    },
  );

  it.each([
    [{ kind: "push-out", seat: 1, shooter: 0 }, "return"],
    [{ kind: "illegal-break", seat: 1, shooter: 0 }, "accept"],
    [{ kind: "warning", seat: 0 }, "acknowledge"],
    [{ kind: "stalemate", seat: 1, proposer: 0 }, "rerack"],
    [{ kind: "stalemate", seat: 1, proposer: 0 }, "decline"],
  ] satisfies [
    NineBallDecision,
    Extract<BilliardsMove, { type: "decision" }>["choice"],
  ][])("九球 %o 的 %s 选择保持真实规则结果", async (decision, choice) => {
    const previous = { ...createNineBallState(), decision };
    const game = createBilliardsGame("nine-ball", simulate);
    const result = await game.applyMove(
      previous,
      { type: "decision", choice },
      decision.seat,
    );
    expect(result.presentation.decision).toEqual({
      seat: decision.seat,
      choice,
    });
    expect(
      validBilliardsDecision(
        previous,
        result.state,
        result.presentation.decision,
      ),
    ).toBe(true);
  });

  it("九球僵局重摆清零杆数后可读取完整及旧归档，拒绝伪造重置", async () => {
    const initial = createNineBallState();
    const played = { ...initial, shotCount: 1, breakDone: true };
    const game = createBilliardsGame("nine-ball", simulate);
    const pending = await game.applyMove(
      played,
      { type: "propose-stalemate" },
      0,
    );
    const reracked = await game.applyMove(
      pending.state,
      { type: "decision", choice: "rerack" },
      1,
    );
    const terminal = {
      ...reracked.state,
      shotCount: 1,
      finished: true,
      winnerSeat: 1,
    };
    const replay: ReplayDocument = {
      version: 1,
      id: "rerack",
      gameId: "billiards",
      rulesVersion: 1,
      views: [0],
      defaultView: 0,
      complete: true,
      finishedAt: 1,
      frames: [
        frame(initial),
        {
          ...frame(played),
          presentation: { frames: [{ t: 0, balls: [] }], events: [] },
        },
        { ...frame(pending.state), activeSeat: 1 },
        { ...frame(reracked.state), presentation: reracked.presentation },
        {
          ...frame(terminal),
          presentation: { frames: [{ t: 0, balls: [] }], events: [] },
        },
      ],
    };
    expect(reracked.state.shotCount).toBe(0);
    await expect(validateReplay(replay)).resolves.toBe(replay);
    delete reracked.presentation.decision;
    await expect(validateReplay(replay)).resolves.toBe(replay);
    const forged = structuredClone(replay);
    const position = forged.frames[3].positions[0] as typeof initial;
    position.rackSeed += 1;
    await expect(validateReplay(forged)).rejects.toThrow();
    const unsolicited = structuredClone(replay);
    unsolicited.frames.splice(2, 1);
    await expect(validateReplay(unsolicited)).rejects.toThrow();
  });

  it("拒绝越权座位、无待选项、伪造局面与额外原始输入", async () => {
    const previous = snooker();
    const game = createBilliardsGame("snooker", simulate);
    const { state } = await game.applyMove(
      previous,
      { type: "decision", choice: "accept" },
      1,
    );
    for (const result of [
      null,
      { seat: 0, choice: "accept" },
      { seat: 1, choice: "rerack" },
      { seat: 1, choice: "accept", move: { type: "shot" } },
    ])
      expect(validBilliardsDecision(previous, state, result)).toBe(false);
    expect(
      validBilliardsDecision(createSnookerState(15), state, {
        seat: 1,
        choice: "accept",
      }),
    ).toBe(false);
    expect(
      validBilliardsDecision(
        previous,
        { ...state, turnSeat: 0 },
        { seat: 1, choice: "accept" },
      ),
    ).toBe(false);
    expect(
      validBilliardsDecision(undefined, state, { seat: 1, choice: "accept" }),
    ).toBe(false);
  });
});
