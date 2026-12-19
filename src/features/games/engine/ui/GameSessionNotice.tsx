import { Trans, useLingui } from "@lingui/react/macro";
import { TriangleAlert } from "lucide-react";
import { type ReactNode, useState, useSyncExternalStore } from "react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import { InlineErrorBanner, StateView } from "~/components/workbench";
import { describeError } from "~/lib/errors";

import type { GameSessionStore } from "../game-session-store";
import {
  type CheckpointSummary,
  summarizeCheckpoint,
} from "../storage/checkpoint-storage";
import { GameRestoreDialog } from "./GameRestoreDialog";

export function GameSessionNotice<
  Mode,
  State,
  Move,
  Presentation,
  Observation,
>({
  store,
  onRestore,
  restoreDescription,
}: {
  store: GameSessionStore<Mode, State, Move, Presentation, Observation>;
  onRestore?: () => void;
  restoreDescription?: ReactNode;
}) {
  const { t } = useLingui();
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const [discardOpen, setDiscardOpen] = useState(false);

  if (state.status === "loading") {
    return (
      <StateView
        kind="loading"
        className="min-h-0 flex-1"
        title={<Trans>正在读取对局存档…</Trans>}
      />
    );
  }

  if (state.saved) {
    const summary: CheckpointSummary | null = summarizeCheckpoint({
      ...state.saved,
      history: Array.from({ length: (state.saved.moveCount ?? 0) + 1 }),
    });
    return (
      <GameRestoreDialog
        description={
          restoreDescription ?? <Trans>发现上次的对局存档，是否继续？</Trans>
        }
        summary={summary}
        busy={state.transitioning}
        error={state.error ? describeError(state.error, t) : undefined}
        onRestore={() => {
          onRestore?.();
          store.restore();
        }}
        onDiscard={() => {
          void store.exit();
        }}
      />
    );
  }

  if (!state.error) return null;

  const message = describeError(state.error, t);

  const retry = () => {
    if (state.status === "error") void store.load();
    else if (state.error?.code === "games:checkpoint_delete") void store.exit();
    else store.retrySave();
  };

  return (
    <>
      {state.status === "error" ? (
        <StateView
          kind="error"
          className="min-h-0 flex-1"
          icon={<TriangleAlert className="size-4" />}
          title={message}
          action={
            <>
              <Button
                size="sm"
                variant="soft"
                disabled={state.transitioning}
                onClick={retry}
              >
                <Trans>重试</Trans>
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={state.transitioning}
                onClick={() => setDiscardOpen(true)}
              >
                <Trans comment="删除未完成的游戏存档，随后可开始新对局">
                  丢弃存档
                </Trans>
              </Button>
            </>
          }
        />
      ) : (
        <div className="shrink-0 px-3 pt-2 md:px-4">
          <InlineErrorBanner
            action={
              <Button
                size="xs"
                variant="outline"
                disabled={state.transitioning}
                onClick={retry}
              >
                <Trans>重试</Trans>
              </Button>
            }
          >
            {message}
          </InlineErrorBanner>
        </div>
      )}

      <AlertDialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <Trans>丢弃对局存档？</Trans>
            </AlertDialogTitle>
            <AlertDialogDescription>
              <Trans>此操作会删除该游戏的存档，无法继续上次的对局。</Trans>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              <Trans>取消</Trans>
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                void store.exit();
              }}
            >
              <Trans comment="确认删除未完成的游戏存档">丢弃存档</Trans>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
