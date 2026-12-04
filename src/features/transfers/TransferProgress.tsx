import { useLingui } from "@lingui/react/macro";
import { cn } from "cn";

import type { TransferState } from "~/store/transfers";

import { transferMetrics } from "./transfer-metrics";

export function TransferProgress({ transfer }: { transfer: TransferState }) {
  const { t } = useLingui();
  const { active, percent } = transferMetrics(transfer);
  const value = transfer.status === "success" ? 100 : percent;
  const indeterminate = value === null && transfer.status === "running";

  return (
    <div className="flex items-center gap-2">
      <div
        role="progressbar"
        aria-label={t`传输进度`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value ?? undefined}
        className="bg-muted relative h-1.5 min-w-0 flex-1 overflow-hidden rounded-full"
      >
        <div
          data-slot="transfer-progress-indicator"
          className={cn(
            "bg-primary relative size-full overflow-hidden rounded-full",
            active &&
              "transfer-progress-stripes motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-[cubic-bezier(0.23,1,0.32,1)]",
            indeterminate && "opacity-40",
          )}
          style={{
            transform: `translateX(-${100 - (value ?? (indeterminate ? 100 : 0))}%)`,
          }}
        />
      </div>
      {value !== null ? (
        <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
          {value}%
        </span>
      ) : null}
    </div>
  );
}
