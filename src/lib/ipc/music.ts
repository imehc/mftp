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
export const musicDownloads = () => unwrapCommand(commands.musicDownloads());
export const musicDownload = (track: MusicTrack) =>
  unwrapCommand(commands.musicDownload(track));
export const musicDownloadCancel = (key: string) =>
  unwrapCommand(commands.musicDownloadCancel(key));
export const musicDownloadRename = (key: string, name: string) =>
  unwrapCommand(commands.musicDownloadRename(key, name));
export const musicDownloadDelete = (key: string) =>
  unwrapCommand(commands.musicDownloadDelete(key));
export const musicDownloadDeleteMany = (keys: string[]) =>
  unwrapCommand(commands.musicDownloadDeleteMany(keys));
export const musicSnapshot = () => commands.musicSnapshot();
export const musicControl = (action: MusicAction) =>
  unwrapCommand(commands.musicControl(action));
export const musicEnqueue = (tracks: MusicTrack[], mode: MusicEnqueueMode) =>
  unwrapCommand(commands.musicEnqueue(tracks, mode));
