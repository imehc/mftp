import { msg } from "@lingui/core/macro";

import type { MusicSnapshot, MusicStatus, MusicTrack } from "~/bindings";

import {
  controlMusic,
  enqueueMusic,
  trackKey,
  useMusicSession,
} from "../session";

export const playbackLabels = {
  play: msg({ message: "立即播放", comment: "开始播放所选歌曲" }),
  pause: msg({ message: "暂停", comment: "暂停当前歌曲并保留播放位置" }),
  resume: msg({ message: "继续播放", comment: "从暂停位置恢复当前歌曲" }),
  retry: msg({ message: "重试播放", comment: "重新解析并播放失败的歌曲" }),
  replay: msg({ message: "重新播放", comment: "当前歌曲结束后从头播放" }),
};

export function currentPlaybackIntent(status: MusicStatus) {
  if (status === "playing" || status === "loading") return "pause";
  if (status === "error") return "retry";
  if (status === "ended") return "replay";
  return "resume";
}

/** 所有入口共用同一状态规则，当前歌曲的操作保留播放位置。 */
export function trackPlayback(snapshot: MusicSnapshot, track: MusicTrack) {
  const key = trackKey(track);
  const index = snapshot.queue.findIndex(
    (entry) => trackKey(entry.track) === key,
  );
  const currentIndex = snapshot.queue.findIndex(
    (entry) => entry.id === snapshot.currentId,
  );
  const current = index >= 0 && index === currentIndex;
  const intent = current ? currentPlaybackIntent(snapshot.status) : "play";
  return {
    current,
    queued: index >= 0,
    entryId: snapshot.queue[index]?.id,
    active: intent === "pause",
    loading: current && snapshot.status === "loading",
    intent,
    canPlayNext: currentIndex >= 0 && !current && index !== currentIndex + 1,
  } as const;
}

export async function activateTrack(track: MusicTrack) {
  const state = trackPlayback(useMusicSession.getState().snapshot, track);
  if (state.current) {
    await controlMusic({ type: state.active ? "pause" : "play" });
  } else if (state.entryId) {
    await controlMusic({ type: "jump", value: state.entryId });
  } else {
    await enqueueMusic([track], "play");
  }
}
