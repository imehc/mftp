import { Trans } from "@lingui/react/macro";
import { cn } from "cn";
import type { ReactNode } from "react";

import { LightNotice, type LightNoticeMessage } from "~/components/LightNotice";

import type { Difficulty } from "../ai";
import { historyModeLabel } from "../storage/history-labels";
import type { SeatIndex } from "../types";
import { boardPlayers } from "./board-players";
import type { GamePlayerColor } from "./GamePlayerLabel";
import { GameToolbar } from "./GameToolbar";

/**
 * 棋盘共享舞台骨架：
 * 顶栏槽位（开局时为等高占位，对局时为 GameToolbar）、持久化舞台容器与浮层保持固定子节点顺序，
 * 使开局浮窗退场后直接复用同一个棋盘画布实例，零卸载、零闪烁、零位移。
 */
export function BoardMatchLayout({
  title,
  mode,
  localSeat,
  activeSeat,
  red = false,
  firstColor,
  details,
  parameters,
  playerStats,
  metrics,
  activity,
  activityActions,
  controls,
  menuActions,
  finished,
  children,
  notice = null,
  modeLabel,
  stageClassName,
  setupOverlay = null,
  setupActive = false,
  onInfoOpenChange,
}: {
  title: ReactNode;
  mode: {
    kind: "ai" | "hotseat" | "online";
    difficulty?: Difficulty;
  };
  /** 游戏自己的对手标签；共享布局不解释专属模式。 */
  modeLabel?: ReactNode;
  localSeat: SeatIndex;
  activeSeat?: SeatIndex | null;
  red?: boolean;
  /** 先手方棋色，默认根据 `red` 推断为黑/红；国际象棋显式传 `"white"`。 */
  firstColor?: GamePlayerColor;
  details?: ReactNode;
  /** 游戏信息弹窗里的附加参数区（例如视角与开关）。 */
  parameters?: ReactNode;
  playerStats?: { local?: ReactNode; opponent?: ReactNode };
  metrics: ReactNode;
  activity?: ReactNode;
  /** 内容区状态行中的恢复动作；文字可截断，动作保持可操作。 */
  activityActions?: ReactNode;
  controls: ReactNode;
  /** 只进更多菜单的视角类动作。 */
  menuActions?: ReactNode;
  finished: boolean;
  children: ReactNode;
  notice?: LightNoticeMessage | null;
  stageClassName?: string;
  /** 桌面端开局配置浮窗；存在时隐藏对局顶栏并以等高占位保持棋盘坐标完全重合。 */
  setupOverlay?: ReactNode;
  /** 开局准备态（含弹窗恢复与会话初始化瞬间），避免顶栏提前闪现预览数据。 */
  setupActive?: boolean;
  onInfoOpenChange?(open: boolean): void;
}) {
  const isSetup = setupActive || Boolean(setupOverlay);
  const resolvedFirstColor: GamePlayerColor =
    firstColor ?? (red ? "red" : "black");
  const localColorLabel =
    resolvedFirstColor === "white" ? (
      localSeat === 0 ? (
        <Trans>你执白</Trans>
      ) : (
        <Trans>你执黑</Trans>
      )
    ) : resolvedFirstColor === "red" ? (
      localSeat === 0 ? (
        <Trans>你执红</Trans>
      ) : (
        <Trans>你执黑</Trans>
      )
    ) : localSeat === 0 ? (
      <Trans>你执黑</Trans>
    ) : (
      <Trans>你执白</Trans>
    );

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      {isSetup ? (
        <div aria-hidden className="h-9 shrink-0" />
      ) : (
        <GameToolbar
          context={
            <>
              <span>
                {modeLabel ??
                  historyModeLabel({
                    mode: mode.kind,
                    difficulty: mode.difficulty,
                  })}
              </span>
              {mode.kind !== "hotseat" ? <span>{localColorLabel}</span> : null}
            </>
          }
          actions={finished ? null : controls}
          status={activity || title}
          statusActions={activityActions}
          players={boardPlayers({
            kind: mode.kind,
            localSeat,
            activeSeat,
            firstColor: resolvedFirstColor,
            activity,
            stats: playerStats,
          })}
          metrics={metrics}
          details={details}
          parameters={parameters}
          menuActions={menuActions}
          onInfoOpenChange={onInfoOpenChange}
        />
      )}
      <div
        aria-hidden={isSetup || undefined}
        inert={isSetup || undefined}
        className={cn(
          "relative z-0 min-h-0 flex-1 overflow-hidden px-3 pt-2 pb-[max(0.5rem,var(--safe-bottom,0px))] md:px-4",
          isSetup && "pointer-events-none",
          stageClassName,
        )}
      >
        {children}
        {!isSetup ? <LightNotice notice={notice} /> : null}
      </div>
      {setupOverlay}
    </div>
  );
}
