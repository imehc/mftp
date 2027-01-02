import { Trans, useLingui } from "@lingui/react/macro";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowDownUp } from "lucide-react";
import { type ReactNode, useState } from "react";

import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { Button } from "~/components/ui/button";
import { InlineErrorBanner, StateView } from "~/components/workbench";
import { useVirtualScrollMargin } from "~/components/workbench/use-virtual-scroll-margin";
import { retryTransferRuntime } from "~/features/transfers/runtime/transferRuntime";
import { createTransferActions } from "~/features/transfers/transfer-actions";
import TransferItem from "~/features/transfers/TransferItem";
import { describeError } from "~/lib/errors";
import { useVirtualizerFontSize } from "~/lib/root-font-size";
import { type TransferState, useTransfersStore } from "~/store/transfers";

import {
  type TransferFilter,
  useActivityViewStore,
} from "../activity-view-store";
import { useActivityScrollInset } from "../ActivityMaterial";

export default function TransferActivity({
  children,
}: {
  children?: ReactNode;
}) {
  const { t } = useLingui();
  const liquid = useLiquidMaterialEffects();
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const transfers = useTransfersStore((state) => state.transfers);
  const runtimeError = useTransfersStore((state) => state.runtimeError);
  const running = transfers.filter((item) => item.status === "running");
  const failed = transfers.filter((item) => item.status === "error");
  const finished = transfers.filter(
    (item) => item.status === "success" || item.status === "cancelled",
  );
  const filter = useActivityViewStore((state) => state.transferFilter);
  const actions = createTransferActions();
  const items =
    filter === "running" ? running : filter === "error" ? failed : finished;
  return (
    <div
      ref={setScroller}
      data-activity-task-scroll=""
      data-activity-scroller={liquid ? "tasks" : undefined}
      className="app-scroll-safe-end group/activity-tasks contents [&>section]:mx-3 [&>section]:shrink-0 [&>section]:first:mt-3 md:[&>section]:mx-4 md:[&>section]:first:mt-4"
    >
      {children}
      <div
        data-activity-task-body=""
        className="flex min-h-0 flex-1 flex-col gap-2"
      >
        {runtimeError ? (
          <div className="shrink-0 px-3 pt-2 md:px-4">
            <InlineErrorBanner
              action={
                <Button
                  variant="outline"
                  size="xs"
                  onClick={retryTransferRuntime}
                >
                  <Trans comment="重新连接传输进度事件监听">重试</Trans>
                </Button>
              }
            >
              <span className="font-medium">
                <Trans>任务进度同步暂不可用</Trans>
              </span>
              <span className="text-muted-foreground mt-0.5 block wrap-break-word">
                {describeError(runtimeError, t)}
              </span>
            </InlineErrorBanner>
          </div>
        ) : null}
        <div
          data-activity-transfer-content=""
          className="flex min-h-0 flex-1 flex-col"
        >
          {items.length ? (
            <TransferList
              items={items}
              actions={actions}
              scroller={liquid ? scroller : null}
            />
          ) : (
            <TransferEmpty filter={filter} />
          )}
        </div>
      </div>
    </div>
  );
}

function TransferList({
  items,
  actions,
  scroller,
}: {
  items: TransferState[];
  actions: ReturnType<typeof createTransferActions>;
  scroller: HTMLDivElement | null;
}) {
  const [viewport, setViewport] = useState<HTMLDivElement | null>(null);
  const topInset = useActivityScrollInset();
  const { ref: contentRef, margin: scrollMargin } = useVirtualScrollMargin(
    scroller,
    !!scroller,
    topInset,
  );
  // 估算只用于首次定位；实际行高持续测量，长错误与界面缩放不会造成行重叠。
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scroller ?? viewport,
    scrollMargin,
    scrollPaddingStart: scroller ? topInset : 0,
    estimateSize: () => (scroller ? 96 : 56),
    getItemKey: (index) => items[index].id,
    overscan: 4,
  });
  useVirtualizerFontSize(virtualizer);
  return (
    <div
      ref={setViewport}
      data-activity-transfer-list=""
      role="list"
      className="app-scroll-safe-end min-h-0 flex-1 overflow-y-auto overscroll-contain"
    >
      <div
        ref={contentRef}
        data-activity-records=""
        className="relative w-full"
        style={{ height: virtualizer.getTotalSize() }}
      >
        {virtualizer.getVirtualItems().map((row) => {
          const item = items[row.index];
          return (
            <div
              key={row.key}
              data-index={row.index}
              data-activity-record-item=""
              ref={virtualizer.measureElement}
              role="listitem"
              className="absolute top-0 left-0 w-full"
              style={{ transform: `translateY(${row.start - scrollMargin}px)` }}
            >
              <TransferItem
                transfer={item}
                onCancel={() => void actions.cancelTransfer(item)}
                onTogglePause={actions.togglePause}
                onRetry={actions.retryTransfer}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function TransferEmpty({ filter }: { filter: TransferFilter }) {
  // 更新与同步卡片是任务面板的直属 section；按实际渲染结果避让，兼顾可关闭的同步错误。
  return (
    <StateView
      kind="empty"
      icon={<ArrowDownUp className="size-4" />}
      className="app-scroll-safe-end min-h-32 flex-1 group-has-[>section]/activity-tasks:hidden"
      title={
        filter === "running" ? (
          <Trans comment="活动页传输中筛选的空状态">暂无任务</Trans>
        ) : filter === "error" ? (
          <Trans comment="活动页失败筛选的空状态">暂无失败任务</Trans>
        ) : (
          <Trans comment="活动页已结束筛选的空状态">暂无已结束任务</Trans>
        )
      }
    />
  );
}
