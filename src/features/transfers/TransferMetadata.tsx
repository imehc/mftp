import { useLingui } from "@lingui/react/macro";
import { cn } from "cn";

import type { TransferState } from "~/store/transfers";

import { transferMetrics } from "./transfer-metrics";
import { transferPhases } from "./transfer-phase";

export function TransferMetadata({ transfer }: { transfer: TransferState }) {
  const { t } = useLingui();
  const metrics = transferMetrics(transfer);
  const phase =
    transfer.controlPending && !transfer.cancelling && !transfer.stopping
      ? transfer.paused
        ? t`正在继续`
        : t`正在暂停`
      : transferPhases[transfer.phase]
        ? t(transferPhases[transfer.phase])
        : transfer.phase;
  const eta = metrics.eta;
  return (
    <div className="text-muted-foreground flex flex-wrap items-baseline gap-x-4 gap-y-1 text-xs tabular-nums">
      <div className="flex min-w-0 grow basis-auto flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
        <span
          className={cn(
            "wrap-break-word",
            transfer.status === "success" && "text-primary",
            (transfer.status === "error" || transfer.stopping) &&
              "text-destructive",
          )}
        >
          {phase}
        </span>
        {metrics.size ? (
          <span className="whitespace-nowrap">{metrics.size}</span>
        ) : null}
      </div>
      {metrics.speed || eta ? (
        <div className="flex grow basis-auto flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          {metrics.speed ? (
            <span className="whitespace-nowrap">{metrics.speed}</span>
          ) : null}
          {eta ? (
            <span className="whitespace-nowrap">
              {t({
                comment:
                  "Estimated time remaining for a file transfer; eta is a localized duration",
                message: `剩余 ${eta}`,
              })}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
