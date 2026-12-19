import "./junqi.css";

import { Trans } from "@lingui/react/macro";
import { useNavigate } from "@tanstack/react-router";

import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { useGameAudio } from "../engine/audio/use-game-audio";
import { useGameSetup } from "../engine/storage/setup-preferences";
import { BoardGameHeader } from "../engine/ui/BoardGameHeader";
import { GameHeaderActionsProvider } from "../engine/ui/GameHeaderActions";
import { GameSessionNotice } from "../engine/ui/GameSessionNotice";
import { useGameLifecycle } from "../engine/use-game-session";
import { junqiAudio } from "./audio";
import { junqiSessions } from "./session";
import type { JunqiLocalMode, JunqiMode, JunqiVariant } from "./types";
import { JunqiHelp } from "./ui/JunqiHelp";
import { JunqiMatch } from "./ui/JunqiMatch";
import { JunqiModeMenu } from "./ui/JunqiModeMenu";
import { JunqiOnlineFlow } from "./ui/JunqiOnline";

export default function JunqiGame() {
  return (
    <GameHeaderActionsProvider>
      <JunqiGameContent />
    </GameHeaderActionsProvider>
  );
}

function JunqiGameContent() {
  const navigate = useNavigate();
  const desktop = useDesktopLayout();
  useGameAudio(junqiAudio);
  const lifecycle = useGameLifecycle(junqiSessions);
  const [preference, updateSetup] = useGameSetup("junqi");
  const variant = preference.variant ?? "open";
  const setVariant = (next: JunqiVariant) => updateSetup({ variant: next });

  const startMode = (mode: JunqiMode) => {
    junqiAudio.unlock();
    lifecycle.start(mode);
  };

  const exitToSetup = () => {
    void lifecycle.exit();
  };

  /** 退出对局后清理当前会话并直接返回小游戏大厅。 */
  const exitMatch = () => {
    void lifecycle.exit().then((ok) => {
      if (ok) void navigate({ to: "/", search: { category: "games" } });
    });
  };

  return (
    <main
      data-bottom-inset="scroll"
      className="ui-density-adaptive bg-background text-foreground flex h-full min-h-0 min-w-0 flex-col overflow-hidden"
    >
      {lifecycle.status !== "ready" ? (
        <>
          <BoardGameHeader
            title={<Trans>陆战棋</Trans>}
            active={false}
            finished={false}
            canRestart={false}
            onRestart={lifecycle.restart}
            onExit={lifecycle.exit}
            help={<JunqiHelp variant={variant} />}
          />
          <GameSessionNotice
            store={junqiSessions}
            onRestore={junqiAudio.unlock}
          />
        </>
      ) : lifecycle.mode?.kind === "online" ? (
        <JunqiOnlineFlow
          key={lifecycle.matchKey}
          variant={lifecycle.mode.variant}
          onLobbyExit={exitToSetup}
          onExit={exitMatch}
        />
      ) : !desktop && lifecycle.mode === null ? (
        <>
          <BoardGameHeader
            title={<Trans>陆战棋</Trans>}
            active={false}
            finished={false}
            canRestart={false}
            onRestart={lifecycle.restart}
            onExit={lifecycle.exit}
            help={<JunqiHelp variant={variant} />}
          />
          <GameSessionNotice
            store={junqiSessions}
            onRestore={junqiAudio.unlock}
          />
          {lifecycle.canStart ? (
            <JunqiModeMenu
              variant={variant}
              onVariant={setVariant}
              onStart={startMode}
            />
          ) : null}
        </>
      ) : (
        <JunqiMatch
          mode={lifecycle.mode as JunqiLocalMode | null}
          setupVariant={variant}
          setupLocalSeat={preference.localSeat === 1 ? 1 : 0}
          setupOverlay={
            lifecycle.mode === null && lifecycle.canStart ? (
              <JunqiModeMenu
                floating
                variant={variant}
                onVariant={setVariant}
                onStart={startMode}
              />
            ) : null
          }
          onRestart={() => {
            lifecycle.rematch((current) =>
              current?.kind === "ai"
                ? {
                    ...current,
                    localSeat: current.localSeat === 0 ? 1 : 0,
                  }
                : current,
            );
          }}
          onExit={exitMatch}
        />
      )}
    </main>
  );
}
