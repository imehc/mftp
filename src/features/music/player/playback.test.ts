import { afterEach, expect, it, vi } from "vitest";

import type { MusicSnapshot, MusicTrack } from "~/bindings";
import { musicControl, musicEnqueue } from "~/lib/ipc";

import { receiveProgress, useMusicSession } from "../session";
import { activateTrack, trackPlayback } from "./playback";

vi.mock("~/lib/ipc", () => ({ musicControl: vi.fn(), musicEnqueue: vi.fn() }));

const initial = useMusicSession.getState().snapshot;
const track: MusicTrack = {
  source: "bilibili",
  videoId: "BV1234567890",
  page: 1,
  partId: "1",
  title: "第一首",
  creator: "",
  artworkUrl: "",
  durationSeconds: 180,
};
const other = { ...track, page: 2, partId: "2" };
const snapshot: MusicSnapshot = {
  ...initial,
  status: "playing",
  currentId: "first",
  queue: [
    { id: "first", track },
    { id: "second", track: other },
  ],
};

afterEach(() => {
  useMusicSession.setState({ snapshot: initial });
  vi.clearAllMocks();
});

it.each([
  ["playing", "pause"],
  ["loading", "pause"],
  ["paused", "resume"],
  ["error", "retry"],
  ["ended", "replay"],
] as const)(
  "当前歌曲状态为 %s 时操作为 %s，并保留队列位置",
  async (status, intent) => {
    const state = { ...snapshot, status };
    useMusicSession.setState({ snapshot: state });
    vi.mocked(musicControl).mockResolvedValue(state);
    expect(trackPlayback(state, track)).toMatchObject({
      intent,
      queued: true,
      canPlayNext: false,
    });
    await activateTrack(track);
    expect(musicControl).toHaveBeenCalledWith({
      type: intent === "pause" ? "pause" : "play",
    });
    expect(musicEnqueue).not.toHaveBeenCalled();
  },
);

it("点选队列里另一首歌按条目跳转并保留顺序", async () => {
  useMusicSession.setState({ snapshot });
  vi.mocked(musicControl).mockResolvedValue(snapshot);
  expect(trackPlayback(snapshot, other)).toMatchObject({
    queued: true,
    canPlayNext: false,
  });
  await activateTrack(other);
  expect(musicControl).toHaveBeenCalledWith({ type: "jump", value: "second" });
  expect(musicEnqueue).not.toHaveBeenCalled();
});

it("点选队列外的歌曲将其加入并播放", async () => {
  useMusicSession.setState({ snapshot });
  vi.mocked(musicEnqueue).mockResolvedValue(snapshot);
  const newTrack = { ...track, page: 3, partId: "3" };
  expect(trackPlayback(snapshot, newTrack)).toMatchObject({
    queued: false,
    canPlayNext: true,
  });
  await activateTrack(newTrack);
  expect(musicEnqueue).toHaveBeenCalledWith([newTrack], "play");
});

it("进度事件同步状态切换，仅时间变化时不替换快照引用", () => {
  const loadingState: MusicSnapshot = {
    ...snapshot,
    revision: 3,
    status: "loading",
  };
  useMusicSession.setState({
    snapshot: loadingState,
    playbackProgress: { position: 0, duration: 180 },
  });

  receiveProgress({
    revision: 3,
    currentId: "first",
    status: "playing",
    position: 1.5,
    duration: 180,
    error: null,
  });
  const afterTransition = useMusicSession.getState();
  expect(afterTransition.snapshot.status).toBe("playing");
  expect(afterTransition.playbackProgress.position).toBe(1.5);

  receiveProgress({
    revision: 3,
    currentId: "first",
    status: "playing",
    position: 2.0,
    duration: 180,
    error: null,
  });
  const afterTick = useMusicSession.getState();
  expect(afterTick.snapshot).toBe(afterTransition.snapshot);
  expect(afterTick.playbackProgress.position).toBe(2.0);
});
