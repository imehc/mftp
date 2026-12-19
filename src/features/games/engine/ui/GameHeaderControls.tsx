import { Trans } from "@lingui/react/macro";
import { LogOut, RotateCcw } from "lucide-react";
import type { ComponentProps } from "react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";

function RestartButton(props: ComponentProps<typeof Button>) {
  return (
    <Button variant="ghost" density="row" {...props}>
      <RotateCcw data-icon="inline-start" />
      <Trans>重开</Trans>
    </Button>
  );
}

function ExitButton(props: ComponentProps<typeof Button>) {
  return (
    <Button
      variant="ghost"
      density="row"
      {...props}
      className="hover:text-destructive"
    >
      <LogOut data-icon="inline-start" />
      <Trans>退出对局</Trans>
    </Button>
  );
}

export function ExitMatchConfirmDialog({
  open,
  onOpenChange,
  onExit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onExit: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            <Trans>退出当前对局？</Trans>
          </AlertDialogTitle>
          <AlertDialogDescription>
            <Trans>当前对局的进度将会丢失。</Trans>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>
            <Trans>取消</Trans>
          </AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onExit}>
            <Trans>退出</Trans>
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function RestartMatchConfirmDialog({
  open,
  onOpenChange,
  onRestart,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRestart: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            <Trans>重新开始对局？</Trans>
          </AlertDialogTitle>
          <AlertDialogDescription>
            <Trans>当前对局的进度将会丢失。</Trans>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>
            <Trans>取消</Trans>
          </AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onRestart}>
            <Trans>重开</Trans>
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function GameMatchActions({
  matchFinished,
  canRestart,
  onRestart,
  onExit,
  closeThen,
  onConfirmAction,
}: {
  matchFinished: boolean;
  canRestart: boolean;
  onRestart: () => void;
  onExit: () => void;
  closeThen?: (action: () => void) => void;
  onConfirmAction?: (action: "restart" | "exit") => void;
}) {
  const runOrClose = (action: () => void) => {
    if (closeThen) closeThen(action);
    else action();
  };

  return (
    <>
      {canRestart ? (
        matchFinished ? (
          <RestartButton onClick={() => runOrClose(onRestart)} />
        ) : onConfirmAction ? (
          <RestartButton
            onClick={() => runOrClose(() => onConfirmAction("restart"))}
          />
        ) : (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <RestartButton />
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  <Trans>重新开始对局？</Trans>
                </AlertDialogTitle>
                <AlertDialogDescription>
                  <Trans>当前对局的进度将会丢失。</Trans>
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>
                  <Trans>取消</Trans>
                </AlertDialogCancel>
                <AlertDialogAction variant="destructive" onClick={onRestart}>
                  <Trans>重开</Trans>
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )
      ) : null}
      {matchFinished ? (
        <ExitButton onClick={() => runOrClose(onExit)} />
      ) : onConfirmAction ? (
        <ExitButton onClick={() => runOrClose(() => onConfirmAction("exit"))} />
      ) : (
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <ExitButton />
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                <Trans>退出当前对局？</Trans>
              </AlertDialogTitle>
              <AlertDialogDescription>
                <Trans>当前对局的进度将会丢失。</Trans>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>
                <Trans>取消</Trans>
              </AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={onExit}>
                <Trans>退出</Trans>
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </>
  );
}
