import { Trans, useLingui } from "@lingui/react/macro";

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
import { Dialog, DialogDescription, DialogTitle } from "~/components/ui/dialog";
import {
  DialogLayoutBody,
  DialogLayoutContent,
  DialogLayoutFooter,
  DialogLayoutHeader,
} from "~/components/ui/dialog-layout";

import { pieceNames } from "./labels";
import type { ChessTurn, Promotion } from "./types";

const PROMOTION_SYMBOLS: Record<Promotion, string> = {
  q: "♕",
  r: "♖",
  b: "♗",
  n: "♘",
};

export function PromotionDialog({
  open,
  onClose,
  onChoose,
}: {
  open: boolean;
  onClose(): void;
  onChoose(piece: Promotion): void;
}) {
  const { t } = useLingui();
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) onClose();
      }}
    >
      <DialogLayoutContent className="md:max-w-sm" showCloseButton={false}>
        <DialogLayoutHeader showCloseButton>
          <DialogTitle>
            <Trans comment="国际象棋兵到达最后一排后的选择">兵的升变</Trans>
          </DialogTitle>
          <DialogDescription>
            <Trans>选择升变棋子后完成这一步。</Trans>
          </DialogDescription>
        </DialogLayoutHeader>
        <DialogLayoutBody>
          <div className="grid grid-cols-2 gap-2.5">
            {(["q", "r", "b", "n"] as const).map((piece) => (
              <button
                key={piece}
                type="button"
                onClick={() => onChoose(piece)}
                className="border-border/80 bg-card/70 hover:border-primary/40 hover:bg-accent-soft/60 focus-visible:ring-ring flex min-h-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border p-3 transition-colors outline-none focus-visible:ring-2 motion-reduce:transition-none"
              >
                <span aria-hidden className="text-2xl leading-none">
                  {PROMOTION_SYMBOLS[piece]}
                </span>
                <span className="text-sm font-medium">
                  {t(pieceNames[piece])}
                </span>
              </button>
            ))}
          </div>
        </DialogLayoutBody>
        <DialogLayoutFooter>
          <Button variant="outline" onClick={onClose}>
            <Trans>取消</Trans>
          </Button>
        </DialogLayoutFooter>
      </DialogLayoutContent>
    </Dialog>
  );
}

export function DrawClaimDialog({
  move,
  onClose,
  onPlay,
  onClaim,
}: {
  move: ChessTurn | null;
  onClose(): void;
  onPlay(): void;
  onClaim(): void;
}) {
  return (
    <AlertDialog
      open={!!move}
      onOpenChange={(value) => {
        if (!value) onClose();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            <Trans>可以申领和棋</Trans>
          </AlertDialogTitle>
          <AlertDialogDescription>
            <Trans>
              这一步将达到三次重复局面或五十步规则。你可以声明这一步并申领和棋，也可以继续走棋。
            </Trans>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={onPlay}>
            <Trans>继续走棋</Trans>
          </AlertDialogCancel>
          <AlertDialogAction onClick={onClaim}>
            <Trans>申领和棋</Trans>
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
