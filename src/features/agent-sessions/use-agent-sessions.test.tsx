// @vitest-environment happy-dom
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import QueryProvider from "~/app/QueryProvider";
import type {
  AgentSessionPage,
  AgentSessionQueryProgress,
  AgentSessionsSnapshot,
} from "~/bindings";
import * as events from "~/lib/events";
import * as ipc from "~/lib/ipc";
import { createAppQueryClient } from "~/lib/query-client";

import { useAgentSessions } from "./use-agent-sessions";

vi.mock("~/lib/events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/lib/events")>()),
  listenAgentSessionQuery: vi.fn(),
}));

vi.mock("~/lib/ipc", () => ({
  agentSessionsSnapshot: vi.fn(),
  agentSessionsStorage: vi.fn(),
  agentSessionsQuery: vi.fn(),
  agentSessionsCancel: vi.fn(),
  agentSessionMutate: vi.fn(),
}));

const snapshot: AgentSessionsSnapshot = {
  generation: "first",
  scannedAt: 0,
  sources: ["claude", "codex", "workbuddy", "qoder"].map((agent) => ({
    agent: agent as AgentSessionsSnapshot["sources"][number]["agent"],
    root: "/fixture",
    available: true,
    count: 1,
  })),
  total: 4,
  complete: true,
  issues: [],
};
const empty: AgentSessionPage = {
  generation: "first",
  items: [],
  total: 0,
  nextOffset: null,
  complete: true,
  issues: [],
};
const client = createAppQueryClient();
let root: Root;
let element: HTMLDivElement;
let c: ReturnType<typeof useAgentSessions>;

function Probe() {
  const controller = useAgentSessions();
  useEffect(() => {
    c = controller;
  });
  return null;
}

beforeEach(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.resetAllMocks();
  vi.mocked(ipc.agentSessionsSnapshot).mockResolvedValue(snapshot);
  vi.mocked(ipc.agentSessionsStorage).mockResolvedValue({
    generation: "first",
    sources: [],
    items: [],
    complete: true,
  });
  vi.mocked(ipc.agentSessionsQuery).mockImplementation(
    async ({ generation }) => ({ ...empty, generation }),
  );
  vi.mocked(ipc.agentSessionsCancel).mockResolvedValue();
  element = document.createElement("div");
  document.body.append(element);
  root = createRoot(element);
  await act(async () => {
    root.render(
      <QueryProvider client={client}>
        <Probe />
      </QueryProvider>,
    );
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
});

afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  element.remove();
});

describe("会话检索生命周期", () => {
  it("触底续载保留原列表和选择，重复触发只读取一页", async () => {
    const item = (key: string): AgentSessionPage["items"][number] => ({
      key,
      agent: "codex",
      sessionId: key,
      title: key,
      preview: "隔离记录",
      cwd: "/fixture",
      path: "/fixture",
      updatedAt: 0,
      createdAt: null,
      messageCount: 1,
      revision: key,
      matchIndex: null,
      model: null,
      archived: false,
      contentAvailability: "full",
      actions: { archive: false, unarchive: false, delete: false },
    });
    const first = {
      ...empty,
      items: [item("first")],
      total: 3,
      nextOffset: 100,
    };
    vi.mocked(ipc.agentSessionsQuery).mockResolvedValueOnce(first);
    await act(async () => c.retry());
    await act(async () => c.setSelected(first.items[0]));
    let resolve!: (page: AgentSessionPage) => void;
    vi.mocked(ipc.agentSessionsQuery).mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const calls = vi.mocked(ipc.agentSessionsQuery).mock.calls.length;
    await act(async () => {
      c.loadMore();
      c.loadMore();
    });
    expect(c.page?.items).toHaveLength(1);
    expect(c.busy).toBe(true);
    expect(ipc.agentSessionsQuery).toHaveBeenCalledTimes(calls + 1);
    await act(async () =>
      resolve({ ...empty, items: [item("first"), item("second")], total: 3 }),
    );
    expect(c.page?.items.map((entry) => entry.key)).toEqual([
      "first",
      "second",
    ]);
    expect(c.selected?.key).toBe("first");
    await act(async () => c.loadMore());
    expect(ipc.agentSessionsQuery).toHaveBeenCalledTimes(calls + 1);
  });

  it("追加读取失败不丢弃已读结果，显式重试同一页后再继续", async () => {
    vi.mocked(ipc.agentSessionsQuery).mockResolvedValueOnce({
      ...empty,
      total: 200,
      nextOffset: 100,
    });
    await act(async () => c.retry());
    vi.mocked(ipc.agentSessionsQuery).mockRejectedValueOnce(
      new Error("fixture append"),
    );
    await act(async () => c.loadMore());
    expect(c.page?.total).toBe(200);
    expect(c.error).not.toBeNull();
    const calls = vi.mocked(ipc.agentSessionsQuery).mock.calls.length;
    await act(async () => c.loadMore());
    expect(ipc.agentSessionsQuery).toHaveBeenCalledTimes(calls);
    vi.mocked(ipc.agentSessionsQuery).mockResolvedValueOnce({
      ...empty,
      total: 200,
    });
    await act(async () => c.retry());
    expect(ipc.agentSessionsQuery).toHaveBeenLastCalledWith(
      expect.objectContaining({ offset: 100 }),
      expect.any(String),
    );
    expect(c.error).toBeNull();
  });

  it("来源切换后忽略迟到的旧查询，并向后端取消旧读取", async () => {
    let resolve!: (page: AgentSessionPage) => void;
    vi.mocked(ipc.agentSessionsQuery).mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    await act(async () => c.setAgent("claude"));
    const oldRequest = vi.mocked(ipc.agentSessionsQuery).mock.calls.at(-1)![1];
    await act(async () => c.setAgent("codex"));
    await act(async () => resolve({ ...empty, total: 99 }));
    expect(c.page?.total).toBe(0);
    expect(ipc.agentSessionsCancel).toHaveBeenCalledWith(oldRequest);
  });

  it("筛选变更重置分页，并且文本结果不进入 Query 缓存", async () => {
    await act(async () => c.setOffset(100));
    await act(async () => c.setAgent("workbuddy"));
    expect(c.offset).toBe(0);
    expect(
      vi.mocked(ipc.agentSessionsQuery).mock.calls.at(-1)![0],
    ).toMatchObject({ agent: "workbuddy", offset: 0 });
    expect(
      client
        .getQueryCache()
        .getAll()
        .filter((query) => query.state.data !== undefined)
        .map((query) => query.queryKey),
    ).toEqual([
      ["agent-sessions", "sources"],
      ["agent-sessions", "storage", "first"],
    ]);
  });

  it("刷新失败保留原来的来源快照和成功的读取结果", async () => {
    vi.mocked(ipc.agentSessionsSnapshot).mockRejectedValueOnce(
      new Error("fixture failure"),
    );
    await act(async () => {
      await c.refresh();
    });
    expect(c.sources.data?.generation).toBe("first");
    expect(c.refreshError).not.toBeNull();
  });

  it("刷新后已无记录的分类回到全部会话，重置分页并忽略旧分类", async () => {
    await act(async () => c.setAgent("qoder"));
    await act(async () => c.setOffset(100));
    vi.mocked(ipc.agentSessionsSnapshot).mockResolvedValueOnce({
      ...snapshot,
      generation: "refreshed",
      sources: snapshot.sources.map((source) => ({
        ...source,
        count: source.agent === "qoder" ? 0 : source.count,
      })),
      total: 3,
    });
    await act(async () => c.refresh());
    expect(c.agent).toBe("all");
    expect(c.offset).toBe(0);
    expect(ipc.agentSessionsQuery).toHaveBeenLastCalledWith(
      expect.objectContaining({
        generation: "refreshed",
        agent: null,
        offset: 0,
      }),
      expect.any(String),
    );
  });

  it("清除筛选同时恢复全部来源、日期和归档状态", async () => {
    await act(async () => {
      c.setAgent("codex");
      c.setArchive("archived");
      c.setRange("month");
    });
    expect(c.filtered).toBe(true);
    await act(async () => c.clearFilters());
    expect(c.agent).toBe("all");
    expect(c.range).toBe("all");
    expect(c.archive).toBe("all");
    expect(c.filtered).toBe(false);
  });

  it("大小筛选和排序交给后端分页前处理，切换时重置页码", async () => {
    await act(async () => c.setOffset(100));
    await act(async () => {
      c.setSort("size");
      c.setMinBytes(10 * 1024 * 1024);
    });
    expect(c.offset).toBe(0);
    expect(ipc.agentSessionsQuery).toHaveBeenLastCalledWith(
      expect.objectContaining({
        sort: "size",
        minBytes: 10 * 1024 * 1024,
        offset: 0,
      }),
      expect.any(String),
    );
    await act(async () => c.clearFilters());
    expect(c.minBytes).toBeNull();
    expect(c.sort).toBe("updated");
  });

  it("占用读取失败不改变已经成功的会话检索，并按来源代次隔离统计", async () => {
    vi.mocked(ipc.agentSessionsStorage).mockRejectedValueOnce(
      new Error("fixture storage"),
    );
    vi.mocked(ipc.agentSessionsSnapshot).mockResolvedValueOnce({
      ...snapshot,
      generation: "next",
    });
    await act(async () => c.refresh());
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    expect(c.page).not.toBeNull();
    expect(c.error).toBeNull();
    expect(c.storage.error).not.toBeNull();
    expect(ipc.agentSessionsStorage).toHaveBeenLastCalledWith(
      "next",
      expect.any(String),
    );
  });

  it("全文搜索超过延迟阈值后展示扫描进度，变更条件或完成后释放监听并清空进度", async () => {
    vi.useFakeTimers();
    try {
      let report!: (progress: AgentSessionQueryProgress) => void;
      const unlisten = vi.fn();
      vi.mocked(events.listenAgentSessionQuery).mockImplementation(
        async (_requestId, receive) => {
          report = receive;
          return unlisten;
        },
      );
      let finish!: (page: AgentSessionPage) => void;
      vi.mocked(ipc.agentSessionsQuery).mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      );

      await act(async () => c.setSearch("needle"));
      await act(async () => vi.advanceTimersByTimeAsync(260));
      expect(events.listenAgentSessionQuery).toHaveBeenCalledTimes(1);
      expect(ipc.agentSessionsQuery).toHaveBeenLastCalledWith(
        expect.objectContaining({ search: "needle" }),
        vi.mocked(events.listenAgentSessionQuery).mock.lastCall?.[0],
      );

      // 未达到 400ms 延迟阈值时不闪烁进度。
      report({ scanned: 5, total: 20 });
      await act(async () => vi.advanceTimersByTimeAsync(200));
      expect(c.searchProgress).toBeNull();

      // 超过 400ms 后显示最新扫描计数。
      await act(async () => vi.advanceTimersByTimeAsync(250));
      expect(c.searchProgress).toEqual({ scanned: 5, total: 20 });

      report({ scanned: 12, total: 20 });
      await act(async () => vi.advanceTimersByTimeAsync(200));
      expect(c.searchProgress).toEqual({ scanned: 12, total: 20 });

      await act(async () => finish(empty));
      expect(unlisten).toHaveBeenCalledTimes(1);
      expect(c.searchProgress).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("归档成功后同步更新快照与选中键，删除后清空选中并回退为空来源", async () => {
    const target: AgentSessionPage["items"][number] = {
      key: "codex:old",
      agent: "codex",
      sessionId: "019a20cb-2bff-7922-8e21-843bb7cc7477",
      title: "Codex 会话",
      preview: "正文",
      cwd: "/fixture",
      path: "/fixture/old.jsonl",
      updatedAt: 0,
      createdAt: null,
      messageCount: 1,
      revision: "r1",
      matchIndex: null,
      model: null,
      archived: false,
      contentAvailability: "full",
      actions: { archive: true, unarchive: false, delete: true },
    };
    const archivedTarget = {
      ...target,
      key: "codex:archived",
      archived: true,
      actions: { archive: false, unarchive: true, delete: true },
    };
    await act(async () => c.setSelected(target));
    vi.mocked(ipc.agentSessionMutate).mockResolvedValueOnce({
      snapshot: { ...snapshot, generation: "after-archive" },
      sessionKey: "codex:archived",
    });
    vi.mocked(ipc.agentSessionsQuery).mockResolvedValueOnce({
      ...empty,
      generation: "after-archive",
      items: [archivedTarget],
      total: 1,
    });

    await act(async () => {
      await c.mutateSession(target, "archive");
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });

    expect(ipc.agentSessionMutate).toHaveBeenCalledWith(
      "first",
      "codex:old",
      "archive",
    );
    expect(c.selected?.key).toBe("codex:archived");
    expect(c.selected?.archived).toBe(true);

    // 切换到只看 codex 来源并删除该会话，来源归零后应自动切回全部并清空选中。
    await act(async () => c.setAgent("codex"));
    await act(async () => c.setSelected(archivedTarget));
    vi.mocked(ipc.agentSessionMutate).mockResolvedValueOnce({
      snapshot: {
        ...snapshot,
        generation: "after-delete",
        total: 3,
        sources: snapshot.sources.map((source) =>
          source.agent === "codex" ? { ...source, count: 0 } : source,
        ),
      },
      sessionKey: null,
    });

    await act(async () => {
      await c.mutateSession(archivedTarget, "delete");
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });

    expect(c.selected).toBeNull();
    expect(c.agent).toBe("all");
  });
});
