import { useLingui } from "@lingui/react/macro";
import { ArrowLeft } from "lucide-react";
import { type ComponentProps, type ReactNode, useState } from "react";

import { ToolPageHeader } from "~/components/ToolPageHeader";
import { Button } from "~/components/ui/button";
import { BackLink } from "~/features/navigation/BackLink";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { GameActionsMenu } from "./GameActionsMenu";
import { GameHeaderActionsSlot } from "./GameHeaderActions";
import { ExitMatchConfirmDialog } from "./GameHeaderControls";
import { GameVolumeControl } from "./GameVolumeControl";

/**
 * 小游戏共用的标题栏。
 * `match` 是棋类与台球的对局页，进行中的联机和已有操作的本地对局退出需确认；`puzzle` 是单人或单人谜题页，
 * 返回始终回到小游戏列表，不渲染对局动作与退出确认。
 */
export function BoardGameHeader({
  title,
  active,
  finished,
  canExitWithoutConfirmation,
  canRestart,
  onRestart,
  onExit,
  help,
  extraActions,
  variant = "match",
  landscape = false,
  onMenuOpenChange,
}: {
  title: ReactNode;
  active: boolean;
  finished: boolean;
  canExitWithoutConfirmation?(): boolean;
  canRestart: boolean;
  onRestart: () => void;
  onExit: () => void;
  help?: ReactNode;
  extraActions?: ComponentProps<typeof GameActionsMenu>["extraActions"];
  variant?: "match" | "puzzle" | "replay";
  /** 横屏窄导航：对局中只保留操作区，不显示标题与返回。 */
  landscape?: boolean;
  onMenuOpenChange?(open: boolean): void;
}) {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const [confirm, setConfirm] = useState(false);
  const puzzle = variant === "puzzle";
  const replay = variant === "replay";
  const inMatch = active && !puzzle && !replay;

  function requestExit() {
    if (finished || canExitWithoutConfirmation?.()) onExit();
    else setConfirm(true);
  }

  const menu =
    active || puzzle ? (
      <GameActionsMenu
        matchFinished={finished}
        canRestart={canRestart}
        onRestart={onRestart}
        onExit={requestExit}
        extraActions={extraActions}
        showMatchActions={!puzzle && !replay}
        onOpenChange={onMenuOpenChange}
      />
    ) : desktop ? (
      <GameVolumeControl />
    ) : null;
  const back = replay ? (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={t`返回历史记录`}
      onClick={onExit}
    >
      <ArrowLeft />
    </Button>
  ) : inMatch ? (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={t`退出对局`}
      onClick={requestExit}
    >
      <ArrowLeft />
    </Button>
  ) : (
    <Button variant="ghost" size="icon-sm" asChild>
      <BackLink
        to="/"
        search={{ category: "games" }}
        aria-label={t`返回小游戏列表`}
      >
        <ArrowLeft />
      </BackLink>
    </Button>
  );
  return (
    <>
      {landscape && active ? (
        <div className="game-landscape-nav flex items-center justify-center">
          <GameHeaderActionsSlot />
          {help}
          {menu}
        </div>
      ) : (
        <ToolPageHeader
          showHome={false}
          showActivity={false}
          title={title}
          leading={back}
          trailing={
            <>
              <GameHeaderActionsSlot />
              {help}
              {menu}
            </>
          }
        />
      )}
      {puzzle || replay ? null : (
        <ExitMatchConfirmDialog
          open={confirm}
          onOpenChange={setConfirm}
          onExit={onExit}
        />
      )}
    </>
  );
}
