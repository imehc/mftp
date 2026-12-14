import {
  commands,
  type MusicAction,
  type MusicDownloadMetadataInput,
  type MusicEnqueueMode,
  type MusicLibraryAction,
  type MusicLyricsSaveInput,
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
export const musicDownloadUpdateMetadata = (
  input: MusicDownloadMetadataInput,
) => unwrapCommand(commands.musicDownloadUpdateMetadata(input));
export const musicDownloadArtwork = (key: string) =>
  unwrapCommand(commands.musicDownloadArtwork(key));
export const musicArtworkSearch = (title: string, artist: string) =>
  unwrapCommand(commands.musicArtworkSearch(title, artist));
export const musicDownloadDelete = (key: string) =>
  unwrapCommand(commands.musicDownloadDelete(key));
export const musicDownloadDeleteMany = (keys: string[]) =>
  unwrapCommand(commands.musicDownloadDeleteMany(keys));
export const musicLyricsGet = (key: string) =>
  unwrapCommand(commands.musicLyricsGet(key));
export const musicLyricsSearch = (
  title: string,
  artist: string,
  durationSeconds: number | null,
) => unwrapCommand(commands.musicLyricsSearch(title, artist, durationSeconds));
export const musicLyricsAutoMatch = (
  key: string,
  title: string,
  artist: string,
  durationSeconds: number | null,
) =>
  unwrapCommand(
    commands.musicLyricsAutoMatch(key, title, artist, durationSeconds),
  );
export const musicLyricsSave = (input: MusicLyricsSaveInput) =>
  unwrapCommand(commands.musicLyricsSave(input));
export const musicLyricsDelete = (key: string) =>
  unwrapCommand(commands.musicLyricsDelete(key));
export const musicSnapshot = () => commands.musicSnapshot();
export const musicControl = (action: MusicAction) =>
  unwrapCommand(commands.musicControl(action));
export const musicEnqueue = (tracks: MusicTrack[], mode: MusicEnqueueMode) =>
  unwrapCommand(commands.musicEnqueue(tracks, mode));
