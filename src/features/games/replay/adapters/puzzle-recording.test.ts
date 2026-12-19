import { describe, expect, it } from "vitest";

import { ReplayRepository } from "../repository";
import type { ReplayDocument } from "../types";
import { PuzzleRecording } from "./puzzle-recording";

function fixture() {
  const records = new Map<string, ReplayDocument>();
  const repository = new ReplayRepository({
    async read(id) {
      return structuredClone(records.get(id));
    },
    async write(record) {
      records.set(record.id, structuredClone(record));
      return [];
    },
    async remove(ids) {
      ids.forEach((id) => records.delete(id));
    },
    async clear() {
      records.clear();
    },
  });
  return { records, repository };
}

describe("谜题完整录制", () => {
  it("撤销窗口超过五百步并恢复后，仍保留初始局面至终局", async () => {
    const { records, repository } = fixture();
    const apply = (state: number, move: number) => state + move;
    let recorder = new PuzzleRecording("magic-cube", apply, repository);
    let data = {
      id: "long",
      base: 0,
      moves: [] as number[],
      cursor: 0,
      offset: 0,
      completed: false,
    };
    recorder.sync(data, 0);
    for (let step = 1; step <= 550; step++) {
      data = { ...data, moves: [...data.moves, 1], cursor: data.cursor + 1 };
      if (data.moves.length > 500)
        data = {
          ...data,
          base: data.base + 1,
          offset: data.offset + 1,
          moves: data.moves.slice(1),
          cursor: 500,
        };
      recorder.sync(data, step, 1);
    }
    await recorder.flush();
    expect(records.get("long")?.frames).toHaveLength(551);
    recorder = new PuzzleRecording("magic-cube", apply, repository);
    recorder.sync(data, 550);
    recorder.sync({ ...data, cursor: 499 }, 549, -1);
    recorder.sync({ ...data, completed: true }, 559, 10);
    await recorder.flush();
    const final = records.get("long")!;
    expect(final.frames).toHaveLength(551);
    expect(final.frames[0].positions).toEqual([0]);
    expect(final.frames.at(-2)?.positions).toEqual([549]);
    expect(final.frames.at(-1)?.positions).toEqual([559]);
    expect(final.finishedAt).not.toBeNull();
  });

  it("旧谜题存档丢失前缀时不会把末尾五百步标为完整", async () => {
    const { repository } = fixture();
    const recorder = new PuzzleRecording(
      "sliding-puzzle",
      (state: number, move: number) => state + move,
      repository,
    );
    recorder.sync(
      {
        id: "old",
        base: 500,
        moves: [1],
        cursor: 1,
        offset: 500,
        completed: false,
      },
      501,
    );
    recorder.sync(
      {
        id: "old",
        base: 500,
        moves: [1, 1],
        cursor: 2,
        offset: 500,
        completed: true,
      },
      502,
      1,
    );
    await recorder.flush();
    expect(repository.status("old")).not.toBe("ready");
  });
});
