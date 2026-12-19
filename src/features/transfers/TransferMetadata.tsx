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
  const etaLabel = eta
    ? t({
        comment: "文件传输的预计剩余时间；eta 为本地化时长",
        message: `剩余 ${eta}`,
      })
    : undefined;
  const scannedFiles =
    transfer.status === "running" &&
    transfer.scannedFiles != null &&
    transfer.scannedFiles > 0 &&
    !metrics.size
      ? transfer.scannedFiles
      : null;
  const scannedLabel =
    scannedFiles !== null
      ? t({
          comment: "准备传输或统计存储时已扫描的文件数量",
          message: `已扫描 ${scannedFiles} 个文件`,
        })
      : undefined;
  // 正常传输由方向图标和进度表达；准备、暂停等阶段仍需文字说明。
  const showPhase =
    !metrics.active ||
    (transfer.phase !== "上传中" && transfer.phase !== "下载中");
  return (
    <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-xs tabular-nums">
      {showPhase ? (
        <span
          className={cn(
            "wrap-break-word",
            transfer.status === "success" && "text-success",
            (transfer.status === "error" || transfer.stopping) &&
              "text-destructive",
          )}
        >
          {phase}
        </span>
      ) : null}
      {scannedLabel ? (
        <span className="whitespace-nowrap">{scannedLabel}</span>
      ) : null}
      {metrics.size ? (
        <span className="whitespace-nowrap">{metrics.size}</span>
      ) : null}
      {metrics.speed ? (
        <span className="whitespace-nowrap">{metrics.speed}</span>
      ) : null}
      {etaLabel ? <span className="whitespace-nowrap">{etaLabel}</span> : null}
    </div>
  );
}
