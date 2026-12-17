import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

it("恢复或反复挂载已结束对局不重复记录，也不改变原完成时间", async () => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
  });
  vi.stubGlobal("window", { localStorage });
  const { useGamesHistoryStore } = await import("./history");
  const record = {
    id: "stable-round",
    gameId: "gomoku",
    finishedAt: 10,
    payload: { moves: 20 },
  };
  useGamesHistoryStore.getState().addRecord(record);
  useGamesHistoryStore.getState().addRecord({ ...record, finishedAt: 30 });
  expect(useGamesHistoryStore.getState().records).toEqual([record]);
  expect(JSON.parse(values.get("mftp-games-history")!).state.records).toEqual([
    record,
  ]);
});

it("历史迁移独立保留每个游戏最近五十条，未知游戏和旧负载仍保留", async () => {
  const { normalizeGameHistory } = await import("./history");
  const records = ["gomoku", "billiards"].flatMap((gameId) =>
    Array.from({ length: 55 }, (_, i) => ({
      id: gameId + i,
      gameId,
      finishedAt: i,
      payload: { old: true },
    })),
  );
  const legacy = {
    id: "old",
    gameId: "retired-game",
    finishedAt: 0,
    payload: null,
  };
  const normalized = normalizeGameHistory([
    ...records,
    legacy,
    records[1],
    { ...legacy, id: "bad", finishedAt: Infinity },
    null,
  ]);
  expect(normalized).toHaveLength(101);
  expect(
    normalized.filter((record) => record.gameId === "gomoku"),
  ).toHaveLength(50);
  expect(normalized[0].finishedAt).toBe(54);
  expect(normalized.find((record) => record.id === "gomoku0")).toBeUndefined();
  expect(normalized).toContainEqual(legacy);
  expect(normalizeGameHistory(normalized)).toEqual(normalized);
  expect(normalizeGameHistory({ records })).toEqual([]);
});

it("旧版本存储迁移后按游戏清空，不影响其他游戏，再显式清空全部", async () => {
  const records = ["go", "chess"].map((gameId) => ({
    id: gameId,
    gameId,
    finishedAt: 20,
    payload: {},
  }));
  const values = new Map([
    ["mftp-games-history", JSON.stringify({ version: 0, state: { records } })],
  ]);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  vi.stubGlobal("window", { localStorage });
  const { useGamesHistoryStore } = await import("./history");
  expect(useGamesHistoryStore.getState().records).toEqual(records);
  expect(JSON.parse(values.get("mftp-games-history")!).version).toBe(2);
  useGamesHistoryStore.getState().clearGame("go");
  expect(useGamesHistoryStore.getState().records).toEqual([records[1]]);
  useGamesHistoryStore.getState().clearAll();
  expect(useGamesHistoryStore.getState().records).toEqual([]);
});
