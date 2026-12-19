import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import type { CSSProperties } from "react";

import { ballDefinition } from "../physics/ball-definitions";
import type { EquipmentId } from "../physics/equipment";
import { equipmentForState } from "../physics/placement";
import type { BilliardsMode, BilliardsState } from "../types";
import { useSnookerBallName } from "./SnookerBall";

export function seatName(mode: BilliardsMode, seat: number) {
  if (mode.kind === "ai")
    return seat === 0 ? <Trans>你</Trans> : <Trans>电脑</Trans>;
  return seat === 0 ? <Trans>玩家 1</Trans> : <Trans>玩家 2</Trans>;
}

export function BallIcon({
  id,
  potted,
  equipment = "chinese-eight",
  motionId,
}: {
  id: number;
  potted: boolean;
  equipment?: EquipmentId;
  motionId?: string;
}) {
  const { t } = useLingui();
  const name = useSnookerBallName();
  const label =
    equipment === "snooker"
      ? name(id)
      : potted
        ? t`${id} 号球，已进球`
        : t`${id} 号球，未进球`;
  const { striped, color, number } = ballDefinition(id, equipment);
  return (
    <span
      role="img"
      data-ball-motion={motionId}
      aria-label={label}
      className={cn(
        "ring-foreground/25 relative inline-flex size-5 shrink-0 items-center justify-center overflow-hidden rounded-full ring-1 motion-safe:transition-opacity motion-safe:duration-200",
        potted && "opacity-25 saturate-0",
      )}
      style={{
        backgroundColor: striped ? "#f6f1e7" : color,
      }}
    >
      {striped ? (
        <span
          className="absolute inset-x-0 top-1/2 h-3 -translate-y-1/2"
          style={{
            backgroundColor: color,
          }}
        />
      ) : null}
      {number !== null ? (
        <span className="relative inline-flex size-2.5 items-center justify-center rounded-full bg-[#f6f1e7] text-[0.4375rem] leading-none font-bold text-neutral-900">
          {number}
        </span>
      ) : null}
    </span>
  );
}

/** 剩余目标球条：已落袋的球仍显示但变暗。 */
export function BallTray({
  state,
  ids,
  align = "start",
  motion = false,
  compact = false,
}: {
  state: BilliardsState;
  ids: readonly number[];
  align?: "start" | "end";
  motion?: boolean;
  compact?: boolean;
}) {
  return (
    <span
      className={cn(
        compact
          ? "billiards-target-tray"
          : "inline-flex min-w-0 flex-wrap items-center gap-1",
        align === "end" && "justify-end",
      )}
      style={
        compact ? ({ "--ball-count": ids.length } as CSSProperties) : undefined
      }
    >
      {ids.map((id) => (
        <BallIcon
          key={id}
          id={id}
          motionId={motion ? String(id) : undefined}
          equipment={equipmentForState(state).id}
          potted={state.balls.find((ball) => ball.id === id)?.potted ?? false}
        />
      ))}
    </span>
  );
}

const SOLID_TRAY = [1, 2, 3, 4, 5, 6, 7, 8] as const;
const STRIPE_TRAY = [9, 10, 11, 12, 13, 14, 15, 8] as const;

export function seatTray(
  state: BilliardsState,
  seat: number,
): readonly number[] | null {
  if (state.variant === "nine-ball" || state.variant === "snooker") return null;
  const group = state.groups[seat];
  if (group === "solids") return SOLID_TRAY;
  if (group === "stripes") return STRIPE_TRAY;
  return null;
}
