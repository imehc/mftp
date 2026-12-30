import { Trans, useLingui } from "@lingui/react/macro";
import { useVirtualizer } from "@tanstack/react-virtual";
import { cn } from "cn";
import { ScrollText } from "lucide-react";
import { useDeferredValue, useLayoutEffect, useRef, useState } from "react";

import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { Button } from "~/components/ui/button";
import { InlineErrorBanner, StateView } from "~/components/workbench";
import { useVirtualScrollMargin } from "~/components/workbench/use-virtual-scroll-margin";
import { describeError } from "~/lib/errors";
import { useVirtualizerFontSize } from "~/lib/root-font-size";
import { useMediaQuery } from "~/lib/use-media-query";

import { useActivityViewStore } from "../activity-view-store";
import { useActivityScrollInset } from "../ActivityMaterial";
import { EXECUTION_LOG_COLUMNS } from "./execution-log-layout";
import ExecutionLogRow from "./ExecutionLogRow";
import { filterUnifiedLogs, mergeLogs } from "./unified-logs";
import type { ActivityLogsController } from "./use-activity-logs";
import type { ExecutionLogs } from "./use-execution-logs";

export default function ExecutionLogList({
  logs,
  history,
}: {
  logs: ExecutionLogs;
  history: ActivityLogsController;
}) {
  const { t } = useLingui();
  const [viewport, setViewport] = useState<HTMLDivElement | null>(null);
  const liquid = useLiquidMaterialEffects();
  const topInset = useActivityScrollInset();
  const { ref: contentRef, margin: scrollMargin } = useVirtualScrollMargin(
    viewport,
    liquid,
    topInset,
  );
  const view = useActivityViewStore();
  const wide = useMediaQuery("(min-width: 64rem)");
  const query = useDeferredValue(view.query);
  const ordered = filterUnifiedLogs(
    mergeLogs(history.logs, logs.operations),
    { ...view, query },
    { ...history.sourceLabels, ...history.resultLabels },
    t,
  );
  const virtualizer = useVirtualizer({
    count: ordered.length,
    getScrollElement: () => viewport,
    scrollMargin,
    scrollPaddingStart: liquid ? topInset : 0,
    getItemKey: (index) => ordered[index].id,
    estimateSize: () => (liquid ? 120 : wide ? 52 : 70),
    overscan: 8,
    initialOffset: () => useActivityViewStore.getState().scrollTop,
  });
  useVirtualizerFontSize(virtualizer);
  const anchor = useRef(useActivityViewStore.getState().scrollAnchor);
  const restoring = useRef(true);
  const restoreFrame = useRef<number | null>(null);
  useLayoutEffect(() => {
    // 密度和固定栏变化期间沿用逻辑锚点，忽略浏览器与虚拟器的中间滚动事件。
    restoring.current = true;
  }, [liquid, wide, topInset, scrollMargin]);
  const identity = ordered.map((entry) => entry.id).join("\n");
  const applied = useRef("");
  useLayoutEffect(() => {
    const element = viewport;
    if (!element) return;
    const revision = `${view.following}:${identity}:${scrollMargin}`;
    if (applied.current === revision) return;
    applied.current = revision;
    if (restoring.current) return;
    if (view.following) {
      virtualizer.scrollToOffset(0);
    } else if (anchor.current) {
      const index = ordered.findIndex(
        (entry) => entry.id === anchor.current?.id,
      );
      if (index >= 0) {
        // 通过稳定操作身份锚定可见行，历史补读或内存淘汰不能把阅读位置顶走。
        const offset = virtualizer.getOffsetForIndex(index, "start")?.[0];
        if (offset !== undefined)
          virtualizer.scrollToOffset(offset + anchor.current.offset);
      }
    }
  }, [identity, view.following, ordered, virtualizer, viewport, scrollMargin]);
  useLayoutEffect(() => {
    if (!restoring.current || !ordered.length) return;
    let frames = 0;
    const following = useActivityViewStore.getState().following;
    const savedAnchor = following ? null : anchor.current;
    const index = savedAnchor
      ? ordered.findIndex((entry) => entry.id === savedAnchor.id)
      : -1;

    const restore = () => {
      const element = viewport;
      if (!element || !restoring.current) return;
      const rows = Array.from(
        element.querySelectorAll<HTMLElement>("[data-operation]"),
      );
      const row = rows.find(
        (item) => item.dataset.operation === savedAnchor?.id,
      );
      if (following) {
        element.scrollTop = 0;
      } else if (row && savedAnchor) {
        // 逻辑锚点以完整虚拟项计量，不能把卡片内部留白算进阅读偏移。
        const item = row.closest("[data-activity-record-item]") ?? row;
        element.scrollTop +=
          item.getBoundingClientRect().top -
          element.getBoundingClientRect().top -
          scrollMargin +
          savedAnchor.offset;
      } else if (index >= 0) {
        virtualizer.scrollToIndex(index, { align: "start" });
      }
      // 等虚拟行完成测量后再恢复焦点；恢复期间不把估算位置写回视图状态。
      if (++frames < 4) {
        restoreFrame.current = requestAnimationFrame(restore);
      } else {
        restoring.current = false;
        const focused = rows.find(
          (item) =>
            item.dataset.operation ===
            useActivityViewStore.getState().focusedOperation,
        );
        focused?.focus({ preventScroll: true });
        useActivityViewStore
          .getState()
          .saveScroll(element.scrollTop, following, savedAnchor);
      }
    };

    restoreFrame.current = requestAnimationFrame(restore);
    return () => {
      if (restoreFrame.current !== null)
        cancelAnimationFrame(restoreFrame.current);
    };
  }, [
    identity,
    ordered,
    virtualizer,
    viewport,
    scrollMargin,
    liquid,
    wide,
    topInset,
  ]);
  const activeFilter =
    view.query ||
    view.source !== "all" ||
    view.filter !== "all" ||
    view.range !== "all";
  const processedFiles = logs.readProgress?.processedFiles;
  const totalFiles = logs.readProgress?.totalFiles;
  return (
    <>
      <div
        data-activity-log-heading=""
        data-activity-scroll-fixed=""
        className="contents"
      >
        {history.error ? (
          <div className="border-border/70 border-b px-3 py-2 md:px-4">
            <InlineErrorBanner
              action={
                <Button
                  variant="outline"
                  size="xs"
                  disabled={history.loading}
                  onClick={() => void history.reload()}
                >
                  <Trans>重试</Trans>
                </Button>
              }
            >
              <Trans>读取历史摘要失败</Trans> ·{" "}
              {describeError(history.error, t)}
            </InlineErrorBanner>
          </div>
        ) : null}
        {logs.error ? (
          <div className="border-border/70 border-b px-3 py-2 md:px-4">
            <InlineErrorBanner>
              <Trans>读取执行详情失败</Trans> · {describeError(logs.error, t)}
            </InlineErrorBanner>
          </div>
        ) : null}
        {logs.discarded ? (
          <p className="app-description border-border/70 border-b px-3 py-1.5 md:px-4">
            <Trans>执行详情仅保留最近记录，历史摘要仍可查看。</Trans>
          </p>
        ) : null}
        {history.logs.length >= 500 ? (
          <p className="app-description border-border/70 border-b px-3 py-1.5 md:px-4">
            <Trans>当前显示最近 500 条历史摘要。</Trans>
          </p>
        ) : null}
        <div
          data-activity-log-columns=""
          aria-hidden
          className={cn(
            "border-border/70 bg-canvas/35 text-muted-foreground hidden shrink-0 gap-3 border-b px-3 py-2 text-xs md:px-4 lg:grid",
            EXECUTION_LOG_COLUMNS,
          )}
        >
          <span>
            <Trans>时间</Trans>
          </span>
          <span>
            <Trans>来源</Trans>
          </span>
          <span>
            <Trans>操作</Trans>
          </span>
          <span>
            <Trans>对象</Trans>
          </span>
          <span className="text-right">
            <Trans>结果</Trans>
          </span>
        </div>
      </div>
      <div
        ref={setViewport}
        data-activity-scroller="logs"
        role="region"
        aria-label={t`日志记录`}
        tabIndex={0}
        className="app-scroll-safe-end focus-visible:ring-ring min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain outline-none focus-visible:ring-2"
        onScroll={(event) => {
          if (restoring.current) return;
          const top = event.currentTarget.scrollTop;
          const item = virtualizer
            .getVirtualItems()
            .find((item) => item.end > top + scrollMargin);
          anchor.current = item
            ? {
                id: ordered[item.index].id,
                offset: top + scrollMargin - item.start,
              }
            : null;
          view.saveScroll(top, top < 24, anchor.current);
        }}
        onWheel={() => {
          restoring.current = false;
        }}
        onTouchStart={() => {
          restoring.current = false;
        }}
      >
        {ordered.length ? (
          <div
            ref={contentRef}
            data-activity-records=""
            className="relative w-full"
            style={{ height: virtualizer.getTotalSize() }}
          >
            {virtualizer.getVirtualItems().map((item) => (
              <div
                key={item.key}
                data-index={item.index}
                data-activity-record-item=""
                ref={virtualizer.measureElement}
                className="absolute top-0 left-0 w-full"
                style={{
                  transform: `translateY(${item.start - scrollMargin}px)`,
                }}
              >
                <ExecutionLogRow
                  entry={ordered[item.index]}
                  sourceLabels={history.sourceLabels}
                  resultLabels={history.resultLabels}
                />
              </div>
            ))}
          </div>
        ) : logs.loading || history.loading ? (
          <StateView
            kind="loading"
            className="min-h-40"
            title={<Trans>加载中…</Trans>}
            description={
              logs.readProgress ? (
                <span className="tabular-nums">
                  <Trans comment="读取日志文件耗时超过阈值时的进度计数">
                    已读取 {processedFiles} / {totalFiles} 个文件
                  </Trans>
                </span>
              ) : undefined
            }
          />
        ) : !logs.error && !history.error ? (
          <StateView
            kind="empty"
            className="min-h-40"
            icon={<ScrollText className="size-4" />}
            title={
              activeFilter ? <Trans>无匹配结果</Trans> : <Trans>暂无日志</Trans>
            }
            action={
              activeFilter ? (
                <Button
                  variant="soft"
                  size="sm"
                  onClick={() =>
                    useActivityViewStore.setState({
                      query: "",
                      source: "all",
                      filter: "all",
                      range: "all",
                      scrollTop: 0,
                      following: true,
                    })
                  }
                >
                  <Trans>显示全部</Trans>
                </Button>
              ) : undefined
            }
          />
        ) : null}
      </div>
    </>
  );
}
