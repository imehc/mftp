import { Trans, useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { History, RotateCw, TriangleAlert } from "lucide-react";
import {
  lazy,
  Suspense,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";

import { Button } from "~/components/ui/button";
import { StateView } from "~/components/workbench";
import { previousAppLocation } from "~/features/navigation/back-history";
import { describeError } from "~/lib/errors";

import { gameMetadata } from "../engine/game-catalog";
import {
  type GameHistoryRecord,
  useGamesHistoryStore,
} from "../engine/storage/history";
import { BoardGameHeader } from "../engine/ui/BoardGameHeader";
import { GameHeaderActionsProvider } from "../engine/ui/GameHeaderActions";
import { GameInfoPopover } from "../engine/ui/GameInfoPopover";
import { summarizeHistory } from "../history/history-summary";
import { ReplayController } from "./controller";
import { replayQuery } from "./queries";
import type { ReplayDocument } from "./types";
import { ReplayControls } from "./ui/ReplayControls";
import { ReplayHelp } from "./ui/ReplayHelp";
import { ReplayMatchStatus } from "./ui/ReplayMatchStatus";

const PublicStage = lazy(() => import("./ui/PublicReplayStage"));
const JunqiStage = lazy(() => import("./ui/JunqiReplayStage"));
const PuzzleStage = lazy(() => import("./ui/PuzzleReplayStage"));
const BilliardsStage = lazy(() => import("./ui/BilliardsReplayStage"));

const ignore = () => {};

function Loading() {
  return (
    <StateView
      kind="loading"
      className="min-h-0 flex-1"
      title={<Trans>正在读取回放…</Trans>}
    />
  );
}

export default function ReplayPage({
  recordId,
  from,
}: {
  recordId: string;
  from: string;
}) {
  const { t } = useLingui();
  const router = useRouter();
  const record = useGamesHistoryStore((state) =>
    state.records.find((entry) => entry.id === recordId),
  );
  const query = useQuery({ ...replayQuery(recordId), enabled: !!record });

  const back = () => {
    if (previousAppLocation(router.history)?.href === from)
      router.history.back();
    else void router.navigate({ href: from, replace: true });
  };

  if (record && query.data)
    return (
      <ReplayPlayer
        key={recordId}
        record={record}
        document={query.data}
        onBack={back}
      />
    );
  return (
    <main
      data-bottom-inset="scroll"
      className="ui-density-adaptive bg-background text-foreground flex h-full min-h-0 flex-col overflow-hidden"
    >
      <BoardGameHeader
        title={<Trans>对局回放</Trans>}
        variant="replay"
        active={false}
        finished
        canRestart={false}
        onRestart={ignore}
        onExit={back}
      />
      {record && query.isPending ? (
        <Loading />
      ) : query.error ? (
        <StateView
          kind="error"
          className="min-h-0 flex-1"
          icon={<TriangleAlert className="size-4" />}
          title={describeError(query.error, t)}
          action={
            <Button
              variant="soft"
              size="sm"
              onClick={() => void query.refetch()}
            >
              <Trans>重试</Trans>
            </Button>
          }
        />
      ) : (
        <StateView
          kind="empty"
          className="min-h-0 flex-1"
          icon={<History className="size-4" />}
          title={<Trans>暂无回放数据</Trans>}
          action={
            <Button variant="soft" size="sm" onClick={back}>
              <Trans>返回历史记录</Trans>
            </Button>
          }
        />
      )}
    </main>
  );
}

function ReplayPlayer({
  record,
  document: replay,
  onBack,
}: {
  record: GameHistoryRecord;
  document: ReplayDocument;
  onBack(): void;
}) {
  const [controller] = useState(() => new ReplayController(replay));
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
  );
  const [flipped, setFlipped] = useState(false);
  const frame = replay.frames[state.index];
  const position = frame.positions[replay.views.indexOf(replay.defaultView)];
  const metadata = gameMetadata(record.gameId);
  const summary = summarizeHistory(record);
  const puzzle =
    replay.gameId === "sliding-puzzle" || replay.gameId === "magic-cube";
  const canFlip = ["xiangqi", "chess", "junqi"].includes(replay.gameId);
  useEffect(() => {
    const hidden = () => {
      if (document.hidden) controller.pause();
    };

    document.addEventListener("visibilitychange", hidden);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      controller.pause();
    };
  }, [controller]);
  const stage =
    replay.gameId === "billiards" ? (
      <BilliardsStage controller={controller} record={record} />
    ) : replay.gameId === "junqi" ? (
      <JunqiStage
        position={position}
        animate={state.animate}
        flipped={flipped}
      />
    ) : puzzle ? (
      <PuzzleStage controller={controller} />
    ) : (
      <PublicStage
        gameId={replay.gameId}
        position={position}
        animate={state.animate}
        flipped={flipped}
      />
    );
  return (
    <GameHeaderActionsProvider>
      <main
        data-bottom-inset="scroll"
        className="ui-density-adaptive bg-background text-foreground relative flex h-full min-h-0 flex-col overflow-hidden outline-none"
        data-game-replay
        tabIndex={0}
        onKeyDown={(event) => {
          if (
            event.defaultPrevented ||
            event.nativeEvent.isComposing ||
            event.key === "Process" ||
            event.altKey ||
            event.ctrlKey ||
            event.metaKey ||
            !(event.target instanceof HTMLElement) ||
            event.target.closest(
              "input,textarea,select,button,[role=slider],[contenteditable=true],[role=dialog],[role=menu]",
            )
          )
            return;
          const actions: Record<string, () => void> = {
            ArrowLeft: () => controller.step(-1),
            ArrowRight: () => controller.step(1),
            Home: () => controller.seek(0),
            End: () => controller.seek(replay.frames.length - 1),
            " ": controller.toggle,
          };
          if (actions[event.key]) {
            event.preventDefault();
            actions[event.key]();
          }
        }}
      >
        <BoardGameHeader
          title={
            metadata ? (
              <>
                {metadata.title} · <Trans>回放</Trans>
              </>
            ) : (
              <Trans>对局回放</Trans>
            )
          }
          variant="replay"
          active
          finished
          canRestart={false}
          onRestart={ignore}
          onExit={onBack}
          onMenuOpenChange={(open) => {
            if (open) controller.pause();
          }}
          help={
            <span className="contents" onClickCapture={controller.pause}>
              <Suspense fallback={null}>
                <ReplayHelp gameId={replay.gameId} position={position} />
              </Suspense>
            </span>
          }
          extraActions={
            canFlip
              ? (closeThen) => (
                  <Button
                    variant="ghost"
                    density="row"
                    onClick={() =>
                      closeThen(() => {
                        controller.seek(state.index, state.time);
                        setFlipped((value) => !value);
                      })
                    }
                  >
                    <RotateCw data-icon="inline-start" />
                    <Trans>翻转棋盘</Trans>
                  </Button>
                )
              : undefined
          }
        />
        <GameInfoPopover
          onOpenChange={(open) => {
            if (open) controller.pause();
          }}
        >
          <p className="text-sm font-medium">{summary.result}</p>
          <p className="app-description">{summary.details}</p>
          {!controller.timeline.original ? (
            <p className="app-description">
              <Trans>部分步骤未记录时间，使用固定间隔播放。</Trans>
            </p>
          ) : null}
          {summary.facts?.map((fact, index) => (
            <div key={index} className="flex justify-between gap-3 text-sm">
              <span className="text-muted-foreground">{fact.label}</span>
              <span className="text-right tabular-nums">{fact.value}</span>
            </div>
          ))}
        </GameInfoPopover>
        {!puzzle && replay.gameId !== "billiards" ? (
          <ReplayMatchStatus
            record={record}
            replay={replay}
            index={state.index}
            animate={state.animate}
          />
        ) : null}
        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          <Suspense fallback={<Loading />}>{stage}</Suspense>
        </div>
        <ReplayControls controller={controller} />
      </main>
    </GameHeaderActionsProvider>
  );
}
