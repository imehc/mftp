import { cn } from "cn";
import type { ReactNode } from "react";

export interface GameToolbarPlayers {
  local: ReactNode;
  opponent: ReactNode;
  active?: "local" | "opponent";
  activity?: ReactNode;
  activitySide?: "local" | "opponent";
}

/** 对局的三列等宽两侧让计数始终位于状态栏的几何中心。 */
export function GameMatchDisplay({
  players,
  metrics,
  statusActions,
  details,
  className,
}: {
  players: GameToolbarPlayers;
  metrics?: ReactNode;
  statusActions?: ReactNode;
  /** 双方共用的补充局面信息，默认另起一行，调用方可按容器合并。 */
  details?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1 text-xs md:gap-2",
        className,
      )}
    >
      <PlayerCell side="local" players={players} actions={statusActions} />
      <div className="flex shrink-0 items-center justify-center">
        {metrics ? (
          <div className="bg-muted/55 text-muted-foreground flex shrink-0 items-center justify-center gap-2 rounded-md px-2 py-0.5 text-[11px] font-medium whitespace-nowrap tabular-nums">
            {metrics}
          </div>
        ) : null}
      </div>
      <PlayerCell side="opponent" players={players} actions={statusActions} />
      {details ? (
        <div data-match-details className="col-span-full min-w-0">
          {details}
        </div>
      ) : null}
    </div>
  );
}

function PlayerCell({
  side,
  players,
  actions,
}: {
  side: "local" | "opponent";
  players: GameToolbarPlayers;
  actions?: ReactNode;
}) {
  const showActivity = players.activitySide === side;
  const isActive = players.active === side;
  return (
    <div
      data-player-side={side}
      aria-current={isActive ? "true" : undefined}
      className={cn(
        "flex min-w-0 items-center gap-1 md:gap-2",
        side === "opponent" && "justify-end text-right",
      )}
    >
      <span
        className={cn(
          "inline-flex max-w-[calc(100%-1.25rem)] min-w-0 shrink-0 items-center truncate rounded-md px-2 py-0.5 font-medium tabular-nums motion-safe:transition-colors motion-safe:duration-150 md:max-w-[calc(100%-1.5rem)]",
          side === "opponent" && "order-3",
          isActive
            ? "bg-accent-soft/85 text-foreground ring-primary/20 ring-1"
            : "text-muted-foreground",
        )}
      >
        {players[side]}
      </span>
      {/* 状态槽始终占据两侧剩余空间，思考图标显隐不挤压身份与计数。 */}
      <span
        className={cn(
          "text-muted-foreground flex h-4 min-w-4 flex-1 items-center motion-safe:transition-opacity motion-safe:duration-150",
          side === "opponent" && "order-1 justify-end",
          !(showActivity && players.activity) && "opacity-0",
        )}
        role="status"
        aria-atomic="true"
      >
        <span className="truncate">
          {showActivity ? players.activity : null}
        </span>
      </span>
      {showActivity && actions ? (
        <div
          className={cn(
            "flex shrink-0 items-center gap-2",
            side === "opponent" && "order-2",
          )}
        >
          {actions}
        </div>
      ) : null}
    </div>
  );
}
