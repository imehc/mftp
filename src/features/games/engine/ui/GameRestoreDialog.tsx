import { Trans, useLingui } from "@lingui/react/macro";
import { useNavigate } from "@tanstack/react-router";
import { History, X } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import { InlineErrorBanner, SurfacePanel } from "~/components/workbench";

import type { CheckpointSummary } from "../storage/checkpoint-storage";
import { CheckpointDetailLine } from "./CheckpointDetailLine";

/** 恢复选择与丢弃确认共用一个弹层，展示上次进度摘要，关闭保留存档。 */
export function GameRestoreDialog({
  open = true,
  description,
  summary,
  busy,
  error,
  onRestore,
  onDiscard,
}: {
  open?: boolean;
  description: ReactNode;
  summary?: CheckpointSummary | null;
  busy: boolean;
  error?: string;
  onRestore(): void;
  onDiscard(): void;
}) {
  const { t, i18n } = useLingui();
  const navigate = useNavigate();
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const continueButton = useRef<HTMLButtonElement>(null);
  const formatter = new Intl.DateTimeFormat(i18n.locale, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const savedAtLabel = summary?.savedAt
    ? formatter.format(summary.savedAt)
    : null;

  const leave = () => {
    if (!busy) void navigate({ to: "/", search: { category: "games" } });
  };

  return (
    <AlertDialog open={open}>
      <AlertDialogContent
        origin="center"
        onEscapeKeyDown={(event) => {
          event.preventDefault();
          if (busy) return;
          if (confirmDiscard) setConfirmDiscard(false);
          else leave();
        }}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          continueButton.current?.focus();
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle className="w-full max-md:px-10 md:pr-10">
            {confirmDiscard ? (
              <Trans>丢弃对局存档？</Trans>
            ) : (
              <Trans comment="小游戏进入页面时，询问是否恢复本地保存的进度">
                继续上次游戏？
              </Trans>
            )}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {confirmDiscard ? (
              <Trans>此操作会删除该游戏的存档，无法继续上次的对局。</Trans>
            ) : (
              description
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {!confirmDiscard && summary ? (
          <SurfacePanel variant="subtle" className="px-3 py-2.5">
            <div className="flex min-w-0 items-center gap-2.5 text-xs">
              <History
                aria-hidden
                className="text-muted-foreground size-4 shrink-0"
              />
              <div className="min-w-0 flex-1">
                <div className="text-foreground flex flex-wrap items-center gap-x-2 gap-y-0.5 font-medium tabular-nums">
                  <CheckpointDetailLine summary={summary} />
                </div>
                {savedAtLabel ? (
                  <p className="text-muted-foreground mt-0.5 tabular-nums">
                    <Trans>保存于 {savedAtLabel}</Trans>
                  </p>
                ) : null}
              </div>
            </div>
          </SurfacePanel>
        ) : null}
        {error ? <InlineErrorBanner>{error}</InlineErrorBanner> : null}
        <AlertDialogFooter>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => setConfirmDiscard(!confirmDiscard)}
          >
            {confirmDiscard ? <Trans>取消</Trans> : <Trans>丢弃存档</Trans>}
          </Button>
          <Button
            ref={continueButton}
            variant={confirmDiscard ? "destructive" : "default"}
            disabled={busy}
            onClick={confirmDiscard ? onDiscard : onRestore}
          >
            {confirmDiscard ? <Trans>确认</Trans> : <Trans>继续游戏</Trans>}
          </Button>
        </AlertDialogFooter>
        <Button
          variant="ghost"
          size="icon-sm"
          className="absolute top-2 right-2"
          aria-label={t`关闭`}
          disabled={busy}
          onClick={leave}
        >
          <X />
        </Button>
      </AlertDialogContent>
    </AlertDialog>
  );
}
