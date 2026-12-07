import type { BilliardsPresentation } from "../billiards/types";
import type { ReplayDocument, ReplayFrame } from "./types";

function trajectoryDuration(frame: ReplayFrame): number {
  const presentation = frame.presentation as BilliardsPresentation | undefined;
  if (!presentation?.frames?.length) return 0;
  const end = presentation.frames.at(-1)!.t;
  const pocketEnd = presentation.events.reduce(
    (last, event) =>
      event.type === "pocket" ? Math.max(last, event.t + 0.42) : last,
    0,
  );
  return Math.max(end, pocketEnd);
}

/** 每个区间由等待和下一次实际表现组成，局面仅在区间结束后结算。 */
export class ReplayTimeline {
  readonly starts = [0];
  readonly waits: number[] = [];
  readonly original: boolean;
  readonly total: number;

  constructor(document: ReplayDocument) {
    this.original = document.frames.every((frame) => frame.atMs !== undefined);
    const billiards = document.gameId === "billiards";
    for (let index = 0; index < document.frames.length - 1; index++) {
      const current = document.frames[index];
      const next = document.frames[index + 1];
      const motion = billiards ? trajectoryDuration(next) : 0;
      const timed = current.atMs !== undefined && next.atMs !== undefined;
      const wait = timed
        ? Math.max(
            0,
            (next.atMs! - current.atMs!) / 1000 -
              (billiards ? trajectoryDuration(current) : 0),
          )
        : motion
          ? 0
          : 0.9;
      this.waits.push(wait);
      this.starts.push(
        this.starts[index] +
          wait +
          (timed ? motion : motion ? Math.max(0.6, motion) : 0),
      );
    }
    this.total = this.starts.at(-1)!;
  }

  duration(index: number): number {
    return (this.starts[index + 1] ?? this.total) - this.starts[index];
  }

  locate(seconds: number): { index: number; time: number } {
    const target = Math.max(0, Math.min(this.total, seconds));
    let low = 0;
    let high = this.starts.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      // 毫秒转秒后连续累加会有浮点误差，不把恰好到达边界留在上一手。
      if (this.starts[middle] <= target + 1e-7) low = middle + 1;
      else high = middle;
    }
    const index = Math.max(0, low - 1);
    return { index, time: Math.max(0, target - this.starts[index]) };
  }
}

export function formatReplayTime(seconds: number): string {
  const whole = Math.floor(Math.max(0, seconds));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor(whole / 60) % 60;
  const rest = String(whole % 60).padStart(2, "0");
  return hours
    ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}`
    : `${minutes}:${rest}`;
}
