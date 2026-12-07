import { describe, expect, it } from "vitest";

import { ReplayRecorder } from "./recorder";
import { ReplayRepository } from "./repository";
import type { ReplayStorage } from "./storage";
import {
  type ReplayDocument,
  replayDocumentSchema,
  type ReplayFrame,
} from "./types";

function fixture() {
  const records = new Map<string, ReplayDocument>();
  const storage: ReplayStorage = {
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
  };
  const repository = new ReplayRepository(storage);
  const frame = (value: number, finished = false): ReplayFrame => ({
    positions: [value],
    activeSeat: finished ? null : 0,
    finished,
  });
  const seed = {
    id: "match",
    gameId: "gomoku" as const,
    rulesVersion: 1,
    views: [0],
    defaultView: 0,
    frames: [frame(0)],
    complete: true,
  };
  return { records, storage, repository, frame, seed };
}

describe("对局回放录制", () => {
  it("记录有效操作时点，悔棋保留最终分支时间，恢复衔接真实间隔", async () => {
    const f = fixture();
    let now = 1000;
    const recorder = new ReplayRecorder(
      f.seed,
      false,
      f.repository,
      false,
      undefined,
      () => now,
    );
    now = 3000;
    recorder.record(1, f.frame(1));
    now = 5000;
    recorder.record(2, f.frame(2));
    recorder.truncate(1);
    now = 8000;
    recorder.record(2, f.frame(20));
    await recorder.flush();
    expect(f.records.get("match")?.frames.map((frame) => frame.atMs)).toEqual([
      1000, 3000, 8000,
    ]);
    now = 20_000;
    const restored = new ReplayRecorder(
      { ...f.seed, frames: [f.frame(0), f.frame(1), f.frame(20)] },
      true,
      f.repository,
      false,
      undefined,
      () => now,
    );
    now = 22_000;
    restored.record(3, f.frame(30, true));
    await restored.flush();
    expect(f.records.get("match")?.frames.map((frame) => frame.atMs)).toEqual([
      1000, 3000, 8000, 22_000,
    ]);
  });

  it("发生时间早于计算完成时间，时钟回拨不会产生负间隔", async () => {
    const f = fixture();
    const recorder = new ReplayRecorder(
      f.seed,
      false,
      f.repository,
      false,
      undefined,
      () => 1000,
    );
    recorder.record(1, f.frame(1), 3000);
    recorder.record(2, f.frame(2), 2000);
    recorder.record(3, f.frame(3, true), 5000);
    await recorder.flush();
    expect(f.records.get("match")?.frames.map((frame) => frame.atMs)).toEqual([
      1000, 3000, 3000, 5000,
    ]);
    expect(
      replayDocumentSchema.safeParse({
        ...f.records.get("match"),
        frames: [
          { ...f.frame(0), atMs: 2000 },
          { ...f.frame(1, true), atMs: 1000 },
        ],
      }).success,
    ).toBe(false);
  });

  it("还没走第一步就恢复存档，仍保留原始开局时间", async () => {
    const f = fixture();
    const initial = new ReplayRecorder(
      f.seed,
      false,
      f.repository,
      false,
      undefined,
      () => 1000,
    );
    await initial.flush();
    const restored = new ReplayRecorder(
      f.seed,
      true,
      f.repository,
      false,
      undefined,
      () => 9000,
    );
    restored.record(1, f.frame(1, true));
    await restored.flush();
    expect(f.records.get("match")?.frames.map((frame) => frame.atMs)).toEqual([
      1000, 9000,
    ]);
  });

  it("进行中仅保存草稿，规则终局才发布可回放状态", async () => {
    const f = fixture();
    const recorder = new ReplayRecorder(f.seed, false, f.repository);
    recorder.record(1, f.frame(1));
    await recorder.flush();
    expect(f.records.get("match")?.finishedAt).toBeNull();
    expect(f.repository.status("match")).toBeUndefined();
    recorder.record(2, f.frame(2, true));
    await recorder.flush();
    expect(f.repository.status("match")).toBe("ready");
    expect(replayDocumentSchema.safeParse(f.records.get("match")).success).toBe(
      true,
    );
  });

  it("悔棋后仅保留最终分支，恢复录制沿用同一记录", async () => {
    const f = fixture();
    const recorder = new ReplayRecorder(f.seed, false, f.repository);
    recorder.record(1, f.frame(1));
    recorder.record(2, f.frame(2));
    recorder.truncate(1);
    await recorder.flush();
    const restored = new ReplayRecorder(
      { ...f.seed, frames: [f.frame(0), f.frame(1)] },
      true,
      f.repository,
    );
    restored.record(2, f.frame(20, true));
    await restored.flush();
    expect(
      f.records.get("match")?.frames.map((frame) => frame.positions[0]),
    ).toEqual([0, 1, 20]);
  });

  it("轨迹缺失的台球旧存档不发布完整回放", async () => {
    const f = fixture();
    const recorder = new ReplayRecorder(
      { ...f.seed, gameId: "billiards", frames: [f.frame(0), f.frame(1)] },
      true,
      f.repository,
      true,
    );
    recorder.record(2, f.frame(2, true));
    await recorder.flush();
    expect(f.repository.status("match")).toBe("incomplete");
    expect(f.records.has("match")).toBe(false);
  });

  it("清理阻止旧录制和迟到写入复活", async () => {
    const f = fixture();
    const recorder = new ReplayRecorder(f.seed, false, f.repository);
    recorder.record(1, f.frame(1, true));
    await f.repository.remove(["match"]);
    await recorder.flush();
    recorder.record(2, f.frame(2, true));
    await recorder.flush();
    expect(f.records.size).toBe(0);
    expect(f.repository.status("match")).toBeUndefined();
  });

  it("归档失败保留显式重试，重试成功才发布入口", async () => {
    const f = fixture();
    const original = f.storage.write;
    f.storage.write = async () => {
      throw new Error("disk");
    };
    const recorder = new ReplayRecorder(f.seed, false, f.repository);
    recorder.record(1, f.frame(1, true));
    await expect(recorder.flush()).rejects.toThrow("disk");
    expect(f.repository.status("match")).toBe("failed");
    f.storage.write = original;
    await f.repository.retry("match");
    expect(f.repository.status("match")).toBe("ready");
  });

  it("结构校验拒绝非终局归档和越界视野", () => {
    const f = fixture();
    expect(
      replayDocumentSchema.safeParse({ ...f.seed, version: 1, finishedAt: 1 })
        .success,
    ).toBe(false);
    expect(
      replayDocumentSchema.safeParse({
        ...f.seed,
        version: 1,
        finishedAt: null,
        defaultView: 1,
      }).success,
    ).toBe(false);
  });

  it("读取失败可显式重试，恢复过程中悔棋保留正确分支", async () => {
    const f = fixture();
    const initial = new ReplayRecorder(f.seed, false, f.repository);
    initial.record(1, f.frame(1));
    initial.record(2, f.frame(2));
    await initial.flush();
    const read = f.storage.read;
    f.storage.read = async () => {
      throw new Error("read failed");
    };
    const restored = new ReplayRecorder(
      { ...f.seed, frames: [f.frame(0), f.frame(1), f.frame(2)] },
      true,
      f.repository,
    );
    restored.truncate(1);
    restored.record(2, f.frame(9, true));
    await expect(restored.flush()).rejects.toThrow("read failed");
    expect(f.repository.status("match")).toBe("failed");
    f.storage.read = read;
    await f.repository.retry("match");
    expect(
      f.records.get("match")?.frames.map((frame) => frame.positions[0]),
    ).toEqual([0, 1, 9]);
    expect(f.repository.status("match")).toBe("ready");
  });

  it("运行期超限停止录制并保留不完整状态", async () => {
    const f = fixture();
    const recorder = new ReplayRecorder(
      f.seed,
      false,
      f.repository,
      false,
      500,
    );
    recorder.record(1, { ...f.frame(1), presentation: "x".repeat(500) });
    recorder.record(2, f.frame(2, true));
    await recorder.flush();
    expect(f.repository.status("match")).toBe("incomplete");
    expect(f.records.get("match")?.finishedAt).not.toBeTypeOf("number");
  });

  it("容量淘汰使旧录制失效，后续步骤不能复活附件", async () => {
    const f = fixture();
    const recorder = new ReplayRecorder(f.seed, false, f.repository);
    await recorder.flush();
    f.storage.write = async () => {
      f.records.delete("match");
      return ["match"];
    };
    await f.repository.write({
      ...f.seed,
      id: "other",
      version: 1,
      finishedAt: null,
    });
    expect(f.repository.status("match")).toBe("evicted");
    recorder.record(1, f.frame(1, true));
    await recorder.flush();
    expect(f.records.has("match")).toBe(false);
    expect(f.repository.status("match")).toBe("evicted");
  });
});
