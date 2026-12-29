import { Channel } from "@tauri-apps/api/core";
import type { PhysicalPosition } from "@tauri-apps/api/dpi";

import type {
  AgentSessionQueryProgress,
  AgentSessionScanProgress,
  AppDataUsageProgress,
  BackupProgress,
  GamePartyEvent,
  LogReadProgress,
  TranslationOutput,
  WindowChromeFullscreen,
} from "~/bindings";
import type { Material } from "~/lib/material-theme";

/** 窗口控制读取真实最大化状态；订阅由主窗口外壳释放。 */
export async function listenWindowResize(receive: () => void) {
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  return getCurrentWindow().onResized(receive);
}

/** macOS 在进入、退出全屏开始时同步顶部按钮与标题的目标位置。 */
export async function listenWindowChromeFullscreen(
  receive: (fullscreen: boolean) => void,
) {
  const { listen } = await import("@tauri-apps/api/event");
  return listen<WindowChromeFullscreen>("window://chrome-fullscreen", (event) =>
    receive(event.payload.fullscreen),
  );
}

/** Android 原生宿主发送标准返回按键；preventDefault 表示本次已消费。 */
export function listenMobileBack(onBack: () => boolean) {
  const listener = (event: KeyboardEvent) => {
    if (event.key === "BrowserBack" && !event.defaultPrevented && onBack())
      event.preventDefault();
  };

  document.addEventListener("keydown", listener);
  return () => document.removeEventListener("keydown", listener);
}

/**
 * 与 Rust 后端共享的事件名。
 *
 * 这些字符串是一种契约：每一个都必须与 Rust 侧传给 `app.emit(...)` 的
 * 字面量完全一致。集中放在这里，重命名时会在每个监听处暴露为类型错误，
 * 而不是静默失效。
 *
 * 命名因历史原因并不统一 —— `sftp-transfer-progress` 早于后续模块采用的
 * `scheme://` 约定。事件值完全保持后端发出的原样；这里只集中管理引用。
 */

/**
 * SFTP 任务的传输进度（后端通道位于
 * `src-tauri/src/transfer.rs`）。载荷类型：`TransferProgress`。
 *
 * 线上的事件值早于 `scheme://` 约定；重命名它需要前后端协调改动，
 * 却没有任何功能收益。
 */
export const TRANSFER_PROGRESS = "sftp-transfer-progress";
export const TRANSFER_CONTROL = "sftp://transfer-control";

export async function listenAgentSessionScan(
  requestId: string,
  receive: (progress: AgentSessionScanProgress) => void,
) {
  const { listen } = await import("@tauri-apps/api/event");
  return listen<AgentSessionScanProgress>(
    `agent-sessions://scan/${requestId}`,
    (event) => receive(event.payload),
  );
}

export async function listenAgentSessionQuery(
  requestId: string,
  receive: (progress: AgentSessionQueryProgress) => void,
) {
  const { listen } = await import("@tauri-apps/api/event");
  return listen<AgentSessionQueryProgress>(
    `agent-sessions://query/${requestId}`,
    (event) => receive(event.payload),
  );
}

export async function listenLogReadProgress(
  requestId: string,
  receive: (progress: LogReadProgress) => void,
) {
  const { listen } = await import("@tauri-apps/api/event");
  return listen<LogReadProgress>(`logs://read-progress/${requestId}`, (event) =>
    receive(event.payload),
  );
}

export async function listenAppDataUsage(
  requestId: string,
  receive: (progress: AppDataUsageProgress) => void,
) {
  const { listen } = await import("@tauri-apps/api/event");
  return listen<AppDataUsageProgress>(
    `app-data://usage/${requestId}`,
    (event) => receive(event.payload),
  );
}

export async function listenBackupProgress(
  requestId: string,
  receive: (progress: BackupProgress) => void,
) {
  const { listen } = await import("@tauri-apps/api/event");
  return listen<BackupProgress>(
    `app-data://backup-progress/${requestId}`,
    (event) => receive(event.payload),
  );
}

/** 由 `src-tauri/src/adapters/room_events.rs` 发出，对应游戏房间的生命周期。 */
export const GAME_ROOM_PEER = "game-room://peer";
export const GAME_ROOM_MESSAGE = "game-room://message";
export const GAME_ROOM_CLOSED = "game-room://closed";
export const GAME_PARTY_EVENT = "game-room://party";

export async function listenGameParty(
  receive: (event: GamePartyEvent) => void,
) {
  const { listen } = await import("@tauri-apps/api/event");
  return listen<GamePartyEvent>(GAME_PARTY_EVENT, (event) =>
    receive(event.payload),
  );
}

/**
 * SSH 终端事件按会话区分，因此事件名中带有会话 id。
 * 由 `src-tauri/src/adapters/ssh.rs` 以相同结构生成。
 */
export const sshDataEvent = (sessionId: string) => `ssh://data/${sessionId}`;
export const sshClosedEvent = (sessionId: string) =>
  `ssh://closed/${sessionId}`;

/** 诗词库的同步 / 导入 / 索引进度。载荷类型：`PoetrySyncProgress`。 */
export const LIBRARY_SYNC_PROGRESS = "library://sync-progress";

/** 系统朗读的实际播放状态，载荷类型为 SpeechSnapshot。 */
export const SPEECH_STATE = "speech://state";

/**
 * 外部服务活动面板出现新版本。载荷为空；监听方据此重读快照，
 * 事件本身不携带记录内容。游标仍是权威信号，事件只是提示。
 */
export const ACTIVITY_PANEL = "diagnostics://activity";
export const ANDROID_UPDATER_PROGRESS = "android-updater://progress";
export const TODO_CHANGED = "todo://changed";

/** MCP 服务实际监听生命周期变化；载荷为空，监听方重读共享状态查询。 */
export const MCP_STATUS = "mcp://status";

/** 单次诗词译文生成的流式增量。载荷类型：`PoetryTranslationStreamEvent`。 */
export const poetryTranslationStreamEvent = (requestId: string) =>
  `ai://poetry-translation/${requestId}`;

/** 离线翻译正文只通过发起窗口所属通道交付。 */
export function translationOutputChannel(
  onOutput: (output: TranslationOutput) => void,
) {
  return new Channel<TranslationOutput>(onOutput);
}

/** 桌面原生拖放的订阅入口；取消订阅由页面生命周期负责。 */
export async function listenNativeFileDrop(
  onDrop: (paths: string[], position: PhysicalPosition) => void,
  onHover: (hovering: boolean, position?: PhysicalPosition) => void,
) {
  const { getCurrentWebview } = await import("@tauri-apps/api/webview");
  return getCurrentWebview().onDragDropEvent((event) => {
    onHover(
      event.payload.type === "enter" || event.payload.type === "over",
      event.payload.type === "leave" ? undefined : event.payload.position,
    );
    if (event.payload.type === "drop")
      onDrop(event.payload.paths, event.payload.position);
  });
}

/** 翻译通知只携带失效信号，正文由当前窗口向后端读取。 */
export const TRANSLATION_MODELS_CHANGED = "translation://models";
export const TRANSLATION_HISTORY_CHANGED = "translation://history";
export const SELECTION_CHANGED = "selection://changed";
export const SELECTION_STATUS = "selection://status";
export const SELECTION_MODEL = "selection://model";
export const SELECTION_TOOL = "selection://tool";
export const SELECTION_APPEARANCE = "selection://appearance";

export interface SelectionAppearancePayload {
  mode: "system" | "light" | "dark";
  colorTheme: string;
  material: Material;
  cjkFont: string;
  displaySize: { mode: "system" | "manual"; scale: number };
  locale: string;
}

export async function emitSelectionAppearance(
  payload: SelectionAppearancePayload,
) {
  const { emitTo } = await import("@tauri-apps/api/event");
  await Promise.allSettled([
    emitTo("translation-selection", SELECTION_APPEARANCE, payload),
    emitTo("translation-selection-pending", SELECTION_APPEARANCE, payload),
  ]);
}

export async function listenSelectionAppearance(
  receive: (payload: SelectionAppearancePayload) => void,
) {
  const { listen } = await import("@tauri-apps/api/event");
  return listen<SelectionAppearancePayload>(SELECTION_APPEARANCE, (event) =>
    receive(event.payload),
  );
}

export async function listenTranslationEvent(
  name: string,
  receive: () => void,
) {
  const { listen } = await import("@tauri-apps/api/event");
  return listen(name, receive);
}

/** 音乐会话与进度由进程级原生服务推送，队列只在结构变化时发送。 */
export async function listenMusic(
  receive: (snapshot: import("~/bindings").MusicSnapshot) => void,
  progress: (event: import("~/bindings").MusicProgress) => void,
  library: () => void,
  download?: (event: import("~/bindings").MusicDownloadEvent) => void,
) {
  const { listen } = await import("@tauri-apps/api/event");
  const listeners: (() => void)[] = [];
  try {
    listeners.push(
      await listen<import("~/bindings").MusicSnapshot>(
        "music://state",
        (event) => receive(event.payload),
      ),
    );
    listeners.push(
      await listen<import("~/bindings").MusicProgress>(
        "music://progress",
        (event) => progress(event.payload),
      ),
    );
    listeners.push(await listen("music://library", library));
    if (download) {
      listeners.push(
        await listen<import("~/bindings").MusicDownloadEvent>(
          "music://download",
          (event) => download(event.payload),
        ),
      );
    }
    return () => listeners.forEach((unlisten) => unlisten());
  } catch (error) {
    listeners.forEach((unlisten) => unlisten());
    throw error;
  }
}
