import { cn } from "cn";
import { CheckCircle2, Pause, XCircle } from "lucide-react";

import type { TransferState } from "~/store/transfers";

import { transferIcon } from "./transfer-icon";
import { transferMetrics } from "./transfer-metrics";

export function TransferStatusIcon({ transfer }: { transfer: TransferState }) {
  const { active } = transferMetrics(transfer);
  const { icon: KindIcon, motion } = transferIcon(transfer.kind, active);
  const failed = transfer.status === "error" || transfer.stopping;
  const succeeded = transfer.status === "success";
  const Icon =
    failed || transfer.status === "cancelled"
      ? XCircle
      : succeeded
        ? CheckCircle2
        : transfer.paused && !transfer.cancelling
          ? Pause
          : KindIcon;

  return (
    <Icon
      aria-hidden
      data-slot="transfer-status-icon"
      className={cn(
        "size-4 shrink-0",
        failed
          ? "text-destructive"
          : succeeded
            ? "text-primary"
            : "text-muted-foreground",
        motion === "bob" &&
          "motion-safe:animate-[transfer-icon-bob_1.2s_ease-in-out_infinite]",
        motion === "spin" && "motion-safe:animate-spin",
      )}
    />
  );
}
