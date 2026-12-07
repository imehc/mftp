import { Trans } from "@lingui/react/macro";

import { Dialog, DialogDescription, DialogTitle } from "~/components/ui/dialog";
import {
  DialogLayoutBody,
  DialogLayoutContent,
  DialogLayoutHeader,
} from "~/components/ui/dialog-layout";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "~/components/ui/empty";

import {
  GameHistoryClearButton,
  GameHistoryLink,
  GameHistoryList,
} from "../engine/GameHistory";
import { useGameHistory } from "../engine/history";
import { PUZZLE_ID } from "./types";

interface DialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
}

export function SlidingPuzzleHistory({ open, onOpenChange }: DialogProps) {
  const entries = useGameHistory(PUZZLE_ID);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogLayoutContent placement="responsive-sheet" showCloseButton={false}>
        <DialogLayoutHeader showCloseButton>
          <DialogTitle>
            <Trans>数字华容道成绩</Trans>
          </DialogTitle>
          <DialogDescription>
            <Trans>已完成棋盘的大小、有效用时与步数。</Trans>
          </DialogDescription>
        </DialogLayoutHeader>
        <DialogLayoutBody>
          {entries.length ? (
            <div className="flex min-w-0 flex-col gap-2">
              <div className="flex flex-wrap justify-between gap-2">
                <GameHistoryLink gameId="sliding-puzzle" />
                <GameHistoryClearButton gameId={PUZZLE_ID} />
              </div>
              <GameHistoryList records={entries.slice(0, 4)} />
            </div>
          ) : (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>
                  <Trans>暂无成绩记录</Trans>
                </EmptyTitle>
                <EmptyDescription>
                  <Trans>完成数字华容道后，成绩会显示在这里。</Trans>
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </DialogLayoutBody>
      </DialogLayoutContent>
    </Dialog>
  );
}
