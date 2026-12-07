import { afterEach, describe, expect, it, vi } from "vitest";

import { LocalController } from "../engine/controllers";
import { MatchRunner } from "../engine/match";
import type { GameDefinition } from "../engine/types";
import { replayRepository } from "./repository";
import type { ReplayDocument } from "./types";

vi.mock("./repository", () => ({
  replayRepository: {
    guard: () => () => true,
    write: vi.fn(() => Promise.resolve()),
  },
}));
vi.mock("./finished-record", () => ({ recordFinishedMatch: vi.fn() }));

afterEach(() => {
  vi.restoreAllMocks();
});

describe("有效操作时间采集边界", () => {
  it("记录输入发生时间，规则计算和表现的等待不会改写原时间", async () => {
    let now = 1000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    let resolve!: (result: { state: number; presentation: undefined }) => void;
    const game: GameDefinition<number, number> = {
      id: "gomoku",
      version: 1,
      seatCount: 1,
      observe: (state) => state,
      currentSeat: () => 0,
      outcome: (state) => (state ? { kind: "draw" } : null),
      isFinished: (state) => !!state,
      applyMove: () =>
        new Promise((done) => {
          resolve = done;
        }),
    };
    const local = new LocalController<number, number>();
    const runner = new MatchRunner(game, 0, [local], {
      onMoveResolved: () => {
        now = 15_000;
      },
    });
    runner.enableRecording({ kind: "hotseat" });
    runner.start();
    try {
      now = 3000;
      local.submit(1);
      await Promise.resolve();
      now = 9000;
      resolve({ state: 1, presentation: undefined });
      await vi.waitFor(() => {
        const writes = vi
          .mocked(replayRepository.write)
          .mock.calls.map(([record]) => record as ReplayDocument);
        const terminal = writes.find(
          (record) => record.frames.at(-1)?.finished,
        );
        expect(terminal?.frames.map((frame) => frame.atMs)).toEqual([
          1000, 3000,
        ]);
      });
    } finally {
      runner.dispose();
    }
  });
});
