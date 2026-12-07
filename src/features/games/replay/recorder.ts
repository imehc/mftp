import { type ReplayRepository, replayRepository } from "./repository";
import {
  MAX_REPLAY_RECORDING_BYTES,
  type ReplayDocument,
  type ReplayFrame,
} from "./types";

type ReplaySeed = Omit<ReplayDocument, "version" | "finishedAt"> & {
  startIndex?: number;
};

/** 只接收规则/协议边界确认的观察，不依赖舞台挂载或动画完成。 */
export class ReplayRecorder {
  private document: ReplayDocument;
  private valid: () => boolean;
  private restored: Promise<void>;
  private pending: Promise<void> = Promise.resolve();
  private changes: { index: number; frame?: ReplayFrame }[] = [];
  private restoring: boolean;
  private saving = false;
  private dirty = false;
  private seed: ReplaySeed;
  private terminal = false;
  private limited = false;
  private sizes: number[] = [];
  private bufferedBytes = 0;

  constructor(
    seed: ReplaySeed,
    restore = false,
    private repository: ReplayRepository = replayRepository,
    private needsPresentations = false,
    private byteLimit = MAX_REPLAY_RECORDING_BYTES,
    private now = Date.now,
  ) {
    const { startIndex = 0, ...data } = seed;
    this.document = structuredClone({
      ...data,
      complete: data.complete && startIndex === 0,
      version: 1,
      finishedAt: null,
    });
    if (!restore && startIndex === 0 && this.document.frames.length === 1)
      this.document.frames[0].atMs ??= this.now();
    this.valid = repository.guard(seed.id);
    this.seed = seed;
    this.sizes = this.document.frames.map(
      (frame) => JSON.stringify(frame).length * 2,
    );
    this.checkLimit();
    this.restoring = restore;
    this.restored = restore ? this.restore(seed) : Promise.resolve();
    // 读失败仍保留失败状态，绝不将其解释为没有旧录制。
    void this.restored.catch(() => {});
    if (!restore) this.persist();
  }

  private async restore(seed: ReplaySeed) {
    const stored = await this.repository.read(seed.id);
    if (!this.valid()) return;
    if (this.limited) {
      this.restoring = false;
      return;
    }
    const compatible =
      stored?.gameId === seed.gameId &&
      stored.rulesVersion === seed.rulesVersion &&
      JSON.stringify(stored.views) === JSON.stringify(seed.views);
    if (compatible && stored) {
      // 存档与回放分别持久化，以存档步数和局面为准，拒绝串接另一分支。
      const offset = seed.startIndex ?? 0;
      const aligned = seed.frames.every((frame, index) => {
        const prior = stored.frames[offset + index];
        return (
          prior &&
          JSON.stringify(prior.positions) === JSON.stringify(frame.positions)
        );
      });
      if (aligned)
        this.document = {
          ...stored,
          frames: stored.frames.slice(0, offset + seed.frames.length),
          finishedAt: null,
        };
      else if (this.needsPresentations) this.document.complete = false;
    } else if (this.needsPresentations && seed.frames.length > 1)
      this.document.complete = false;
    this.sizes = this.document.frames.map(
      (frame) => JSON.stringify(frame).length * 2,
    );
    this.bufferedBytes = 0;
    this.checkLimit();
    for (const change of this.changes) {
      if (this.limited) break;
      if (change.frame) this.apply(change.index, change.frame);
      else this.trim(change.index);
    }
    this.changes = [];
    this.restoring = false;
  }

  private apply(index: number, frame: ReplayFrame) {
    if (index > this.document.frames.length || index < 0) {
      this.document.complete = false;
      return;
    }
    const previous = this.document.frames[index];
    // 悔棋/恢复对已有步骤的重写保留原时点，新分支只追加新的实际时间。
    frame = {
      ...frame,
      atMs: previous
        ? previous.atMs
        : Math.max(this.document.frames[index - 1]?.atMs ?? 0, frame.atMs ?? 0),
    };
    if (
      frame.presentation === undefined &&
      previous?.presentation !== undefined &&
      JSON.stringify(previous.positions) === JSON.stringify(frame.positions)
    )
      frame = { ...frame, presentation: previous.presentation };
    this.document.frames = [...this.document.frames.slice(0, index), frame];
    this.sizes = [
      ...this.sizes.slice(0, index),
      JSON.stringify(frame).length * 2,
    ];
    this.checkLimit();
  }

  private checkLimit() {
    if (
      this.sizes.reduce((sum, size) => sum + size, this.bufferedBytes) <=
        this.byteLimit &&
      this.sizes.length <= 100_001
    )
      return;
    // 限制运行期内存，超限后释放轨迹；结果摘要仍正常保存。
    this.limited = true;
    this.document = { ...this.document, frames: [], complete: false };
    this.sizes = [];
    this.changes = [];
    this.seed = { ...this.seed, frames: [] };
  }

  private trim(index: number) {
    this.document.frames = this.document.frames.slice(0, index + 1);
    this.sizes = this.sizes.slice(0, index + 1);
  }

  record(index: number, frame: ReplayFrame, atMs = this.now()): void {
    if (!this.valid()) return;
    this.terminal = frame.finished;
    if (this.limited) {
      if (frame.finished)
        this.repository.markIncomplete(this.document.id, this.valid);
      return;
    }
    const copy = structuredClone({ ...frame, atMs });
    if (this.restoring) {
      this.changes.push({ index, frame: copy });
      this.bufferedBytes += JSON.stringify(copy).length * 2;
      this.checkLimit();
    } else this.apply(index, copy);
    this.persist();
  }

  truncate(index: number): void {
    if (!this.valid() || this.limited) return;
    this.terminal = false;
    if (this.restoring) this.changes.push({ index });
    else this.trim(index);
    this.persist();
  }

  private persist() {
    this.dirty = true;
    if (this.saving) return;
    this.saving = true;
    // 合并连续走法的草稿写入，避免快速输入排队复制整份长局。
    this.pending = this.pending
      .catch(() => {})
      .then(async () => {
        await this.restored;
        while (this.dirty && this.valid()) {
          this.dirty = false;
          const document = structuredClone(this.document);
          if (this.limited || (this.terminal && !document.complete)) {
            if (this.terminal)
              this.repository.markIncomplete(document.id, this.valid);
            return;
          }
          if (document.frames.at(-1)?.finished) {
            if (!document.complete) {
              this.repository.markIncomplete(document.id, this.valid);
              return;
            }
            document.finishedAt = Date.now();
          }
          await this.repository.write(document, this.valid);
        }
      })
      .catch((error) => {
        if (this.restoring && this.terminal)
          this.repository.markFailed(this.document.id, this.valid, async () => {
            this.restored = this.restore(this.seed);
            this.persist();
            await this.flush();
          });
        throw error;
      })
      .finally(() => {
        this.saving = false;
      });
    void this.pending.catch(() => {});
  }

  flush(): Promise<void> {
    return this.pending;
  }
}
