import { Trans, useLingui } from "@lingui/react/macro";
import { LoaderCircle, Pause, Play, RefreshCw, X } from "lucide-react";
import { useState } from "react";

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
import type { TransferState } from "~/store/transfers";

/** 活动页和传输坞共享能力、确认和操作顺序。 */
export function TransferControls({
  transfer,
  onCancel,
  onTogglePause,
  onRetry,
  onDismiss,
}: {
  transfer: TransferState;
  onCancel: () => void;
  onTogglePause: () => void;
  onRetry: () => void;
  onDismiss?: () => void;
}) {
  const { t } = useLingui();
  const [confirming, setConfirming] = useState(false);
  const running = transfer.status === "running";
  const pauseLabel = transfer.paused
    ? t({ comment: "Resume a paused file transfer", message: "继续" })
    : t({
        comment: "Pause an active file transfer and keep its progress",
        message: "暂停",
      });
  const cancelLabel = t({
    comment: "Stop this transfer and discard its temporary progress",
    message: "取消",
  });
  const dismissLabel = t({
    comment: "Dismiss a completed transfer notification",
    message: "关闭",
  });
  const retryLabel = t({
    comment: "Start a new attempt after a failed file transfer",
    message: "重试",
  });
  return (
    <div className="flex shrink-0 items-center gap-0.5">
      {running ? (
        <>
          {transfer.pausable !== false && transfer.cancellable !== false ? (
            <Button
              variant="ghost"
              size="icon-sm"
              density="adaptive"
              title={pauseLabel}
              aria-label={pauseLabel}
              onClick={onTogglePause}
              disabled={
                transfer.controlPending ||
                transfer.cancelling ||
                transfer.stopping
              }
            >
              {transfer.controlPending ? (
                <LoaderCircle className="motion-safe:animate-spin" />
              ) : transfer.paused ? (
                <Play />
              ) : (
                <Pause />
              )}
            </Button>
          ) : null}
          {transfer.cancellable !== false ? (
            <Button
              variant="ghost"
              size="icon-sm"
              density="adaptive"
              title={cancelLabel}
              aria-label={cancelLabel}
              onClick={() => setConfirming(true)}
              disabled={transfer.cancelling || transfer.stopping}
            >
              {transfer.cancelling && !transfer.stopping ? (
                <LoaderCircle className="motion-safe:animate-spin" />
              ) : (
                <X />
              )}
            </Button>
          ) : null}
        </>
      ) : (
        <>
          {transfer.status === "error" && transfer.retry ? (
            <Button
              variant="ghost"
              size="icon-sm"
              density="adaptive"
              title={retryLabel}
              aria-label={retryLabel}
              onClick={onRetry}
              disabled={transfer.retrying}
            >
              {transfer.retrying ? (
                <LoaderCircle className="motion-safe:animate-spin" />
              ) : (
                <RefreshCw />
              )}
            </Button>
          ) : null}
          {onDismiss ? (
            <Button
              variant="ghost"
              size="icon-sm"
              density="adaptive"
              title={dismissLabel}
              aria-label={dismissLabel}
              onClick={onDismiss}
            >
              <X />
            </Button>
          ) : null}
        </>
      )}
      <AlertDialog open={confirming && running} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <Trans>取消这次传输？</Trans>
            </AlertDialogTitle>
            <AlertDialogDescription>
              {transfer.pausable !== false ? (
                <Trans>
                  取消后无法继续本次传输。若要保留当前进度，请选择暂停。
                </Trans>
              ) : (
                <Trans>
                  取消后无法继续本次任务；已完成的远端操作不会撤销。
                </Trans>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              <Trans comment="Close the cancellation confirmation and keep the transfer">
                保留任务
              </Trans>
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setConfirming(false);
                onCancel();
              }}
            >
              <Trans comment="Confirm discarding temporary transfer progress">
                取消传输
              </Trans>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
