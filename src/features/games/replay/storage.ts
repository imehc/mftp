import { frontendError } from "~/lib/errors";

import {
  MAX_REPLAY_BYTES,
  MAX_REPLAY_DECODED_BYTES,
  MAX_REPLAY_TOTAL_BYTES,
  type ReplayDocument,
  replayDocumentSchema,
} from "./types";

interface StoredReplay {
  id: string;
  gameId: string;
  savedAt: number;
  finished: boolean;
  bytes: number;
  encoding: "gzip" | "json";
  data: Blob;
}

export interface ReplayStorage {
  read(id: string): Promise<ReplayDocument | undefined>;
  write(record: ReplayDocument): Promise<string[]>;
  remove(ids: readonly string[]): Promise<void>;
  clear(): Promise<void>;
  reconcile?(retainedIds: readonly string[]): Promise<string[]>;
}

let pending: Promise<unknown> = Promise.resolve();

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let blocked = false;
    const request = indexedDB.open("mftp-game-replays", 1);
    request.onupgradeneeded = () => {
      const table = request.result.createObjectStore("records", {
        keyPath: "id",
      });
      table.createIndex("savedAt", "savedAt");
    };
    request.onsuccess = () => {
      if (blocked) request.result.close();
      else resolve(request.result);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      blocked = true;
      reject(new Error("Replay database blocked"));
    };
  });
}

async function transaction<T>(
  mode: IDBTransactionMode,
  operation: (table: IDBObjectStore, result: (value: T) => void) => void,
): Promise<T> {
  const task = pending
    .catch(() => {})
    .then(async () => {
      const database = await openDatabase();
      try {
        return await new Promise<T>((resolve, reject) => {
          const tx = database.transaction("records", mode, {
            durability: "strict",
          });
          let value: T;
          tx.oncomplete = () => resolve(value);
          tx.onabort = tx.onerror = () =>
            reject(tx.error ?? new Error("Replay transaction failed"));
          operation(tx.objectStore("records"), (next) => {
            value = next;
          });
        });
      } finally {
        database.close();
      }
    });
  pending = task;
  return task;
}

export async function encodeReplay(
  record: ReplayDocument,
): Promise<StoredReplay> {
  const json = new Blob([JSON.stringify(record)], { type: "application/json" });
  if (json.size > MAX_REPLAY_DECODED_BYTES)
    throw frontendError(
      "games:replay_limit",
      "Replay exceeds decoded size limit",
    );
  const encoding = typeof CompressionStream === "undefined" ? "json" : "gzip";
  const data =
    encoding === "gzip"
      ? await new Response(
          json.stream().pipeThrough(new CompressionStream("gzip")),
        ).blob()
      : json;
  if (data.size > MAX_REPLAY_BYTES)
    throw frontendError("games:replay_limit", "Replay exceeds size limit");
  return {
    id: record.id,
    gameId: record.gameId,
    savedAt: Date.now(),
    finished: record.finishedAt !== null,
    bytes: data.size,
    encoding,
    data,
  };
}

async function decodeReplay(stored: StoredReplay): Promise<ReplayDocument> {
  if (stored.data.size > MAX_REPLAY_BYTES)
    throw frontendError("games:replay_invalid", "Replay size is invalid");
  const stream =
    stored.encoding === "gzip"
      ? stored.data.stream().pipeThrough(new DecompressionStream("gzip"))
      : stored.data.stream();
  const reader = stream.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > MAX_REPLAY_DECODED_BYTES)
        throw frontendError(
          "games:replay_invalid",
          "Replay exceeds decoded size limit",
        );
      chunks.push(new Uint8Array(chunk.value));
    }
  } finally {
    await reader.cancel();
  }
  const parsed = replayDocumentSchema.safeParse(
    JSON.parse(await new Blob(chunks).text()),
  );
  if (
    !parsed.success ||
    parsed.data.id !== stored.id ||
    parsed.data.gameId !== stored.gameId
  )
    throw frontendError("games:replay_invalid", "Invalid replay archive");
  return parsed.data;
}

export const replayStorage: ReplayStorage = {
  async reconcile(retainedIds) {
    const retained = new Set(retainedIds);
    return transaction<string[]>("readwrite", (table, done) => {
      const removed: string[] = [];
      const cursor = table.index("savedAt").openCursor();
      cursor.onsuccess = () => {
        const current = cursor.result;
        if (!current) {
          done(removed);
          return;
        }
        const entry = current.value as StoredReplay;
        const age = Date.now() - entry.savedAt;
        // 两个存储无法共用事务；留一天给终局摘要写入，草稿留一周供恢复。
        if (
          !retained.has(entry.id) &&
          age > (entry.finished ? 1 : 7) * 86400_000
        ) {
          current.delete();
          removed.push(entry.id);
        }
        current.continue();
      };
    });
  },
  async read(id) {
    const stored = await transaction<StoredReplay | undefined>(
      "readonly",
      (table, done) => {
        const request = table.get(id);
        request.onsuccess = () =>
          done(request.result as StoredReplay | undefined);
      },
    );
    return stored ? decodeReplay(stored) : undefined;
  },
  async write(record) {
    const stored = await encodeReplay(record);
    return transaction<string[]>("readwrite", (table, done) => {
      // 游标只累加元信息；不把所有大轨迹一次读入 JS 内存。
      const entries: Pick<
        StoredReplay,
        "id" | "bytes" | "finished" | "savedAt"
      >[] = [];
      let total = stored.bytes;
      const cursor = table.index("savedAt").openCursor();
      cursor.onsuccess = () => {
        const current = cursor.result;
        if (current) {
          const entry = current.value as StoredReplay;
          if (entry.id !== stored.id) {
            entries.push({
              id: entry.id,
              bytes: entry.bytes,
              finished: entry.finished,
              savedAt: entry.savedAt,
            });
            total += entry.bytes;
          }
          current.continue();
          return;
        }
        const evicted: string[] = [];
        for (const entry of entries) {
          // 未完成草稿也占预算；一周前的孤立草稿在下一次写入时回收。
          if (
            total <= MAX_REPLAY_TOTAL_BYTES &&
            (entry.finished || Date.now() - entry.savedAt < 7 * 86400_000)
          )
            continue;
          table.delete(entry.id);
          total -= entry.bytes;
          evicted.push(entry.id);
        }
        table.put(stored);
        done(evicted);
      };
    });
  },
  async remove(ids) {
    await transaction<void>("readwrite", (table, done) => {
      for (const id of ids) table.delete(id);
      done(undefined);
    });
  },
  async clear() {
    await transaction<void>("readwrite", (table, done) => {
      table.clear();
      done(undefined);
    });
  },
};
