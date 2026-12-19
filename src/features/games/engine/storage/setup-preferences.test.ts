// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";

import { parseSetupPreferences, useGameSetupStore } from "./setup-preferences";

afterEach(() => {
  useGameSetupStore.setState({ games: {} });
  vi.restoreAllMocks();
});

it("只读取有效游戏的开局偏好，丢弃额外会话和凭据字段", () => {
  expect(
    parseSetupPreferences({
      go: {
        mode: "online",
        boardSize: 13,
        token: "do-not-retain",
        session: { id: "old" },
      },
      chess: { difficulty: "invalid" },
      billiards: { discipline: "snooker", reds: 6, playerBreaks: false },
      unknown: { mode: "ai" },
    }),
  ).toEqual({
    go: { mode: "online", boardSize: 13 },
    billiards: { discipline: "snooker", reds: 6, playerBreaks: false },
  });
});

it("偏好按游戏合并持久化，重新水合保留选择但不创建对局", async () => {
  useGameSetupStore.getState().update("go", { boardSize: 9, mode: "hotseat" });
  useGameSetupStore.getState().update("go", { difficulty: "hard" });
  useGameSetupStore.getState().update("chess", { localSeat: 1 });
  useGameSetupStore.getState().update("magic-cube", { showOutline: false });
  const persisted = localStorage.getItem("mftp-games-setup")!;
  useGameSetupStore.setState({ games: {} });
  localStorage.setItem("mftp-games-setup", persisted);
  await useGameSetupStore.persist.rehydrate();
  expect(useGameSetupStore.getState().games).toEqual({
    go: { boardSize: 9, mode: "hotseat", difficulty: "hard" },
    chess: { localSeat: 1 },
    "magic-cube": { showOutline: false },
  });
});
