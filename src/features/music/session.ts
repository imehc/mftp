import { create } from "zustand";

import type {
  MusicAction,
  MusicEnqueueMode,
  MusicProgress,
  MusicSnapshot,
  MusicTrack,
} from "~/bindings";
import { formatClockDuration } from "~/lib/format";
import { musicControl, musicEnqueue, musicSnapshot } from "~/lib/ipc";

const initial: MusicSnapshot = {
  revision: 0,
  queue: [],
  currentId: null,
  status: "idle",
  position: 0,
  duration: 0,
  mode: "sequential",
  volume: 1,
  sleepTimer: null,
  error: null,
};

interface MusicPlaybackProgress {
  position: number;
  duration: number;
}

interface MusicSessionStore {
  snapshot: MusicSnapshot;
  /** 高频播放进度与会话结构分离，避免 250ms 进度事件触发列表与页面整树重渲染。 */
  playbackProgress: MusicPlaybackProgress;
  /** 本次应用运行期内是否已触发过播放（不持久化，用于冷启动不打扰）。 */
  sessionActivated: boolean;
  /** 用户是否手动关闭了迷你播放条（不持久化，再次播放或点歌时自动重置）。 */
  miniPlayerDismissed: boolean;
}

/** 仅持有原生会话投影与运行期显隐标记，查询资料由 TanStack Query 独占。 */
export const useMusicSession = create<MusicSessionStore>(() => ({
  snapshot: initial,
  playbackProgress: { position: 0, duration: 0 },
  sessionActivated: false,
  miniPlayerDismissed: false,
}));

export function isMusicAudible(status: MusicSnapshot["status"]) {
  return status === "playing" || status === "loading";
}

export function receiveSnapshot(snapshot: MusicSnapshot) {
  const state = useMusicSession.getState();
  if (snapshot.revision < state.snapshot.revision) return;
  const audible = isMusicAudible(snapshot.status);
  const hasTrack =
    !!snapshot.currentId &&
    snapshot.queue.some((entry) => entry.id === snapshot.currentId);
  useMusicSession.setState({
    snapshot,
    playbackProgress: {
      position: snapshot.position,
      duration: snapshot.duration,
    },
    sessionActivated: state.sessionActivated || audible,
    miniPlayerDismissed:
      audible || !hasTrack ? false : state.miniPlayerDismissed,
  });
}

export function receiveProgress(progress: MusicProgress) {
  const { snapshot, playbackProgress } = useMusicSession.getState();
  if (
    snapshot.revision !== progress.revision ||
    snapshot.currentId !== progress.currentId
  )
    return;
  const statusChanged =
    snapshot.status !== progress.status || snapshot.error !== progress.error;
  const progressChanged =
    playbackProgress.position !== progress.position ||
    playbackProgress.duration !== progress.duration;
  if (!statusChanged && !progressChanged) return;
  const nextSnapshot = statusChanged
    ? { ...snapshot, status: progress.status, error: progress.error }
    : snapshot;
  const audible = isMusicAudible(nextSnapshot.status);
  useMusicSession.setState((state) => ({
    snapshot: nextSnapshot,
    playbackProgress: {
      position: progress.position,
      duration: progress.duration,
    },
    sessionActivated: state.sessionActivated || audible,
    miniPlayerDismissed: audible ? false : state.miniPlayerDismissed,
  }));
}

export function dismissMiniPlayer() {
  useMusicSession.setState({ miniPlayerDismissed: true });
}

export async function refreshSession() {
  receiveSnapshot(await musicSnapshot());
}

export async function controlMusic(action: MusicAction) {
  const snapshot = await musicControl(action);
  receiveSnapshot(snapshot);
  if (
    action.type === "play" ||
    action.type === "next" ||
    action.type === "previous" ||
    action.type === "jump"
  ) {
    useMusicSession.setState({
      sessionActivated: true,
      miniPlayerDismissed: false,
    });
  }
}

export async function enqueueMusic(
  tracks: MusicTrack[],
  mode: MusicEnqueueMode,
) {
  const snapshot = await musicEnqueue(uniqueTracks(tracks), mode);
  receiveSnapshot(snapshot);
  if (mode === "play" || mode === "replace") {
    useMusicSession.setState({
      sessionActivated: true,
      miniPlayerDismissed: false,
    });
  }
}

export function trackKey(track: MusicTrack) {
  return track.source + ":" + track.videoId + ":" + track.page;
}

export function timestamp(value: number) {
  return formatClockDuration(value, {
    padMinutes: false,
    showHours: false,
    fallback: "0:00",
  });
}

/** 分页边界可能重复返回歌曲，保留第一次出现的顺序。 */
export function uniqueTracks(tracks: MusicTrack[]) {
  const seen = new Set<string>();
  return tracks.filter((track) => {
    const key = trackKey(track);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
