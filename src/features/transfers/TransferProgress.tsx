import { useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import gsap from "gsap";
import { useLayoutEffect, useRef } from "react";

import type { TransferState } from "~/store/transfers";

import { transferMetrics } from "./transfer-metrics";

export function TransferProgress({ transfer }: { transfer: TransferState }) {
  const { t } = useLingui();
  const { active, percent } = transferMetrics(transfer);
  const value = transfer.status === "success" ? 100 : percent;
  const indeterminate = value === null && transfer.status === "running";
  // 数字保持整数便于扫描，条形使用真实比例，避免大文件每跳 1% 才更新。
  const fill =
    transfer.status === "success"
      ? 100
      : transfer.total && transfer.total > 0
        ? Math.max(
            0,
            Math.min(100, (transfer.transferred / transfer.total) * 100),
          )
        : indeterminate
          ? 100
          : 0;
  const indicator = useRef<HTMLDivElement>(null);
  const previous = useRef<{ id: string; phase: string; fill: number } | null>(
    null,
  );

  useLayoutEffect(() => {
    const element = indicator.current;
    if (!element) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const prior = previous.current;
    const continuous =
      prior?.id === transfer.id &&
      prior.fill <= fill &&
      (prior.phase === transfer.phase || transfer.status === "success");
    const position = { x: 0, xPercent: fill - 100 };
    const tween = gsap.to(element, {
      ...position,
      duration:
        continuous &&
        !motion.matches &&
        (active || transfer.status === "success")
          ? 0.24
          : 0,
      ease: "none",
      overwrite: true,
    });
    previous.current = { id: transfer.id, phase: transfer.phase, fill };

    const reduceMotion = () => {
      if (!motion.matches) return;
      tween.kill();
      gsap.set(element, position);
    };

    motion.addEventListener("change", reduceMotion);
    return () => {
      tween.kill();
      motion.removeEventListener("change", reduceMotion);
    };
  }, [active, fill, transfer.id, transfer.phase, transfer.status]);

  return (
    <div className="flex min-h-4 items-center gap-2">
      <div
        role="progressbar"
        aria-label={t`传输进度`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value ?? undefined}
        className="bg-muted relative h-1.5 min-w-0 flex-1 overflow-hidden rounded-full"
      >
        <div
          ref={indicator}
          data-slot="transfer-progress-indicator"
          className={cn(
            "relative size-full overflow-hidden rounded-full",
            transfer.status === "error"
              ? "bg-destructive/80"
              : transfer.status === "success"
                ? "bg-success"
                : "bg-primary",
            active && "transfer-progress-stripes",
            indeterminate && "opacity-40",
          )}
          style={{ transform: "translateX(-100%)" }}
        />
      </div>
      <span
        aria-hidden={value === null || undefined}
        className="text-muted-foreground min-w-9 shrink-0 text-right text-xs tabular-nums"
      >
        {value !== null ? `${value}%` : ""}
      </span>
    </div>
  );
}
