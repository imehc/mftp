import { describe, expect, it } from "vitest";

import { type ReplayClock, ReplayController } from "./controller";
import type { ReplayDocument } from "./types";

function fixture(configure?: (document: ReplayDocument) => void) {
  let now = 0;
  let callback: ((time: number) => void) | null = null;
  const clock: ReplayClock = {
    request(next) {
      callback = next;
      return 1;
    },
    cancel() {
      callback = null;
    },
  };
  const document: ReplayDocument = {
    version: 1,
    id: "finished",
    gameId: "gomoku",
    rulesVersion: 1,
    views: [0],
    defaultView: 0,
    complete: true,
    finishedAt: 1,
    frames: [0, 1, 2].map((n) => ({
      positions: [n],
      finished: n === 2,
      activeSeat: n === 2 ? null : 0,
    })),
  };
  configure?.(document);
  const controller = new ReplayController(document, clock);
  return {
    controller,
    advance(milliseconds = 50) {
      now += milliseconds;
      const next = callback;
      callback = null;
      next?.(now);
    },
  };
}

describe("只读回放时钟", () => {
  it("初始暂停，顺播到最后一步自动停止，重新播放回到开局", () => {
    const { controller, advance } = fixture();
    expect(controller.getSnapshot().playing).toBe(false);
    controller.play();
    for (let i = 0; i < 42; i++) advance();
    expect(controller.getSnapshot()).toMatchObject({
      index: 2,
      playing: false,
    });
    controller.play();
    expect(controller.getSnapshot()).toMatchObject({ index: 0, playing: true });
  });

  it("跳步暂停并关闭过渡，倍速只改变播放时钟", () => {
    const { controller, advance } = fixture();
    controller.setSpeed(4);
    controller.play();
    for (let i = 0; i < 6; i++) advance();
    expect(controller.getSnapshot().index).toBe(1);
    controller.seek(0);
    advance();
    expect(controller.getSnapshot()).toMatchObject({
      index: 0,
      playing: false,
      animate: false,
    });
  });

  it("切后台后长时间间隔不补播积压步骤，销毁取消调度", () => {
    const { controller, advance } = fixture();
    controller.play();
    advance();
    // 页面 visibilitychange 会主动暂停；恢复后的第一帧重新建立时钟基点。
    controller.pause();
    advance(60_000);
    expect(controller.getSnapshot().index).toBe(0);
    expect(controller.getSnapshot().time).toBe(0);
    controller.play();
    advance(60_000);
    expect(controller.getSnapshot().time).toBe(0);
    controller.dispose();
    advance(60_000);
    expect(controller.getSnapshot().index).toBe(0);
  });

  it("前台低帧率仍按实际经过时间播放，不因帧间隔较长而拖慢节奏", () => {
    const { controller, advance } = fixture((document) => {
      document.frames.forEach((frame, index) => {
        frame.atMs = index * 1000;
      });
    });
    controller.play();
    advance();
    advance(600);
    advance(600);
    expect(controller.getSnapshot().index).toBe(1);
    expect(controller.elapsed()).toBeCloseTo(1.2);
  });

  it("台球前后导航按杆定位，杆内回退先回到当前杆起点", () => {
    const { controller } = fixture((document) => {
      document.gameId = "billiards";
      document.frames = [0, 0, 1, 1, 2, 2].map((shotCount, index) => ({
        positions: [{ shotCount }],
        activeSeat: 0,
        finished: index === 5,
      }));
    });
    controller.step(1);
    expect(controller.getSnapshot().index).toBe(2);
    controller.seek(2, 0.4);
    controller.step(-1);
    expect(controller.getSnapshot()).toMatchObject({ index: 2, time: 0 });
    controller.step(-1);
    expect(controller.getSnapshot().index).toBe(1);
    controller.step(1);
    controller.step(1);
    expect(controller.getSnapshot().index).toBe(4);
    controller.step(1);
    expect(controller.getSnapshot().index).toBe(5);
  });

  it("真实时间保留不等长等待，倍速缩放，时间定位后暂停", () => {
    const { controller, advance } = fixture((document) => {
      document.frames.forEach((frame, index) => {
        frame.atMs = [1000, 4000, 9000][index];
      });
    });
    expect(controller.timeline.original).toBe(true);
    expect(controller.timeline.total).toBe(8);
    controller.play();
    advance();
    for (let index = 0; index < 59; index++) advance();
    expect(controller.getSnapshot().index).toBe(0);
    advance();
    expect(controller.getSnapshot().index).toBe(1);
    controller.setSpeed(4);
    for (let index = 0; index < 26; index++) advance();
    expect(controller.getSnapshot()).toMatchObject({
      index: 2,
      playing: false,
    });
    controller.seekTime(5);
    expect(controller.getSnapshot()).toMatchObject({
      index: 1,
      time: 2,
      playing: false,
      animate: false,
    });
    expect(controller.elapsed()).toBe(5);
  });

  it("同一时刻和快速连续操作不累加固定间隔，也不丢弃跨步余量", () => {
    const { controller, advance } = fixture((document) => {
      document.frames.forEach((frame, index) => {
        frame.atMs = [1000, 1000, 1020][index];
      });
    });
    controller.play();
    advance();
    expect(controller.getSnapshot().index).toBe(1);
    advance();
    expect(controller.getSnapshot()).toMatchObject({
      index: 2,
      playing: false,
    });
    expect(controller.elapsed()).toBeCloseTo(0.02);
  });

  it("台球先等待真实瞄准间隔，再播放轨迹，不重复计入上一杆时长", () => {
    const { controller } = fixture((document) => {
      document.gameId = "billiards";
      document.frames.forEach((frame, index) => {
        frame.atMs = [1000, 4000, 11000][index];
        frame.positions = [{ shotCount: index }];
        if (index > 0)
          frame.presentation = {
            frames: [
              { t: 0, balls: [] },
              { t: 2, balls: [] },
            ],
            events: [],
          };
      });
    });
    expect(controller.timeline.waits).toEqual([3, 5]);
    expect(controller.timeline.starts).toEqual([0, 5, 12]);
    controller.seekTime(2);
    expect(controller.presentationTime()).toBeNull();
    controller.seekTime(4);
    expect(controller.getSnapshot().index).toBe(0);
    expect(controller.presentationTime()).toBe(1);
    controller.seekTime(6);
    expect(controller.getSnapshot().index).toBe(1);
    expect(controller.presentationTime()).toBeNull();
    controller.seekTime(11);
    expect(controller.presentationTime()).toBe(1);
    controller.seekTime(12);
    expect(controller.getSnapshot().index).toBe(2);
  });
});
