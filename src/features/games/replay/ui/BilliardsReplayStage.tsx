import "../../billiards/billiards.css";

import { Trans, useLingui } from "@lingui/react/macro";
import { TriangleAlert } from "lucide-react";
import { useState, useSyncExternalStore } from "react";

import { Button } from "~/components/ui/button";
import { StateView } from "~/components/workbench";
import { describeError } from "~/lib/errors";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import type { BilliardsMatchContext } from "../../billiards/billiards-match-view-types";
import { equipmentForState } from "../../billiards/physics/placement";
import { BilliardsStage } from "../../billiards/render/BilliardsStage";
import type {
  BilliardsHistoryPayload,
  BilliardsMode,
  BilliardsPresentation,
  BilliardsState,
} from "../../billiards/types";
import { BilliardsScoreBar } from "../../billiards/ui/BilliardsScoreBar";
import type { GameHistoryRecord } from "../../engine/storage/history";
import type { ReplayController } from "../controller";
import { BilliardsReplayNotices } from "./BilliardsReplayNotices";

const ignore = () => {};

export default function BilliardsReplayStage({
  controller,
  record,
}: {
  controller: ReplayController;
  record: GameHistoryRecord;
}) {
  const { t } = useLingui();
  const playback = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
  );
  const frame = controller.document.frames[playback.index];
  const state = frame.positions[0] as BilliardsState;
  const next = controller.document.frames[playback.index + 1];
  const payload = record.payload as BilliardsHistoryPayload;
  const [error, setError] = useState<unknown>(null);
  const [retry, setRetry] = useState(0);
  const desktop = useDesktopLayout();
  const mode = {
    kind: payload.mode,
    discipline: payload.discipline ?? "eight-ball",
    reds: payload.reds ?? 15,
    difficulty: payload.difficulty ?? "medium",
    playerBreaks: true,
  } as BilliardsMode;
  const match: BilliardsMatchContext = {
    mode,
    state,
    panel: null,
    canInteract: false,
    activeIsLocal: false,
    nominationPending: false,
    onPanel: ignore,
    onMove: () => false,
    snapshot: {
      state,
      phase: frame.finished ? "finished" : "awaiting-move",
      activeSeat: frame.activeSeat,
      winnerSeat: state.winnerSeat,
      moveCount: playback.index,
      outcome: null,
      viewerSeat: 0,
      participants: [],
    },
  };
  const nextState = next?.positions[0] as BilliardsState | undefined;
  const presentation =
    nextState && nextState.shotCount > state.shotCount
      ? (next?.presentation as BilliardsPresentation | undefined)
      : undefined;
  const presentationTime = controller.presentationTime(
    playback.index,
    playback.time,
  );
  return (
    <div className="billiards-game flex min-h-0 flex-1 flex-col">
      <BilliardsScoreBar
        key={playback.seekVersion}
        match={match}
        aiThinking={false}
        desktop={desktop}
      />
      {/* 球桌画布挂在 body 的 z-20，提示层沿用正常对局的 z-30。 */}
      <div className="billiards-stage relative z-30 min-h-0 flex-1">
        {error ? (
          <StateView
            kind="error"
            className="absolute inset-0"
            icon={<TriangleAlert className="size-4" />}
            title={describeError(error, t)}
            action={
              <Button
                variant="soft"
                size="sm"
                onClick={() => {
                  setError(null);
                  setRetry((value) => value + 1);
                }}
              >
                <Trans>重试</Trans>
              </Button>
            }
          />
        ) : (
          <BilliardsStage
            key={retry}
            state={state}
            equipment={equipmentForState(state)}
            resume
            interactive={false}
            followDraw={0}
            onShot={() => false}
            onPlaceCue={ignore}
            onPowerPreview={ignore}
            replay={
              presentation?.frames.length && presentationTime !== null
                ? {
                    presentation,
                    time: presentationTime,
                    playing: playback.playing,
                  }
                : undefined
            }
            onError={(cause) => {
              controller.pause();
              setError(cause);
            }}
          />
        )}
        {!error ? (
          <BilliardsReplayNotices
            frames={controller.document.frames}
            index={playback.index}
            elapsed={controller.timeline.starts[playback.index] + playback.time}
            starts={controller.timeline.starts}
            playing={playback.playing}
            motion={
              presentationTime !== null &&
              !!presentation &&
              (playback.playing || playback.time > 0)
            }
            seekVersion={playback.seekVersion}
            mode={mode}
          />
        ) : null}
      </div>
    </div>
  );
}
