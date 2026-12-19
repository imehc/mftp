import { beforeEach, describe, expect, it } from "vitest";

import type { MusicSnapshot, MusicTrack } from "~/bindings";

import {
  dismissMiniPlayer,
  receiveSnapshot,
  useMusicSession,
} from "../session";
import {
  type MiniPlayerVisibilityInput,
  resolveMiniPlayerSurface,
} from "./visibility";

const sampleTrack: MusicTrack = {
  source: "bilibili",
  videoId: "BV1xx411c7mD",
  partId: "1",
  page: 1,
  title: "测试曲目",
  creator: "测试作者",
  durationSeconds: 180,
  artworkUrl: "",
};

function makeSnapshot(overrides: Partial<MusicSnapshot> = {}): MusicSnapshot {
  return {
    revision: 1,
    queue: [{ id: "q1", track: sampleTrack }],
    currentId: "q1",
    status: "paused",
    position: 10,
    duration: 180,
    mode: "sequential",
    volume: 1,
    sleepTimer: null,
    error: null,
    ...overrides,
  };
}

function baseInput(
  overrides: Partial<MiniPlayerVisibilityInput> = {},
): MiniPlayerVisibilityInput {
  return {
    hasCurrentTrack: true,
    status: "paused",
    pathname: "/tools/ssh-sftp",
    musicEntryHidden: false,
    mode: "active",
    sessionActivated: false,
    dismissed: false,
    desktop: true,
    minimized: false,
    ...overrides,
  };
}

describe("音乐迷你播放栏显隐决策", () => {
  it("无当前曲目或位于全屏播放器时始终隐藏", () => {
    expect(
      resolveMiniPlayerSurface(
        baseInput({ hasCurrentTrack: false, status: "playing" }),
      ),
    ).toBe("hidden");
    expect(
      resolveMiniPlayerSurface(
        baseInput({
          pathname: "/music/player",
          status: "playing",
          sessionActivated: true,
        }),
      ),
    ).toBe("hidden");
  });

  it("冷启动未播放时在非音乐页按模式决策，在音乐页默认可见以便续播", () => {
    expect(resolveMiniPlayerSurface(baseInput({ mode: "active" }))).toBe(
      "hidden",
    );
    expect(resolveMiniPlayerSurface(baseInput({ mode: "music-only" }))).toBe(
      "hidden",
    );
    expect(resolveMiniPlayerSurface(baseInput({ mode: "always" }))).toBe(
      "bottom",
    );
    expect(
      resolveMiniPlayerSurface(
        baseInput({ pathname: "/music", mode: "active" }),
      ),
    ).toBe("bottom");
    expect(
      resolveMiniPlayerSurface(
        baseInput({ pathname: "/music", mode: "music-only" }),
      ),
    ).toBe("bottom");
  });

  it("本次会话激活后在非音乐页按模式显示或隐藏，并遵循桌面收起偏好", () => {
    expect(
      resolveMiniPlayerSurface(
        baseInput({ sessionActivated: true, status: "paused" }),
      ),
    ).toBe("bottom");
    expect(
      resolveMiniPlayerSurface(
        baseInput({
          sessionActivated: true,
          status: "playing",
          minimized: true,
        }),
      ),
    ).toBe("sidebar");
    expect(
      resolveMiniPlayerSurface(
        baseInput({
          sessionActivated: true,
          status: "playing",
          desktop: false,
          minimized: true,
        }),
      ),
    ).toBe("bottom");
    expect(
      resolveMiniPlayerSurface(
        baseInput({
          sessionActivated: true,
          status: "playing",
          mode: "music-only",
        }),
      ),
    ).toBe("hidden");
  });

  it("手动关闭播放栏后在各页面保持隐藏，直到再次进入播放或加载态", () => {
    expect(
      resolveMiniPlayerSurface(
        baseInput({
          sessionActivated: true,
          dismissed: true,
          mode: "always",
        }),
      ),
    ).toBe("hidden");
    expect(
      resolveMiniPlayerSurface(
        baseInput({
          pathname: "/music",
          sessionActivated: true,
          dismissed: true,
        }),
      ),
    ).toBe("hidden");
    expect(
      resolveMiniPlayerSurface(
        baseInput({
          status: "playing",
          dismissed: true,
        }),
      ),
    ).toBe("bottom");
  });

  it("隐藏音乐入口后静默态彻底隐藏，但外部触发正在播放时仍兜底展示控制条", () => {
    expect(
      resolveMiniPlayerSurface(
        baseInput({
          musicEntryHidden: true,
          mode: "always",
          sessionActivated: true,
          status: "paused",
        }),
      ),
    ).toBe("hidden");
    expect(
      resolveMiniPlayerSurface(
        baseInput({
          musicEntryHidden: true,
          mode: "music-only",
          status: "playing",
        }),
      ),
    ).toBe("bottom");
    expect(
      resolveMiniPlayerSurface(
        baseInput({
          musicEntryHidden: true,
          status: "loading",
          minimized: true,
        }),
      ),
    ).toBe("sidebar");
  });
});

describe("音乐会话运行期激活与关闭态跃迁", () => {
  beforeEach(() => {
    useMusicSession.setState({
      snapshot: makeSnapshot({
        revision: 0,
        queue: [],
        currentId: null,
        status: "idle",
      }),
      sessionActivated: false,
      miniPlayerDismissed: false,
    });
  });

  it("冷启动恢复暂停队列不激活全局播放条，进入播放后激活并清除关闭态", () => {
    receiveSnapshot(makeSnapshot({ revision: 1, status: "paused" }));
    expect(useMusicSession.getState().sessionActivated).toBe(false);
    expect(useMusicSession.getState().miniPlayerDismissed).toBe(false);

    dismissMiniPlayer();
    expect(useMusicSession.getState().miniPlayerDismissed).toBe(true);

    receiveSnapshot(makeSnapshot({ revision: 2, status: "playing" }));
    expect(useMusicSession.getState().sessionActivated).toBe(true);
    expect(useMusicSession.getState().miniPlayerDismissed).toBe(false);
  });

  it("清空队列后重置关闭标记，避免后续重新加歌被历史关闭态隐藏", () => {
    receiveSnapshot(makeSnapshot({ revision: 1, status: "paused" }));
    dismissMiniPlayer();
    expect(useMusicSession.getState().miniPlayerDismissed).toBe(true);

    receiveSnapshot(
      makeSnapshot({ revision: 2, queue: [], currentId: null, status: "idle" }),
    );
    expect(useMusicSession.getState().miniPlayerDismissed).toBe(false);
  });
});
