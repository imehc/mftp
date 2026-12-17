export interface CheckpointStorage {
  read(gameId: string): Promise<unknown>;
  write(gameId: string, value: unknown): Promise<void>;
  remove(gameId: string): Promise<void>;
}

/** 轻量存档摘要：仅用于大厅与恢复弹窗展示，不持有棋盘权威状态或渲染器依赖。 */
export interface CheckpointSummary {
  gameId: string;
  savedAt: number | null;
  modeKind?: "ai" | "hotseat" | "online" | "practice";
  difficulty?: "easy" | "medium" | "hard";
  discipline?: "eight-ball" | "nine-ball" | "snooker";
  variant?: "open" | "hidden" | "flip";
  boardSize?: number;
  reds?: number;
  order?: number;
  size?: number;
  moveCount: number;
  elapsedMs?: number;
}

const DATABASE = "mftp-game-checkpoints";
const TABLE = "sessions";
let pending: Promise<unknown> = Promise.resolve();

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let blocked = false;
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(TABLE))
        request.result.createObjectStore(TABLE);
    };
    request.onsuccess = () => {
      if (blocked) request.result.close();
      else resolve(request.result);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      blocked = true;
      reject(new Error("Game checkpoint database blocked"));
    };
  });
}

function transaction<T>(
  mode: IDBTransactionMode,
  operation: (table: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const result = pending
    .catch(() => {})
    .then(async () => {
      const database = await openDatabase();
      try {
        return await new Promise<T>((resolve, reject) => {
          const current = database.transaction(TABLE, mode, {
            durability: "strict",
          });
          const request = operation(current.objectStore(TABLE));
          current.oncomplete = () => resolve(request.result);
          current.onabort = () =>
            reject(
              current.error ?? new Error("Game checkpoint transaction aborted"),
            );
          current.onerror = () =>
            reject(
              current.error ?? new Error("Game checkpoint transaction failed"),
            );
        });
      } finally {
        database.close();
      }
    });
  pending = result;
  return result;
}

export const checkpointStorage: CheckpointStorage = {
  read: (gameId) => transaction("readonly", (table) => table.get(gameId)),
  write: async (gameId, value) => {
    await transaction("readwrite", (table) => table.put(value, gameId));
  },
  remove: async (gameId) => {
    await transaction("readwrite", (table) => table.delete(gameId));
  },
};

export async function clearGameCheckpoints(): Promise<void> {
  await transaction("readwrite", (table) => table.clear());
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object"
    ? (value as Record<string, unknown>)
    : null;
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

/** 将原始存档对象安全投影为只读展示摘要；已完成或损坏记录返回 null。 */
export function summarizeCheckpoint(raw: unknown): CheckpointSummary | null {
  const record = asRecord(raw);
  if (!record || typeof record.gameId !== "string") return null;
  const gameId = record.gameId;

  if (gameId === "magic-cube") {
    if (record.completed === true) return null;
    const base = asRecord(record.base);
    const order = finiteNumber(base?.order);
    const cursor = finiteNumber(record.cursor) ?? 0;
    const offset = finiteNumber(record.offset) ?? 0;
    const moveCount = Math.max(0, offset + cursor);
    if (!record.started && !record.challenge && moveCount === 0) return null;
    return {
      gameId,
      savedAt: finiteNumber(record.savedAt) ?? null,
      order,
      moveCount,
      elapsedMs: finiteNumber(record.elapsedMs),
    };
  }

  if (gameId === "sliding-puzzle") {
    if (record.completed === true || record.started !== true) return null;
    const base = asRecord(record.base);
    const size = finiteNumber(base?.size);
    const cursor = finiteNumber(record.cursor) ?? 0;
    const offset = finiteNumber(record.offset) ?? 0;
    return {
      gameId,
      savedAt: finiteNumber(record.savedAt) ?? null,
      size,
      moveCount: Math.max(0, offset + cursor),
      elapsedMs: finiteNumber(record.elapsedMs),
    };
  }

  const mode = asRecord(record.mode);
  const history = Array.isArray(record.history) ? record.history : null;
  if (!mode || !history || history.length === 0) return null;
  const modeKind =
    mode.kind === "ai" ||
    mode.kind === "hotseat" ||
    mode.kind === "online" ||
    mode.kind === "practice"
      ? mode.kind
      : undefined;
  const difficulty =
    mode.difficulty === "easy" ||
    mode.difficulty === "medium" ||
    mode.difficulty === "hard"
      ? mode.difficulty
      : undefined;
  const discipline =
    mode.discipline === "eight-ball" ||
    mode.discipline === "nine-ball" ||
    mode.discipline === "snooker"
      ? mode.discipline
      : undefined;
  const variant =
    mode.variant === "open" ||
    mode.variant === "hidden" ||
    mode.variant === "flip"
      ? mode.variant
      : undefined;

  return {
    gameId,
    savedAt: finiteNumber(record.savedAt) ?? null,
    modeKind,
    difficulty,
    discipline,
    variant,
    boardSize: finiteNumber(mode.boardSize),
    reds: finiteNumber(mode.reds),
    moveCount: Math.max(0, history.length - 1),
  };
}

/** 扫描本地未完成游戏存档摘要（按保存时间倒序）；IndexedDB 不可用时安全返回空数组。 */
export async function listCheckpointSummaries(): Promise<CheckpointSummary[]> {
  if (typeof indexedDB === "undefined") return [];
  try {
    const entries = await transaction("readonly", (table) => table.getAll());
    return entries
      .map(summarizeCheckpoint)
      .filter((item): item is CheckpointSummary => item !== null)
      .sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0));
  } catch {
    return [];
  }
}
