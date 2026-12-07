import { describe, expect, it } from "vitest";

import { formatReplayTime, ReplayTimeline } from "./timing";
import type { ReplayDocument } from "./types";

function replay(times: (number | undefined)[]): ReplayDocument {
  return {
    version: 1,
    id: "timing",
    gameId: "gomoku",
    rulesVersion: 1,
    views: [0],
    defaultView: 0,
    complete: true,
    finishedAt: 100,
    frames: times.map((atMs, index) => ({
      atMs,
      positions: [index],
      activeSeat: null,
      finished: index === times.length - 1,
    })),
  };
}

describe("回放真实时间轴", () => {
  it("旧记录按固定间隔兼容，缺失时间只影响对应区间", () => {
    const timeline = new ReplayTimeline(
      replay([undefined, undefined, 5000, 12_000]),
    );
    expect(timeline.original).toBe(false);
    expect(timeline.waits).toEqual([0.9, 0.9, 7]);
    expect(timeline.total).toBeCloseTo(8.8);
    expect(timeline.locate(3.8).index).toBe(2);
    expect(timeline.locate(3.8).time).toBeCloseTo(2);
  });

  it("台球最后的下沉仍属于实际表现，结束后才到终局", () => {
    const document = replay([1000, 4000]);
    document.gameId = "billiards";
    document.frames[1].presentation = {
      frames: [
        { t: 0, balls: [] },
        { t: 1, balls: [] },
      ],
      events: [
        {
          type: "pocket",
          t: 0.95,
          ball: 1,
          pocket: 0,
          x: 0,
          y: 0,
          vx: 0,
          vy: 0,
        },
      ],
    };
    const timeline = new ReplayTimeline(document);
    expect(timeline.total).toBeCloseTo(4.37);
    expect(timeline.locate(4.2).index).toBe(0);
    expect(timeline.locate(4.37).index).toBe(1);
  });

  it("长等待完整保留，进度可定位到恢复前后的真实间隔", () => {
    const timeline = new ReplayTimeline(replay([1000, 1000 + 86400_000]));
    expect(timeline.total).toBe(86400);
    expect(timeline.locate(43_200)).toEqual({ index: 0, time: 43_200 });
    expect(formatReplayTime(43_200)).toBe("12:00:00");
    expect(formatReplayTime(65)).toBe("1:05");
  });
});
