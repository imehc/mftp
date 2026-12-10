import {
  commands,
  type MusicAction,
  type MusicEnqueueMode,
  type MusicLibraryAction,
  type MusicTrack,
} from "~/bindings";
import { unwrapCommand } from "~/lib/ipc-result";

export const musicSearch = (keyword: string, page: number) =>
  unwrapCommand(commands.musicSearch(keyword, page));
export const musicRecommendations = (videoId: string | null) =>
  unwrapCommand(commands.musicRecommendations(videoId));
export const musicParts = (videoId: string) =>
  unwrapCommand(commands.musicParts(videoId));
export const musicLibrary = () => unwrapCommand(commands.musicLibrary());
export const musicLibraryUpdate = (action: MusicLibraryAction) =>
  unwrapCommand(commands.musicLibraryUpdate(action));
export const musicSnapshot = () => commands.musicSnapshot();
export const musicControl = (action: MusicAction) =>
  unwrapCommand(commands.musicControl(action));
export const musicEnqueue = (tracks: MusicTrack[], mode: MusicEnqueueMode) =>
  unwrapCommand(commands.musicEnqueue(tracks, mode));
