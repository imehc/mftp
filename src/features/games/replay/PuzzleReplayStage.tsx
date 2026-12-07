import "../magic-cube/magic-cube.css";
import "../sliding-puzzle/sliding-puzzle.css";

import { Trans } from "@lingui/react/macro";
import { lazy, useState, useSyncExternalStore } from "react";

import { Alert, AlertDescription } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";

import type { CubeMove, CubeState } from "../magic-cube/types";
import type { PuzzleBoard } from "../sliding-puzzle/types";
import type { ReplayController } from "./controller";

const Cube = lazy(() =>
  import("../magic-cube/render/MagicCubeStage").then((m) => ({
    default: m.MagicCubeStage,
  })),
);
const Puzzle = lazy(() =>
  import("../sliding-puzzle/SlidingPuzzleBoard").then((m) => ({
    default: m.SlidingPuzzleBoard,
  })),
);

const ignore = () => {};

export default function PuzzleReplayStage({
  controller,
}: {
  controller: ReplayController;
}) {
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
  );
  const frame = controller.document.frames[state.index];
  if (error)
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center p-4">
        <Alert variant="destructive" className="max-w-md">
          <AlertDescription>
            <Trans>棋盘加载失败</Trans>
            <Button
              variant="outline"
              onClick={() => {
                setError(false);
                setRetry((value) => value + 1);
              }}
            >
              <Trans>重试</Trans>
            </Button>
          </AlertDescription>
        </Alert>
      </div>
    );
  if (controller.document.gameId === "sliding-puzzle")
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-3">
        <Puzzle
          board={frame.positions[0] as PuzzleBoard}
          animate={state.animate}
          disabled
          onMove={ignore}
        />
      </div>
    );
  return (
    <div className="relative min-h-0 flex-1">
      <Cube
        key={retry}
        cube={frame.positions[0] as CubeState}
        replayMove={
          state.animate ? ((frame.presentation as CubeMove) ?? null) : null
        }
        enabled
        observe
        busy={false}
        labels={false}
        selection={null}
        onTurn={ignore}
        onReady={ignore}
        onError={() => {
          controller.pause();
          setError(true);
        }}
      />
    </div>
  );
}
