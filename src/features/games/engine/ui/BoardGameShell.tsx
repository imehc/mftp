import { useNavigate } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";

import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { useGameAudio } from "../audio/use-game-audio";
import type { GameSessionStore } from "../game-session-store";
import { useGameLifecycle } from "../use-game-session";
import { BoardGameHeader } from "./BoardGameHeader";
import { GameHeaderActionsProvider } from "./GameHeaderActions";
import { GameSessionNotice } from "./GameSessionNotice";

type GameAudioSource = Parameters<typeof useGameAudio>[0];

interface BoardModeBase {
  kind: "ai" | "hotseat" | "online";
  localSeat?: number;
}

/**
 * 棋类通用页面壳体：
 * 桌面端保持同一个本地舞台实例贯穿「开局浮窗 ↔ 本地对局 ↔ 再来一局」，
 * 彻底消除开局切换时的画布卸载与重新初始化闪烁；移动端开局走独立中间页。
 */
export function BoardGameShell<
  Mode extends BoardModeBase,
  State,
  Move,
  Presentation,
  Observation = State,
>({
  title,
  help,
  audio,
  onUnlockAudio,
  store,
  renderModeMenu,
  renderOnline,
  renderMatch,
}: {
  title: ReactNode;
  help: ReactNode;
  audio: GameAudioSource;
  onUnlockAudio(): void;
  store: GameSessionStore<Mode, State, Move, Presentation, Observation>;
  renderModeMenu(onStart: (mode: Mode) => void, floating: boolean): ReactNode;
  renderOnline(props: {
    mode: Extract<Mode, { kind: "online" }>;
    onPlayingChange(playing: boolean): void;
    onLobbyExit(): void;
    onExit(): void;
    onFinishedChange(finished: boolean): void;
  }): ReactNode;
  renderMatch(props: {
    mode: Exclude<Mode, { kind: "online" }> | null;
    setupOverlay: ReactNode;
    onRematch(): void;
    onExit(): void;
    onFinishedChange(finished: boolean): void;
  }): ReactNode;
}) {
  return (
    <GameHeaderActionsProvider>
      <BoardGameShellContent
        title={title}
        help={help}
        audio={audio}
        onUnlockAudio={onUnlockAudio}
        store={store}
        renderModeMenu={renderModeMenu}
        renderOnline={renderOnline}
        renderMatch={renderMatch}
      />
    </GameHeaderActionsProvider>
  );
}

function BoardGameShellContent<
  Mode extends BoardModeBase,
  State,
  Move,
  Presentation,
  Observation = State,
>({
  title,
  help,
  audio,
  onUnlockAudio,
  store,
  renderModeMenu,
  renderOnline,
  renderMatch,
}: {
  title: ReactNode;
  help: ReactNode;
  audio: GameAudioSource;
  onUnlockAudio(): void;
  store: GameSessionStore<Mode, State, Move, Presentation, Observation>;
  renderModeMenu(onStart: (mode: Mode) => void, floating: boolean): ReactNode;
  renderOnline(props: {
    mode: Extract<Mode, { kind: "online" }>;
    onPlayingChange(playing: boolean): void;
    onLobbyExit(): void;
    onExit(): void;
    onFinishedChange(finished: boolean): void;
  }): ReactNode;
  renderMatch(props: {
    mode: Exclude<Mode, { kind: "online" }> | null;
    setupOverlay: ReactNode;
    onRematch(): void;
    onExit(): void;
    onFinishedChange(finished: boolean): void;
  }): ReactNode;
}) {
  const navigate = useNavigate();
  const desktop = useDesktopLayout();
  useGameAudio(audio);
  const lifecycle = useGameLifecycle(store);
  const { mode } = lifecycle;
  const [onlinePlaying, setOnlinePlaying] = useState(false);
  const [matchFinished, setMatchFinished] = useState(false);

  const exitToSetup = () => {
    setOnlinePlaying(false);
    setMatchFinished(false);
    void lifecycle.exit();
  };

  /** 退出对局后清理当前会话并直接返回小游戏大厅，不再停留于开局配置浮窗。 */
  const exitMatch = () => {
    setOnlinePlaying(false);
    setMatchFinished(false);
    void lifecycle.exit().then((ok) => {
      if (ok) void navigate({ to: "/", search: { category: "games" } });
    });
  };

  const restartMatch = () => {
    setMatchFinished(false);
    lifecycle.restart();
  };

  const startMode = (nextMode: Mode) => {
    onUnlockAudio();
    setMatchFinished(false);
    lifecycle.start(nextMode);
  };

  return (
    <main
      data-bottom-inset="scroll"
      className="ui-density-adaptive bg-background text-foreground flex h-full min-h-0 flex-col overflow-hidden"
    >
      {mode?.kind !== "online" || onlinePlaying ? (
        <BoardGameHeader
          title={title}
          help={help}
          active={mode !== null}
          finished={matchFinished}
          canExitWithoutConfirmation={store.canExitWithoutConfirmation}
          canRestart={mode?.kind !== "online"}
          onRestart={restartMatch}
          onExit={exitMatch}
        />
      ) : null}
      <GameSessionNotice store={store} onRestore={onUnlockAudio} />
      {lifecycle.status !== "ready"
        ? null
        : mode?.kind === "online"
          ? renderOnline({
              mode: mode as Extract<Mode, { kind: "online" }>,
              onPlayingChange: setOnlinePlaying,
              onLobbyExit: exitToSetup,
              onExit: exitMatch,
              onFinishedChange: setMatchFinished,
            })
          : !desktop && mode === null
            ? lifecycle.canStart
              ? renderModeMenu(startMode, false)
              : null
            : renderMatch({
                mode: mode as Exclude<Mode, { kind: "online" }> | null,
                setupOverlay:
                  mode === null && lifecycle.canStart
                    ? renderModeMenu(startMode, true)
                    : null,
                onRematch: () => {
                  lifecycle.rematch((current) =>
                    current.kind === "ai"
                      ? ({
                          ...current,
                          localSeat: current.localSeat === 0 ? 1 : 0,
                        } as Mode)
                      : current,
                  );
                  setMatchFinished(false);
                },
                onExit: exitMatch,
                onFinishedChange: setMatchFinished,
              })}
    </main>
  );
}
