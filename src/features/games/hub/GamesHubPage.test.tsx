// @vitest-environment happy-dom
import { setupI18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useSettingsStore } from "~/store/settings";

import { summarizeCheckpoint } from "../engine/storage/checkpoint-storage";
import { useGamesHistoryStore } from "../engine/storage/history";
import { computeGameStats } from "./game-stats";
import GamesHubPage from "./GamesHubPage";

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: ({
    children,
    to,
    ...props
  }: {
    children: ReactNode;
    to?: string;
    [key: string]: unknown;
  }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("~/features/activity/ActivityEntry", () => ({
  default: () => <button aria-label="activity" />,
}));
vi.mock("./use-game-checkpoints", () => ({
  useGameCheckpoints: () => [
    {
      gameId: "gomoku",
      savedAt: 1700000000000,
      modeKind: "ai",
      difficulty: "medium",
      moveCount: 14,
    },
  ],
}));

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const i18n = setupI18n({ locale: "zh-CN", messages: { "zh-CN": {} } });

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  useSettingsStore.setState({
    showGames: true,
    hiddenHomeCategories: [],
    homeEntryVisibility: {},
    homeEntryOrder: {},
  });
  useGamesHistoryStore.setState({ records: [] });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("小游戏大厅与统计聚合", () => {
  it("聚合胜率、可回放数与单人谜题无辅助最佳成绩", () => {
    const boardStats = computeGameStats([
      {
        id: "1",
        gameId: "gomoku",
        finishedAt: 100,
        replay: "ready",
        payload: { mode: "ai", winnerSeat: 0, localSeat: 0, moves: 20 },
      },
      {
        id: "2",
        gameId: "gomoku",
        finishedAt: 200,
        payload: { mode: "ai", winnerSeat: 1, localSeat: 0, moves: 22 },
      },
      {
        id: "3",
        gameId: "gomoku",
        finishedAt: 300,
        payload: { mode: "hotseat", winnerSeat: 0, moves: 18 },
      },
    ]);
    expect(boardStats).toEqual({
      total: 3,
      wins: 1,
      decided: 2,
      winRate: 50,
      replayable: 1,
      bestElapsedMs: null,
    });

    const puzzleStats = computeGameStats([
      {
        id: "p1",
        gameId: "sliding-puzzle",
        finishedAt: 100,
        payload: { size: 4, elapsedMs: 12000, moves: 40, assisted: true },
      },
      {
        id: "p2",
        gameId: "sliding-puzzle",
        finishedAt: 200,
        payload: { size: 4, elapsedMs: 25000, moves: 52, assisted: false },
      },
    ]);
    expect(puzzleStats.bestElapsedMs).toBe(25000);
  });

  it("安全投影棋类与谜题存档摘要并过滤已完成记录", () => {
    expect(
      summarizeCheckpoint({
        gameId: "go",
        savedAt: 1000,
        mode: { kind: "ai", difficulty: "hard", boardSize: 13 },
        history: [{}, {}, {}, {}],
      }),
    ).toMatchObject({
      gameId: "go",
      modeKind: "ai",
      difficulty: "hard",
      boardSize: 13,
      moveCount: 3,
    });
    expect(
      summarizeCheckpoint({
        gameId: "magic-cube",
        completed: true,
        started: true,
        base: { order: 3 },
        cursor: 5,
        offset: 0,
      }),
    ).toBeNull();
  });

  it("渲染分组游戏库、继续上次区与最近对局", async () => {
    useGamesHistoryStore.setState({
      records: [
        {
          id: "rec-1",
          gameId: "gomoku",
          finishedAt: 1700000001000,
          replay: "ready",
          payload: { mode: "ai", winnerSeat: 0, localSeat: 0, moves: 19 },
        },
      ],
    });
    await act(async () =>
      root.render(
        <I18nProvider i18n={i18n}>
          <GamesHubPage />
        </I18nProvider>,
      ),
    );
    expect(host.textContent).toContain("继续上次");
    expect(host.textContent).toContain("棋类对弈");
    expect(host.textContent).toContain("台球竞技");
    expect(host.textContent).toContain("单人谜题");
    expect(host.textContent).toContain("最近对局");
    expect(host.textContent).toContain("1 局 · 胜率 100%");
    expect(host.querySelector('a[aria-label="查看回放"]')).toBeTruthy();
  });
});
