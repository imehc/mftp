// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";

import { useSettingsStore as store } from "./settings";

async function migrate(state: Record<string, unknown>) {
  return (await store.persist.getOptions().migrate?.(state, 8)) as ReturnType<
    typeof store.getState
  >;
}

beforeEach(() => {
  localStorage.clear();
  store.setState(store.getInitialState(), true);
});

describe("启动偏好迁移与持久化", () => {
  it("保留原有恢复默认值和工具记录，同时兼容旧压缩入口", async () => {
    expect(
      await migrate({ lastTool: "library", locale: "en", showGames: true }),
    ).toMatchObject({
      startupMode: "last",
      lastPage: "library",
      locale: "en",
      hiddenHomeCategories: [],
    });
    expect(await migrate({ lastTool: "video-compress" })).toMatchObject({
      startupMode: "last",
      lastPage: "media-compress",
    });
    expect(
      await migrate({ restoreLastTool: false, lastTool: "crypto" }),
    ).toMatchObject({ startupMode: "home", lastPage: "crypto" });
  });

  it("显式首页模式不会被遗留恢复开关覆盖", async () => {
    expect(
      await migrate({
        startupMode: "home",
        restoreLastTool: true,
        lastPage: "go",
      }),
    ).toMatchObject({ startupMode: "home", lastPage: "go" });
  });

  it("保留有效手动目标与平台专属目标，清理无效记录", async () => {
    expect(
      await migrate({
        startupMode: "manual",
        manualPage: "lan-transfer",
        lastPage: "crypto",
      }),
    ).toMatchObject({
      startupMode: "manual",
      manualPage: "lan-transfer",
      lastPage: "crypto",
    });
    expect(
      await migrate({
        startupMode: "invalid",
        manualPage: "removed",
        lastPage: "removed",
        lastTool: "crypto",
      }),
    ).toMatchObject({ startupMode: "last", manualPage: null, lastPage: null });
    expect(await migrate({ lastPage: null, lastTool: "crypto" })).toMatchObject(
      { lastPage: null },
    );
  });

  it("启动模式、手动页面与小游戏记录持久化后能重新读取", async () => {
    store.getState().setStartupMode("manual");
    store.getState().setManualPage("xiangqi");
    store.getState().setLastPage("go");
    const saved = localStorage.getItem("mftp-settings")!;
    expect(JSON.parse(saved).version).toBe(store.persist.getOptions().version);
    store.setState({ startupMode: "home", manualPage: null, lastPage: null });
    localStorage.setItem("mftp-settings", saved);
    await store.persist.rehydrate();
    expect(store.getState()).toMatchObject({
      startupMode: "manual",
      manualPage: "xiangqi",
      lastPage: "go",
    });
  });

  it("工具访问更新统一页面记录，游戏访问不覆盖手动目标和模式", () => {
    store.getState().setStartupMode("manual");
    store.getState().setManualPage("library");
    store.getState().setLastTool("translation");
    expect(store.getState()).toMatchObject({
      lastPage: "translation",
      lastTool: "translation",
    });
    store.getState().setLastPage("billiards");
    expect(store.getState()).toMatchObject({
      lastPage: "billiards",
      startupMode: "manual",
      manualPage: "library",
    });
  });

  it("旧游戏快捷开关与分类开关保持一致，且保留其他隐藏分类", () => {
    store.getState().setHomeCategoryVisible("tools", false);
    store.getState().setShowGames(true);
    expect(store.getState()).toMatchObject({
      showGames: true,
      hiddenHomeCategories: ["tools"],
    });
    store.getState().setShowGames(false);
    expect(store.getState()).toMatchObject({
      showGames: false,
      hiddenHomeCategories: ["tools", "games"],
    });
    store.getState().setHomeCategoryVisible("games", true);
    expect(store.getState()).toMatchObject({
      showGames: true,
      hiddenHomeCategories: ["tools"],
    });
  });
});

describe("rsync 目录同步偏好迁移与持久化", () => {
  it("保留有效的同步方式与删除策略", async () => {
    expect(
      await migrate({
        directoryTransferMode: "rsync",
        rsyncDeleteExtraneous: true,
      }),
    ).toMatchObject({
      directoryTransferMode: "rsync",
      rsyncDeleteExtraneous: true,
    });
    expect(
      await migrate({
        directoryTransferMode: "direct",
        rsyncDeleteExtraneous: false,
      }),
    ).toMatchObject({
      directoryTransferMode: "direct",
      rsyncDeleteExtraneous: false,
    });
  });

  it("缺失或无效值恢复为压缩包并保留多余文件", async () => {
    expect(
      await migrate({
        directoryTransferMode: "removed",
        rsyncDeleteExtraneous: "yes",
      }),
    ).toMatchObject({
      directoryTransferMode: "archive",
      rsyncDeleteExtraneous: false,
    });
    expect(await migrate({})).toMatchObject({
      directoryTransferMode: "archive",
      rsyncDeleteExtraneous: false,
    });
  });

  it("切换同步方式不重置删除策略，重新读取后仍恢复", async () => {
    store.getState().setRsyncDeleteExtraneous(true);
    store.getState().setDirectoryTransferMode("rsync");
    store.getState().setDirectoryTransferMode("direct");
    expect(store.getState().rsyncDeleteExtraneous).toBe(true);
    store.getState().setDirectoryTransferMode("rsync");
    const saved = localStorage.getItem("mftp-settings")!;
    expect(JSON.parse(saved).version).toBe(store.persist.getOptions().version);
    store.setState({
      directoryTransferMode: "archive",
      rsyncDeleteExtraneous: false,
    });
    localStorage.setItem("mftp-settings", saved);
    await store.persist.rehydrate();
    expect(store.getState()).toMatchObject({
      directoryTransferMode: "rsync",
      rsyncDeleteExtraneous: true,
    });
  });
});

describe("划词翻译浮窗位置偏好", () => {
  it("旧版默认跟随选区，并在重读后恢复固定模式", async () => {
    localStorage.setItem(
      "mftp-settings",
      JSON.stringify({ state: {}, version: 10 }),
    );
    await store.persist.rehydrate();
    expect(store.getState().selectionPositionMode).toBe("follow");

    store.getState().setSelectionPositionMode("fixed");
    const saved = localStorage.getItem("mftp-settings")!;
    store.getState().setSelectionPositionMode("follow");
    localStorage.setItem("mftp-settings", saved);
    await store.persist.rehydrate();
    expect(store.getState().selectionPositionMode).toBe("fixed");
  });
});

it("迁移时丢弃已下线的入口和偏好，保留有效顺序、可见性和其他设置", async () => {
  const state = {
    lastTool: "removed",
    lastPage: "removed",
    manualPage: "removed",
    startupMode: "manual",
    hiddenHomeCategories: ["games", "removed"],
    homeEntryOrder: {
      removed: ["removed"],
      tools: ["todo", "removed", "vault", "todo"],
    },
    homeEntryVisibility: { vault: false, removed: false },
    removedPreference: true,
    sidebarSize: 24,
    sidebarCollapsed: true,
    gamesVolume: 0,
    locale: "en",
  };
  localStorage.setItem("mftp-settings", JSON.stringify({ version: 14, state }));
  await store.persist.rehydrate();

  const saved = JSON.parse(localStorage.getItem("mftp-settings")!);
  expect(saved.version).toBe(store.persist.getOptions().version);
  for (const settings of [store.getState(), saved.state]) {
    expect(settings).toMatchObject({
      lastTool: null,
      lastPage: null,
      manualPage: null,
      startupMode: "manual",
      hiddenHomeCategories: ["games"],
      sidebarSize: 24,
      sidebarCollapsed: true,
      gamesVolume: 0,
      locale: "en",
    });
    expect(settings.homeEntryOrder).toEqual({ tools: ["todo", "vault"] });
    expect(settings.homeEntryVisibility).toEqual({ vault: false });
    expect(settings).not.toHaveProperty("removedPreference");
  }
});
