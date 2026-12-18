// @vitest-environment happy-dom
import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { TranslationHistoryEntry } from "~/bindings";
import { translationHistory } from "~/lib/ipc";

import { useTranslationHistory } from "./use-translation-history";

vi.mock("~/lib/ipc", () => ({ translationHistory: vi.fn() }));

const rows = (start: number, count: number): TranslationHistoryEntry[] =>
  Array.from({ length: count }, (_, index) => ({
    id: String(start + index),
    createdAt: 0,
    sourceLanguage: "en",
    targetLanguage: "zh",
    original: "fixture",
    translated: "隔离记录",
    fromSelection: false,
    modelId: null,
  }));
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let history: ReturnType<typeof useTranslationHistory>;

function Probe({
  search = "",
  revision = 0,
}: {
  search?: string;
  revision?: number;
}) {
  const value = useTranslationHistory(search, revision);
  useEffect(() => {
    history = value;
  });
  return null;
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  vi.mocked(translationHistory).mockReset();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function flush() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(200);
  });
}

it("分页追加且保留上一批，末页停止并避免重复记录", async () => {
  vi.mocked(translationHistory)
    .mockResolvedValueOnce(rows(0, 31))
    .mockResolvedValueOnce(rows(29, 3));
  await act(async () => root.render(<Probe />));
  await flush();
  expect(history.rows).toHaveLength(30);
  await act(async () => {
    history.loadMore();
    history.loadMore();
  });
  expect(history.rows).toHaveLength(30);
  await flush();
  expect(translationHistory).toHaveBeenCalledTimes(2);
  expect(translationHistory).toHaveBeenLastCalledWith("", 30);
  expect(history.rows).toHaveLength(32);
  expect(history.hasMore).toBe(false);
  await act(async () => history.loadMore());
  await flush();
  expect(translationHistory).toHaveBeenCalledTimes(2);
});

it("追加失败保留已读记录，自动加载停止，显式重试原偏移", async () => {
  vi.mocked(translationHistory)
    .mockResolvedValueOnce(rows(0, 31))
    .mockRejectedValueOnce(new Error("fixture failure"))
    .mockResolvedValueOnce(rows(30, 2));
  await act(async () => root.render(<Probe />));
  await flush();
  await act(async () => history.loadMore());
  await flush();
  expect(history.rows).toHaveLength(30);
  expect(history.error).toBeTruthy();
  await act(async () => history.loadMore());
  await flush();
  expect(translationHistory).toHaveBeenCalledTimes(2);
  await act(async () => history.retry());
  await flush();
  expect(translationHistory).toHaveBeenLastCalledWith("", 30);
  expect(history.rows).toHaveLength(32);
  expect(history.error).toBeNull();
});

it("切换搜索或数据版本后重置分页，旧读取迟到不会混入新结果", async () => {
  let resolve!: (value: TranslationHistoryEntry[]) => void;
  vi.mocked(translationHistory)
    .mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    )
    .mockResolvedValueOnce(rows(100, 31))
    .mockResolvedValueOnce(rows(200, 1));
  await act(async () => root.render(<Probe />));
  await flush();
  await act(async () => root.render(<Probe search="新的搜索" />));
  await flush();
  await act(async () => resolve(rows(0, 31)));
  expect(history.rows?.[0].id).toBe("100");
  await act(async () => root.render(<Probe search="新的搜索" revision={1} />));
  await flush();
  expect(translationHistory).toHaveBeenLastCalledWith("新的搜索", 0);
  expect(history.rows?.map((row) => row.id)).toEqual(["200"]);
});
