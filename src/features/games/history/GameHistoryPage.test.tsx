// @vitest-environment happy-dom
import { setupI18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useGamesHistoryStore } from "../engine/storage/history";
import { GameHistoryList } from "../engine/ui/GameHistory";
import GameHistoryPage from "./GameHistoryPage";

vi.mock("../replay/storage", () => ({
  replayStorage: {
    remove: vi.fn(async () => {}),
    read: vi.fn(async () => undefined),
    write: vi.fn(async () => []),
    clear: vi.fn(async () => {}),
  },
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
}));
vi.mock("~/features/navigation/BackLink", () => ({
  BackLink: ({ children }: { children: ReactNode }) => <a>{children}</a>,
}));
vi.mock("~/features/activity/ActivityEntry", () => ({ default: () => null }));

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const i18n = setupI18n({ locale: "zh-CN", messages: { "zh-CN": {} } });
const record = (id: string, gameId = "gomoku") => ({
  id,
  gameId,
  finishedAt: 100,
  payload: { mode: "ai", winnerSeat: 0, moves: 25 },
});
let intersect: () => void;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe = vi.fn();
      disconnect = vi.fn();

      constructor(callback: IntersectionObserverCallback) {
        intersect = () =>
          callback(
            [{ isIntersecting: true } as IntersectionObserverEntry],
            this as unknown as IntersectionObserver,
          );
      }
    },
  );
  useGamesHistoryStore.setState({ records: [] });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

async function render(node: ReactNode) {
  await act(async () =>
    root.render(<I18nProvider i18n={i18n}>{node}</I18nProvider>),
  );
}

async function click(text: string) {
  const button = [...document.querySelectorAll("button")].find(
    (node) => node.textContent?.trim() === text,
  )!;
  expect(button).toBeTruthy();
  await act(async () => button.click());
}

it("无记录显示简短空态，筛选无结果可以返回全部游戏", async () => {
  const onFilter = vi.fn();
  await render(<GameHistoryPage onFilter={onFilter} />);
  expect(host.textContent).toContain("暂无记录");
  await act(async () =>
    useGamesHistoryStore.setState({ records: [record("1")] }),
  );
  await render(<GameHistoryPage gameId="go" onFilter={onFilter} />);
  expect(host.textContent).toContain("暂无此游戏记录");
  await click("查看全部游戏");
  expect(onFilter).toHaveBeenCalledWith(undefined);
});

it("完整列表触底分批加载，详情能打开，损坏记录仍可读", async () => {
  useGamesHistoryStore.setState({
    records: Array.from({ length: 23 }, (_, index) => record(String(index))),
  });
  await render(<GameHistoryPage onFilter={vi.fn()} />);
  expect(host.querySelectorAll("li")).toHaveLength(20);
  expect(host.textContent).not.toContain("加载更多");
  await act(async () => intersect());
  expect(host.querySelectorAll("li")).toHaveLength(23);
  await act(async () =>
    host.querySelector<HTMLButtonElement>("li button")!.click(),
  );
  expect(document.body.querySelector('[role="dialog"]')?.textContent).toContain(
    "总手数",
  );
  await render(
    <GameHistoryList records={[{ ...record("broken"), payload: null }]} />,
  );
  expect(host.textContent).toContain("这条记录的信息不完整");
});

it("清空先确认，当前游戏不会清掉其他游戏，全部清空则覆盖全部", async () => {
  useGamesHistoryStore.setState({ records: [record("1"), record("2", "go")] });
  await render(<GameHistoryPage gameId="gomoku" onFilter={vi.fn()} />);
  await click("清空记录");
  expect(useGamesHistoryStore.getState().records).toHaveLength(2);
  expect(document.body.textContent).toContain("清空此游戏的历史记录");
  await click("取消");
  expect(useGamesHistoryStore.getState().records).toHaveLength(2);
  await click("清空记录");
  await click("确认清空");
  expect(
    useGamesHistoryStore.getState().records.map((item) => item.id),
  ).toEqual(["2"]);
  await render(<GameHistoryPage onFilter={vi.fn()} />);
  await click("清空记录");
  expect(document.body.textContent).toContain("清空全部游戏的历史记录");
  await click("确认清空");
  expect(useGamesHistoryStore.getState().records).toEqual([]);
});
