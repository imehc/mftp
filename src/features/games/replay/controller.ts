import { ReplayTimeline } from "./timing";
import type { ReplayDocument } from "./types";

export interface ReplayClock {
  request(callback: (now: number) => void): number;
  cancel(handle: number): void;
}

const browserClock: ReplayClock = {
  request: (callback) => requestAnimationFrame(callback),
  cancel: (handle) => cancelAnimationFrame(handle),
};

export class ReplayController {
  private snapshot = {
    index: 0,
    time: 0,
    playing: false,
    speed: 1,
    animate: false,
    seekVersion: 0,
  };
  private listeners = new Set<() => void>();
  private handle: number | null = null;
  private last: number | null = null;
  private disposed = false;
  readonly timeline: ReplayTimeline;

  constructor(
    readonly document: ReplayDocument,
    private clock = browserClock,
  ) {
    this.timeline = new ReplayTimeline(document);
  }

  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private publish(patch: Partial<typeof this.snapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.listeners) listener();
  }

  duration(index = this.snapshot.index): number {
    return this.timeline.duration(index);
  }

  elapsed(): number {
    return this.timeline.starts[this.snapshot.index] + this.snapshot.time;
  }

  presentationTime(
    index = this.snapshot.index,
    time = this.snapshot.time,
  ): number | null {
    const wait = this.timeline.waits[index];
    return wait !== undefined && time >= wait ? time - wait : null;
  }

  play = () => {
    if (this.disposed || this.snapshot.playing) return;
    if (this.snapshot.index >= this.document.frames.length - 1) this.seek(0);
    if (this.document.frames.length < 2) return;
    this.last = null;
    this.publish({ playing: true });
    this.handle = this.clock.request(this.tick);
  };

  pause = () => {
    if (this.handle !== null) this.clock.cancel(this.handle);
    this.handle = null;
    this.last = null;
    if (this.snapshot.playing) this.publish({ playing: false });
  };

  toggle = () => {
    if (this.snapshot.playing) this.pause();
    else this.play();
  };

  seek = (value: number, time = 0) => {
    this.pause();
    if (!Number.isFinite(value) || !Number.isFinite(time)) return;
    const index = Math.max(
      0,
      Math.min(this.document.frames.length - 1, Math.floor(value)),
    );
    this.publish({
      index,
      time:
        index < this.document.frames.length - 1
          ? Math.max(0, Math.min(this.duration(index), time))
          : 0,
      animate: false,
      seekVersion: this.snapshot.seekVersion + 1,
    });
  };

  seekTime = (seconds: number) => {
    if (!Number.isFinite(seconds)) return;
    const { index, time } = this.timeline.locate(seconds);
    this.seek(index, time);
  };

  step = (delta: number) => {
    if (this.document.gameId === "billiards") {
      const shot = (index: number) =>
        (this.document.frames[index].positions[0] as { shotCount: number })
          .shotCount;
      const current = this.snapshot.index;
      if (delta < 0 && this.snapshot.time > 0) {
        this.seek(current);
        return;
      }
      let index = current + Math.sign(delta);
      while (
        index > 0 &&
        index < this.document.frames.length - 1 &&
        shot(index) === shot(current)
      )
        index += Math.sign(delta);
      this.seek(index);
      return;
    }
    this.seek(this.snapshot.index + delta);
  };

  setSpeed = (speed: number) => {
    if ([0.5, 1, 2, 4].includes(speed)) this.publish({ speed });
  };

  private tick = (now: number) => {
    this.handle = null;
    if (!this.snapshot.playing || this.disposed) return;
    const elapsed = this.last === null ? 0 : Math.max(0, now - this.last);
    this.last = now;
    const next = this.timeline.locate(
      this.elapsed() + (elapsed * this.snapshot.speed) / 1000,
    );
    const changed = next.index !== this.snapshot.index;
    this.publish({
      ...next,
      playing: next.index < this.document.frames.length - 1,
      animate: changed
        ? next.index === this.snapshot.index + 1
        : this.snapshot.animate,
    });
    if (this.snapshot.playing) this.handle = this.clock.request(this.tick);
  };

  dispose() {
    this.pause();
    this.disposed = true;
    this.listeners.clear();
  }
}
