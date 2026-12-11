import { create } from "zustand";

import type {
  MusicAction,
  MusicEnqueueMode,
  MusicProgress,
  MusicSnapshot,
  MusicTrack,
} from "~/bindings";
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

/** 仅持有原生会话投影，查询资料由 TanStack Query 独占。 */
export const useMusicSession = create<{ snapshot: MusicSnapshot }>(() => ({
  snapshot: initial,
}));

export function receiveSnapshot(snapshot: MusicSnapshot) {
  const current = useMusicSession.getState().snapshot;
  if (snapshot.revision < current.revision) return;
  useMusicSession.setState({ snapshot });
}

export function receiveProgress(progress: MusicProgress) {
  const { snapshot } = useMusicSession.getState();
  if (
    snapshot.revision !== progress.revision ||
    snapshot.currentId !== progress.currentId
  )
    return;
  useMusicSession.setState({ snapshot: { ...snapshot, ...progress } });
}

export async function refreshSession() {
  receiveSnapshot(await musicSnapshot());
}

export async function controlMusic(action: MusicAction) {
  receiveSnapshot(await musicControl(action));
}

export async function enqueueMusic(
  tracks: MusicTrack[],
  mode: MusicEnqueueMode,
) {
  receiveSnapshot(await musicEnqueue(uniqueTracks(tracks), mode));
}

export function trackKey(track: MusicTrack) {
  return track.source + ":" + track.videoId + ":" + track.page;
}

export function timestamp(value: number) {
  const seconds = Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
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
