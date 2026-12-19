import type { ReactNode } from "react";

import { useSettingsStore } from "~/store/settings";

import { useOptionalMatchSnapshot } from "../../engine/match";
import { GameSessionNotice } from "../../engine/ui/GameSessionNotice";
import { useLocalGameSession } from "../../engine/use-game-session";
import { junqiAudio, playJunqiMove } from "../audio";
import { createInitialState } from "../rules/rules";
import { projectView } from "../rules/visibility";
import { junqiSessions } from "../session";
import type { JunqiLocalMode, JunqiVariant, Side } from "../types";
import type { JunqiView } from "../view-types";
import { JunqiMatchView } from "./JunqiMatchView";

const PREVIEW_VIEWS = new Map<JunqiVariant, JunqiView>();

function previewViewFor(variant: JunqiVariant): JunqiView {
  let cached = PREVIEW_VIEWS.get(variant);
  if (!cached) {
    cached = projectView(createInitialState(variant, 1), 0);
    PREVIEW_VIEWS.set(variant, cached);
  }
  return cached;
}

interface MatchProps {
  mode: JunqiLocalMode | null;
  setupVariant: JunqiVariant;
  setupLocalSeat: Side;
  setupOverlay?: ReactNode;
  onRestart(): void;
  onExit(): void;
}

export function JunqiMatch({
  mode,
  setupVariant,
  setupLocalSeat,
  setupOverlay = null,
  onRestart,
  onExit,
}: MatchProps) {
  const volume = useSettingsStore((state) => state.gamesVolume);
  const session = useLocalGameSession(junqiSessions, ({ resolution }) => {
    if (resolution.presentation.moved)
      playJunqiMove(volume, resolution.presentation.capture);
  });
  const runner = session?.runner ?? null;
  const local = session?.local ?? null;
  const snapshot = useOptionalMatchSnapshot(runner);
  const live = Boolean(mode && runner && snapshot);
  const activeMode: JunqiLocalMode = mode ?? {
    kind: "ai",
    difficulty: "medium",
    variant: setupVariant,
    localSeat: setupLocalSeat,
  };
  const view = snapshot?.state.view ?? previewViewFor(setupVariant);
  const interactive =
    live &&
    snapshot!.phase === "awaiting-move" &&
    snapshot!.activeSeat === activeMode.localSeat;

  return (
    <JunqiMatchView
      mode={activeMode}
      view={view}
      localSeat={activeMode.localSeat}
      interactive={interactive}
      recordId={runner?.id ?? "preview"}
      canRecord={live}
      setupOverlay={!live ? setupOverlay : null}
      setupActive={!live}
      onRestart={onRestart}
      onExit={onExit}
      canExitWithoutConfirmation={junqiSessions.canExitWithoutConfirmation}
      notice={
        <GameSessionNotice
          store={junqiSessions}
          onRestore={junqiAudio.unlock}
        />
      }
      onAction={(action) => {
        if (
          !live ||
          !runner ||
          !local ||
          runner.getSnapshot() !== snapshot ||
          !local.awaitingInput ||
          !interactive
        )
          return;
        local.submit(
          action.type === "arrange"
            ? {
                type: "arrange",
                seed: crypto.getRandomValues(new Uint32Array(1))[0],
              }
            : action,
        );
      }}
    />
  );
}
