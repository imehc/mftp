import { useLingui } from "@lingui/react/macro";
import { Ellipsis } from "lucide-react";
import { type ComponentProps, type ReactNode, useState } from "react";

import { Button } from "~/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "~/components/ui/popover";
import { Separator } from "~/components/ui/separator";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { GameMenuActionsSlot } from "./GameHeaderActions";
import {
  ExitMatchConfirmDialog,
  GameMatchActions,
  RestartMatchConfirmDialog,
} from "./GameHeaderControls";
import { GameVolumeControl } from "./GameVolumeControl";

/** 棋类、台球与谜题共用操作弹层：顶部行内音量条 + 清晰分层动作区。 */
export function GameActionsMenu({
  extraActions,
  onOpenChange,
  showMatchActions = true,
  ...props
}: Omit<
  ComponentProps<typeof GameMatchActions>,
  "closeThen" | "onConfirmAction"
> & {
  extraActions?: (closeThen: (action: () => void) => void) => ReactNode;
  onOpenChange?(open: boolean): void;
  /** 单人谜题复用菜单、音量和焦点交接，由自身提供重置等动作。 */
  showMatchActions?: boolean;
}) {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const [open, setOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);
  const [confirmAction, setConfirmAction] = useState<"restart" | "exit" | null>(
    null,
  );

  const changeOpen = (next: boolean) => {
    setOpen(next);
    onOpenChange?.(next);
  };

  const closeThen = (action: () => void) => {
    setPendingAction(() => action);
    changeOpen(false);
  };

  const extra = extraActions?.(closeThen);

  return (
    <>
      <Popover open={open} onOpenChange={changeOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t`更多操作`}
            title={t`更多操作`}
            data-game-more
          >
            <Ellipsis />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          className="flex max-h-(--radix-popover-content-available-height) w-fit max-w-[calc(100vw-2rem)] min-w-56 flex-col gap-0 overflow-y-auto px-0 pt-1 pb-[max(0.5rem,var(--safe-bottom,0px))] motion-safe:data-closed:animate-none max-md:max-h-[calc(var(--radix-popover-content-available-height)-var(--safe-bottom,0px))] md:gap-1 md:p-2 max-md:[&>[data-slot=field]]:px-4"
          onCloseAutoFocus={(event) => {
            const action = pendingAction;
            setPendingAction(null);
            if (action) {
              event.preventDefault();
              action();
            }
          }}
        >
          {desktop ? (
            <>
              <GameVolumeControl presentation="menu" />
              <Separator className="my-1" />
            </>
          ) : null}
          <GameMenuActionsSlot closeThen={closeThen} />
          {extra ? (
            <div className="flex flex-col gap-0 md:gap-0.5">{extra}</div>
          ) : null}
          {showMatchActions ? (
            <>
              {extra ? <Separator className="my-1" /> : null}
              <div className="flex flex-col gap-0 md:gap-0.5">
                <GameMatchActions
                  {...props}
                  closeThen={closeThen}
                  onConfirmAction={setConfirmAction}
                />
              </div>
            </>
          ) : null}
        </PopoverContent>
      </Popover>
      {showMatchActions ? (
        <>
          <RestartMatchConfirmDialog
            open={confirmAction === "restart"}
            onOpenChange={(next) => {
              if (!next) setConfirmAction(null);
            }}
            onRestart={() => {
              setConfirmAction(null);
              props.onRestart();
            }}
          />
          <ExitMatchConfirmDialog
            open={confirmAction === "exit"}
            onOpenChange={(next) => {
              if (!next) setConfirmAction(null);
            }}
            onExit={() => {
              setConfirmAction(null);
              props.onExit();
            }}
          />
        </>
      ) : null}
    </>
  );
}
