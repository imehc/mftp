import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { CheckCircle2, XCircle } from "lucide-react";

import type { TransferKind, TransferState } from "~/store/transfers";

import { transferIcon } from "./transfer-icon";
import { transferMetrics } from "./transfer-metrics";

const kindLabels = {
  upload: msg({
    comment: "传输图标的无障碍名称，表示上传方向",
    message: "上传",
  }),
  download: msg({
    comment: "传输图标的无障碍名称，表示下载方向",
    message: "下载",
  }),
  sync: msg({ comment: "传输图标的无障碍名称，表示同步任务", message: "同步" }),
  delete: msg({
    comment: "传输图标的无障碍名称，表示删除任务",
    message: "删除",
  }),
  other: msg({
    comment: "传输图标的无障碍名称，表示其他传输任务",
    message: "传输",
  }),
} satisfies Record<TransferKind, MessageDescriptor>;

export function TransferStatusIcon({ transfer }: { transfer: TransferState }) {
  const { t } = useLingui();
  const { active } = transferMetrics(transfer);
  const { icon: KindIcon, motion } = transferIcon(transfer.kind, active);
  const failed = transfer.status === "error" || transfer.stopping;
  const succeeded = transfer.status === "success";
  const Icon =
    failed || transfer.status === "cancelled"
      ? XCircle
      : succeeded
        ? CheckCircle2
        : KindIcon;

  return (
    <>
      <span className="sr-only">{t(kindLabels[transfer.kind])}</span>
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
    </>
  );
}
