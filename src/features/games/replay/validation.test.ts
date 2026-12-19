import { describe, expect, it } from "vitest";

import { ensurePhysicsReady, simulateShot } from "../billiards/physics/physics";
import { equipmentForState } from "../billiards/physics/placement";
import { createNineBallState } from "../billiards/rules/nine-ball";
import {
  createBilliardsGame,
  createInitialState,
} from "../billiards/rules/rules";
import { createSnookerState } from "../billiards/rules/snooker";
import type { BilliardsState } from "../billiards/types";
import { chessGame, createChessState } from "../chess/rules";
import type { GameDefinition } from "../engine/types";
import { createInitialGoState, goGame } from "../go/rules";
import { createInitialGomokuState, gomokuGame } from "../gomoku/rules";
import { applyMove, createCube, inverseMove } from "../magic-cube/engine";
import {
  createInitialReversiState,
  legalMoves,
  reversiGame,
} from "../reversi/rules";
import { createSolved, moveTile } from "../sliding-puzzle/engine";
import { createInitialXiangqiState, xiangqiGame } from "../xiangqi/rules";
import { encodeReplay } from "./storage";
import type { ReplayDocument, ReplayFrame, ReplayGameId } from "./types";
import { validateReplay } from "./validation";

function document(gameId: ReplayGameId, frames: ReplayFrame[]): ReplayDocument {
  return {
    version: 1,
    id: "validation",
    gameId,
    rulesVersion: 1,
    views: [0],
    defaultView: 0,
    complete: true,
    finishedAt: 1,
    frames,
  };
}

async function timeline<S, M, P>(
  game: GameDefinition<S, M, P>,
  initial: S,
  moves: M[],
) {
  let state = initial;
  const frame = (): ReplayFrame => ({
    positions: [state],
    activeSeat: game.currentSeat(state),
    finished: game.isFinished(state),
  });
  const frames = [frame()];
  for (const move of moves) {
    state = (await game.applyMove(state, move, game.currentSeat(state)!)).state;
    frames.push(frame());
  }
  const result = document(game.id as ReplayGameId, frames);
  expect(frames.at(-1)?.finished).toBe(true);
  await expect(validateReplay(result)).resolves.toBe(result);
  return result;
}

describe("真实游戏局面的回放兼容", () => {
  it("三种台球和练习的实际终杆轨迹可归档，缺失轨迹被拒绝", async () => {
    await ensurePhysicsReady();
    for (const variant of [
      "eight-ball",
      "nine-ball",
      "snooker",
      "practice",
    ] as const) {
      // 隔离残局夹具验证真实模拟输出及清彩终局，不冒充从开局打完的一局。
      let state: BilliardsState =
        variant === "nine-ball"
          ? createNineBallState()
          : variant === "snooker"
            ? createSnookerState(15)
            : createInitialState(variant);
      const target =
        variant === "nine-ball" ? 9 : variant === "snooker" ? 7 : 8;
      const equipment = equipmentForState(state);
      state = {
        ...state,
        breakDone: true,
        balls: state.balls.map((ball) => ({
          ...ball,
          potted: ball.id !== 0 && ball.id !== target,
          x: 0,
          y: equipment.tableHeight / 2 - (ball.id === target ? 0.055 : 0.45),
        })),
      };
      if (state.variant === "eight-ball")
        state = { ...state, openTable: false, groups: ["solids", "stripes"] };
      if (state.variant === "nine-ball")
        state = { ...state, placementRegion: null };
      if (state.variant === "snooker")
        state = {
          ...state,
          placementRegion: null,
          on: { kind: "clearance", color: 7 },
          scores: [10, 3],
        };
      const game = createBilliardsGame(variant, (balls, shot) =>
        simulateShot(balls, shot, false, equipment),
      );
      const result = await game.applyMove(
        state,
        { type: "shot", angle: Math.PI / 2, power: 0.24, followDraw: 0 },
        0,
      );
      expect(result.state.finished).toBe(true);
      const replay = document("billiards", [
        { positions: [state], activeSeat: 0, finished: false },
        {
          positions: [result.state],
          presentation: result.presentation,
          activeSeat: null,
          finished: true,
        },
      ]);
      await expect(validateReplay(replay)).resolves.toBe(replay);
      replay.frames[1].presentation = undefined;
      await expect(validateReplay(replay)).rejects.toThrow();
    }
  });

  it("五子棋连五、围棋停手和象棋重复局面结束均可归档", async () => {
    await timeline(
      gomokuGame,
      createInitialGomokuState(),
      Array.from({ length: 9 }, (_, i) => ({
        row: i % 2 ? 8 : 7,
        col: 4 + Math.floor(i / 2),
      })),
    );
    await timeline(goGame, createInitialGoState(9), [
      { kind: "play", row: 4, col: 4 },
      { kind: "pass" },
      { kind: "pass" },
    ]);
    await timeline(
      xiangqiGame,
      createInitialXiangqiState(),
      Array.from({ length: 2 }, () => [
        { from: 82, to: 65 },
        { from: 1, to: 20 },
        { from: 65, to: 82 },
        { from: 20, to: 1 },
      ]).flat(),
    );
  });

  it("黑白棋完整翻子流程与国际象棋将杀均可归档", async () => {
    let state = createInitialReversiState();
    const moves = [];
    while (!state.finished) {
      const move = legalMoves(state)[0];
      moves.push(move);
      state = (await reversiGame.applyMove(state, move, state.turnSeat)).state;
    }
    await timeline(reversiGame, createInitialReversiState(), moves);
    await timeline(chessGame, createChessState(), [
      { type: "move", from: "f2", to: "f3" },
      { type: "move", from: "e7", to: "e5" },
      { type: "move", from: "g2", to: "g4" },
      { type: "move", from: "d8", to: "h4" },
    ]);
  });

  it("谜题合法终局可读取，魔方损坏转动记录被拒绝", async () => {
    const solved = createSolved(3);
    const puzzle = document("sliding-puzzle", [
      { positions: [moveTile(solved, 8)], activeSeat: 0, finished: false },
      { positions: [solved], activeSeat: null, finished: true },
    ]);
    await expect(validateReplay(puzzle)).resolves.toBe(puzzle);
    const cube = createCube(3),
      move = { axis: 0, layer: 2, turns: 1 } as const;
    const replay = document("magic-cube", [
      { positions: [applyMove(cube, move)], activeSeat: 0, finished: false },
      {
        positions: [cube],
        presentation: inverseMove(move),
        activeSeat: null,
        finished: true,
      },
    ]);
    await expect(validateReplay(replay)).resolves.toBe(replay);
    replay.frames[1].presentation = { ...move, layer: 99 };
    await expect(validateReplay(replay)).rejects.toThrow();
  });

  it("七阶魔方六百步快照的压缩体积处于单局预算内", async () => {
    let cube = applyMove(createCube(7), { axis: 1, layer: 0, turns: 1 });
    const frames: ReplayFrame[] = [];
    for (let index = 0; index < 600; index++) {
      cube = applyMove(cube, {
        axis: (index % 3) as 0 | 1 | 2,
        layer: index % 7,
        turns: 1,
      });
      frames.push({ positions: [cube], activeSeat: 0, finished: false });
    }
    const replay = document("magic-cube", frames);
    replay.finishedAt = null;
    expect(JSON.stringify(replay).length * 2).toBeLessThan(32 * 1024 * 1024);
    const encoded = await encodeReplay(replay);
    expect(encoded.bytes).toBeLessThan(16 * 1024 * 1024);
  });
});
