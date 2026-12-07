import { clearQueryData } from "~/lib/query-client";

import { type ReplayStorage, replayStorage } from "./storage";
import type { ReplayAvailability, ReplayDocument } from "./types";

export class ReplayRepository {
  private epoch = 0;
  private versions = new Map<string, number>();
  private statuses = new Map<string, ReplayAvailability>();
  private failed = new Map<
    string,
    { document: ReplayDocument; valid: () => boolean }
  >();
  private recoveries = new Map<string, () => Promise<void>>();
  private listeners = new Set<
    (id: string, status: ReplayAvailability) => void
  >();
  private pending: Promise<unknown> = Promise.resolve();

  constructor(private storage: ReplayStorage = replayStorage) {}

  get generation() {
    return this.epoch;
  }

  revision(id: string) {
    return this.versions.get(id) ?? 0;
  }

  status(id: string) {
    return this.statuses.get(id);
  }

  guard(id: string): () => boolean {
    const epoch = this.epoch;
    const revision = this.versions.get(id);
    return () => epoch === this.epoch && revision === this.versions.get(id);
  }

  subscribe(listener: (id: string, status: ReplayAvailability) => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private publish(id: string, status: ReplayAvailability) {
    this.statuses.set(id, status);
    for (const listener of this.listeners) {
      // 摘要持久化失败不能中断规则处理，也不能把成功归档误报为失败。
      try {
        listener(id, status);
      } catch {
        /* 内存结果与回放附件仍保留。 */
      }
    }
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.pending.catch(() => {}).then(task);
    this.pending = next;
    return next;
  }

  async read(id: string) {
    await this.pending.catch(() => {});
    return this.storage.read(id);
  }

  write(
    document: ReplayDocument,
    valid = this.guard(document.id),
  ): Promise<void> {
    if (!valid()) return Promise.resolve();
    const terminal = document.finishedAt !== null;
    if (terminal) this.publish(document.id, "saving");
    return this.enqueue(async () => {
      if (!valid()) return;
      try {
        const evicted = await this.storage.write(document);
        if (!valid()) return;
        for (const id of evicted) {
          this.versions.set(id, this.revision(id) + 1);
          this.failed.delete(id);
          this.recoveries.delete(id);
          this.publish(id, "evicted");
        }
        if (terminal) {
          this.failed.delete(document.id);
          this.recoveries.delete(document.id);
          this.publish(document.id, "ready");
        }
      } catch (error) {
        if (valid() && terminal) {
          // 仅保留有限数量的失败终局供当前进程显式重试。
          this.failed.set(document.id, { document, valid });
          while (this.failed.size > 4)
            this.failed.delete(this.failed.keys().next().value!);
          this.publish(document.id, "failed");
        }
        throw error;
      }
    });
  }

  markIncomplete(id: string, valid: () => boolean) {
    if (valid()) this.publish(id, "incomplete");
  }

  markFailed(id: string, valid: () => boolean, recovery: () => Promise<void>) {
    if (!valid()) return;
    this.recoveries.set(id, recovery);
    while (this.recoveries.size > 4)
      this.recoveries.delete(this.recoveries.keys().next().value!);
    this.publish(id, "failed");
  }

  async retry(id: string): Promise<void> {
    const recovery = this.recoveries.get(id);
    if (recovery) return recovery();
    const failed = this.failed.get(id);
    if (failed) return this.write(failed.document, failed.valid);
    const valid = this.guard(id);
    const document = await this.read(id);
    if (document?.complete && document.frames.at(-1)?.finished) {
      await this.write(
        { ...document, finishedAt: document.finishedAt ?? Date.now() },
        valid,
      );
    } else if (valid()) this.publish(id, "incomplete");
  }

  remove(ids: readonly string[]): Promise<void> {
    for (const id of ids) {
      this.versions.set(id, (this.versions.get(id) ?? 0) + 1);
      this.failed.delete(id);
      this.recoveries.delete(id);
      this.statuses.delete(id);
    }
    return this.enqueue(() => this.storage.remove(ids));
  }

  reconcile(retainedIds: readonly string[]): Promise<void> {
    return this.enqueue(async () => {
      const removed = (await this.storage.reconcile?.(retainedIds)) ?? [];
      for (const id of removed) {
        this.versions.set(id, this.revision(id) + 1);
        this.publish(id, "evicted");
      }
    });
  }

  clear(): Promise<void> {
    this.epoch++;
    this.versions.clear();
    this.statuses.clear();
    this.failed.clear();
    this.recoveries.clear();
    return this.enqueue(() => this.storage.clear());
  }
}

export const replayRepository = new ReplayRepository();

export async function clearGameReplays(): Promise<void> {
  const cleared = replayRepository.clear();
  clearQueryData(["game-replay"]);
  await cleared;
}
