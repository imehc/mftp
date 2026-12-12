import { Trans, useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  Clock,
  Copy,
  Ellipsis,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";

import type { AppError, DiagnosticOperation } from "~/bindings";
import { ToolPageHeader } from "~/components/ToolPageHeader";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { logAction } from "~/features/logs/log-labels";
import { logSource } from "~/features/logs/log-source";
import { logDetail } from "~/features/logs/log-utils";
import { logDetailQuery } from "~/features/logs/queries";
import { describeError, toIpcError } from "~/lib/errors";
import type { ActivityLog } from "~/types";

import {
  executionLogStream,
  executionLogStreamText,
} from "./execution-log-stream";
import ExecutionLogDetails from "./ExecutionLogDetails";
import ExecutionLogMetadata from "./ExecutionLogMetadata";
import ExecutionLogStatus from "./ExecutionLogStatus";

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
  const scroll = useRef<HTMLDivElement>(null);
  const currentOperation = detail.data ?? operation;
  const blocks = executionLogStream(currentOperation, { localize: t });
  const historySummary = history ? logDetail(history, t) : null;

  useLayoutEffect(() => {
    scroll.current?.focus();
  }, [operation.id]);

  async function copy() {
    if (copying) return;
    setCopying(true);
    setCopyError(null);
    try {
      await navigator.clipboard.writeText(executionLogStreamText(blocks));
      toast.success(t`已复制`);
    } catch (cause) {
      setCopyError(toIpcError(cause).payload);
    } finally {
      setCopying(false);
    }
  }

  return (
    <>
      <ToolPageHeader
        showHome={false}
        showActivity={false}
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
        leading={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t({
              comment: "单条日志详情返回摘要列表",
              message: "返回日志列表",
            })}
            onClick={onBack}
          >
            <ArrowLeft />
          </Button>
        }
        trailing={
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t({
                  comment: "单条日志详情的复制与元信息菜单",
                  message: "日志详情操作",
                })}
              >
                <Ellipsis />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="ui-density-adaptive">
              <DropdownMenuGroup>
                <DropdownMenuCheckboxItem
                  checked={metadata}
                  onCheckedChange={setMetadata}
                >
                  <Trans comment="日志详情菜单，按需显示操作ID和统计">
                    元信息
                  </Trans>
                </DropdownMenuCheckboxItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        }
      />

      {/* 顶部紧凑上下文带：来源、时间、耗时、脱敏标记与一键复制日志 */}
      <div
        data-log-context
        className="border-border/70 bg-canvas/45 shrink-0 border-b px-3 py-2 md:px-4"
      >
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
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
          </div>
          <Button
            variant="soft"
            size="xs"
            disabled={copying}
            onClick={() => void copy()}
          >
            <Copy data-icon="inline-start" />
            <Trans comment="复制已脱敏的当前操作与实际日志内容">复制日志</Trans>
          </Button>
        </div>
      </div>

      <div
        ref={scroll}
        className="app-scroll-safe-end min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4 outline-none md:px-4"
        role="region"
        aria-label={t({
          comment: "单条日志详情的无障碍名称",
          message: "日志详情",
        })}
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onBack();
          }
        }}
      >
        <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
          {historyError ? (
            <Alert variant="destructive">
              <AlertDescription>
                <Trans>读取历史摘要失败</Trans> ·{" "}
                {describeError(historyError, t)}
              </AlertDescription>
            </Alert>
          ) : null}
          {copyError ? (
            <Alert variant="destructive">
              <AlertDescription>{describeError(copyError, t)}</AlertDescription>
            </Alert>
          ) : null}
          {detailError ? (
            <Alert variant="destructive">
              <AlertDescription>
                <Trans>读取执行详情失败</Trans> ·{" "}
                {describeError(detailError, t)}
              </AlertDescription>
            </Alert>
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

          {metadata ? (
            <section className="border-border/80 bg-card/70 overflow-hidden rounded-xl border">
              <div className="border-border/70 bg-muted/35 border-b px-3.5 py-2">
                <h2 className="text-muted-foreground text-xs font-medium">
                  <Trans comment="日志详情菜单，按需显示操作ID和统计">
                    元信息
                  </Trans>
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
          ) : null}
        </div>
      </div>
    </>
  );
}
