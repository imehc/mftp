import { Trans, useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { Clock, Copy, ShieldCheck, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import type { AppError, DiagnosticOperation } from "~/bindings";
import { CollapsibleMotion } from "~/components/motion";
import { Button } from "~/components/ui/button";
import { InlineErrorBanner } from "~/components/workbench";
import { copyPlainText } from "~/lib/clipboard";
import { describeError, toIpcError } from "~/lib/errors";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import type { ActivityLog } from "~/types";

import {
  executionLogStream,
  executionLogStreamText,
} from "./execution-log-stream";
import ExecutionLogDetails from "./ExecutionLogDetails";
import ExecutionLogMetadata from "./ExecutionLogMetadata";
import ExecutionLogStatus from "./ExecutionLogStatus";
import { logAction } from "./log-labels";
import { logSource } from "./log-source";
import { logDetail } from "./log-utils";
import { LogDetailShell } from "./LogDetailShell";
import { logDetailQuery } from "./queries";

export default function ExecutionLogDetailView({
  operation,
  onBack,
  history,
  historyError,
}: {
  operation: DiagnosticOperation;
  onBack: (event?: { detail: number }) => void;
  history?: ActivityLog | null;
  historyError?: AppError | null;
}) {
  const { t, i18n } = useLingui();
  const desktop = useDesktopLayout();
  const locales = i18n.locales ?? i18n.locale;
  const numberFormat = new Intl.NumberFormat(locales);
  const dateFormat = new Intl.DateTimeFormat(locales, {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const [metadata, setMetadata] = useState(false);
  const [copying, setCopying] = useState(false);
  const [copyError, setCopyError] = useState<AppError | null>(null);
  const detail = useQuery(logDetailQuery(operation.id));
  const detailError = detail.error;
  const currentOperation = detail.data ?? operation;
  const blocks = executionLogStream(currentOperation, { localize: t });
  const historySummary = history ? logDetail(history, t) : null;

  async function copy() {
    if (copying) return;
    setCopying(true);
    setCopyError(null);
    try {
      await copyPlainText(executionLogStreamText(blocks));
      toast.success(t`已复制`);
    } catch (cause) {
      setCopyError(toIpcError(cause).payload);
    } finally {
      setCopying(false);
    }
  }

  return (
    <LogDetailShell
      focusKey={operation.id}
      title={
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate">
            {logAction(
              history ?? {
                source: currentOperation.source,
                requestType: currentOperation.action,
              },
              (message) => i18n._(message),
            )}
          </span>
          <ExecutionLogStatus
            operation={currentOperation}
            showResponseCode={false}
          />
        </span>
      }
      description={
        <span title={currentOperation.target}>{currentOperation.target}</span>
      }
      metadataOpen={metadata}
      onMetadataOpenChange={setMetadata}
      onBack={onBack}
      contextMeta={
        <>
          <span className="bg-muted/80 text-foreground rounded px-1.5 py-0.5 font-medium">
            {logSource(currentOperation.source, (message) => i18n._(message))}
          </span>
          <time
            className="text-muted-foreground inline-flex items-center gap-1 tabular-nums"
            dateTime={new Date(currentOperation.startedAt).toISOString()}
          >
            <Clock aria-hidden className="size-3" />
            {dateFormat.format(new Date(currentOperation.startedAt))}
          </time>
          <span className="text-muted-foreground tabular-nums">
            {numberFormat.format(currentOperation.elapsedMs)} ms
          </span>
          {currentOperation.redacted ? (
            <span className="bg-muted/75 text-muted-foreground inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px]">
              <ShieldCheck aria-hidden className="size-3" />
              <Trans>凭据已脱敏</Trans>
            </span>
          ) : null}
          {currentOperation.metadataTruncated ||
          currentOperation.discardedDetails > 0 ? (
            <span className="bg-warning/15 text-warning inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium">
              <TriangleAlert aria-hidden className="size-3" />
              <Trans comment="当前操作的部分详情超过内存容量，原文并不完整">
                部分内容已截断
              </Trans>
            </span>
          ) : null}
        </>
      }
      contextAction={
        <Button
          variant="soft"
          size={desktop ? "xs" : "icon-xs"}
          aria-label={
            desktop
              ? undefined
              : t({
                  comment: "复制已脱敏的当前操作与实际日志内容",
                  message: "复制日志",
                })
          }
          title={
            desktop
              ? undefined
              : t({
                  comment: "复制已脱敏的当前操作与实际日志内容",
                  message: "复制日志",
                })
          }
          disabled={copying}
          onClick={() => void copy()}
        >
          <Copy data-icon={desktop ? "inline-start" : undefined} aria-hidden />
          {desktop ? (
            <Trans comment="复制已脱敏的当前操作与实际日志内容">复制日志</Trans>
          ) : null}
        </Button>
      }
    >
      {historyError ? (
        <InlineErrorBanner>
          <Trans>读取历史摘要失败</Trans> · {describeError(historyError, t)}
        </InlineErrorBanner>
      ) : null}
      {copyError ? (
        <InlineErrorBanner>{describeError(copyError, t)}</InlineErrorBanner>
      ) : null}
      {detailError ? (
        <InlineErrorBanner>
          <Trans>读取执行详情失败</Trans> · {describeError(detailError, t)}
        </InlineErrorBanner>
      ) : null}

      {historySummary ? (
        <section className="border-border/80 bg-card/70 overflow-hidden rounded-xl border">
          <div className="border-border/70 bg-muted/35 border-b px-3.5 py-2">
            <h2 className="text-muted-foreground text-xs font-medium">
              <Trans comment="日志详情中已持久保存的业务信息或错误">
                历史摘要
              </Trans>
            </h2>
          </div>
          <p className="px-3.5 py-3 text-sm leading-relaxed wrap-break-word whitespace-pre-wrap select-text">
            {historySummary}
          </p>
        </section>
      ) : null}

      <ExecutionLogDetails blocks={blocks} />

      <CollapsibleMotion open={metadata}>
        <section className="border-border/80 bg-card/70 overflow-hidden rounded-xl border">
          <div className="border-border/70 bg-muted/35 border-b px-3.5 py-2">
            <h2 className="text-muted-foreground text-xs font-medium">
              <Trans comment="日志详情菜单，按需显示操作ID和统计">元信息</Trans>
            </h2>
          </div>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 px-3.5 py-3 text-xs">
            <dt className="text-muted-foreground">
              <Trans>对象</Trans>
            </dt>
            <dd className="font-mono break-all select-text">
              {currentOperation.target}
            </dd>
            <dt className="text-muted-foreground">
              <Trans comment="日志元信息中的诊断操作标识">操作 ID</Trans>
            </dt>
            <dd className="font-mono break-all select-text">
              {currentOperation.id}
            </dd>
            {currentOperation.correlationId ? (
              <>
                <dt className="text-muted-foreground">
                  <Trans comment="日志元信息中关联传输任务的标识">
                    关联 ID
                  </Trans>
                </dt>
                <dd className="font-mono break-all select-text">
                  {currentOperation.correlationId}
                </dd>
              </>
            ) : null}
            <dt className="text-muted-foreground">
              <Trans comment="当前日志操作的执行时长">耗时</Trans>
            </dt>
            <dd className="font-mono tabular-nums">
              {numberFormat.format(currentOperation.elapsedMs)} ms
            </dd>
            <ExecutionLogMetadata operation={currentOperation} />
          </dl>
        </section>
      </CollapsibleMotion>
    </LogDetailShell>
  );
}
