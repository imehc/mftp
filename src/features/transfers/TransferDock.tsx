import { Trans, useLingui } from "@lingui/react/macro";
import { AnimatePresence, m } from "motion/react";
import { useEffect, useRef, useState } from "react";

import { InlineErrorBanner } from "~/components/workbench";
import { describeError } from "~/lib/errors";
import {
  COLLAPSE_TRANSITION,
  SURFACE_ENTER_TRANSITION,
  SURFACE_EXIT_TRANSITION,
} from "~/lib/motion";
import { useDockOffsetStore } from "~/store/dock-offset";
import { type TransferState, useTransfersStore } from "~/store/transfers";

import { createTransferActions } from "./transfer-actions";
import { TransferControls } from "./TransferControls";
import { TransferMetadata } from "./TransferMetadata";
import { TransferProgress } from "./TransferProgress";
import { TransferStatusIcon } from "./TransferStatusIcon";

/** 成功后停留时长：够读完文件名和大小，又不至于挡视线。 */
const SUCCESS_VISIBLE_MS = 2500;
/** 取消是次要结果，比成功更快让位。 */
const CANCELLED_VISIBLE_MS = 1500;
/** 最小可见时长：小文件秒传时避免闪一下。 */
const MIN_VISIBLE_MS = 600;
/** 折叠阈值：超过就先显示前几条。 */
const COLLAPSED_COUNT = 3;

const RANK: Record<TransferState["status"], number> = {
  running: 0,
  error: 1,
  success: 2,
  cancelled: 3,
};

/** 任务该消失的时刻；`Infinity` 表示需要用户处理，不自动消失。 */
export function hideAt(transfer: TransferState): number {
  if (transfer.status === "running" || transfer.status === "error")
    return Number.POSITIVE_INFINITY;
  const linger =
    transfer.status === "success" ? SUCCESS_VISIBLE_MS : CANCELLED_VISIBLE_MS;
  const finishedAt = transfer.finishedAt ?? transfer.startedAt;
  return Math.max(finishedAt + linger, transfer.startedAt + MIN_VISIBLE_MS);
}

/**
 * 传输坞：右下角常驻的传输反馈。
 *
 * 进度数据本来就由 `useTransfersStore` 持有，此前只在活动页渲染，
 * 用户传完文件无从判断结果。这里把同一份状态放到当前视口，
 * 让"还在传 / 传完了 / 失败了"不用离开当前页面就能确认。
 *
 * 与全局 `Toaster` 同处右下角，通过 `useDockOffsetStore` 上报高度做避让。
 */
export default function TransferDock({
  hidden = false,
  onOpenActivity,
}: {
  hidden?: boolean;
  onOpenActivity?: () => void;
} = {}) {
  const transfers = useTransfersStore((state) => state.transfers);
  const dismiss = useTransfersStore((state) => state.dismiss);
  const setOffset = useDockOffsetStore((state) => state.setOffset);
  const miniPlayerHeight = useDockOffsetStore(
    (state) => state.miniPlayerHeight,
  );
  const bottomNavHeight = useDockOffsetStore((state) => state.bottomNavHeight);
  const bottomChrome = bottomNavHeight + miniPlayerHeight;
  const containerRef = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(() => performance.now());
  const [expanded, setExpanded] = useState(false);
  const actions = createTransferActions();

  // 只有存在会自动过期的任务时才推进时钟；运行中与失败态不启动定时器。
  const tick =
    !hidden && transfers.some((item) => Number.isFinite(hideAt(item)));
  useEffect(() => {
    if (!tick) return;
    const timer = setInterval(() => setNow(performance.now()), 300);
    return () => clearInterval(timer);
  }, [tick]);

  const visible = hidden
    ? []
    : transfers
        .filter((item) => hideAt(item) > now)
        .sort(
          (a, b) =>
            RANK[a.status] - RANK[b.status] || b.startedAt - a.startedAt,
        );
  const hasVisible = visible.length > 0;

  useEffect(() => {
    const element = containerRef.current;
    if (!hasVisible || !element) {
      setOffset(0);
      return;
    }

    // 上报"坞顶边到视口底的距离 + 间距"：自动包含坞自身的 bottom、迷你播放器与安全区，
    // Android 软键盘可见时同时对齐 `--native-viewport-height`，避免 toast 偏移错位。
    const report = () => {
      const rect = element.getBoundingClientRect();
      const nativeHeight = Number.parseFloat(
        getComputedStyle(document.documentElement).getPropertyValue(
          "--native-viewport-height",
        ),
      );
      const viewportHeight =
        Number.isFinite(nativeHeight) && nativeHeight > 0
          ? Math.min(window.innerHeight, nativeHeight)
          : window.innerHeight;
      setOffset(Math.round(viewportHeight - rect.top + 12));
    };

    report();
    const observer = new ResizeObserver(report);
    observer.observe(element);
    return () => {
      observer.disconnect();
      setOffset(0);
    };
  }, [hasVisible, bottomChrome, setOffset]);

  const shown = expanded ? visible : visible.slice(0, COLLAPSED_COUNT);
  const hiddenCount = visible.length - shown.length;

  return (
    <AnimatePresence>
      {hasVisible ? (
        <m.div
          key="transfer-dock"
          ref={containerRef}
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: 12, scale: 0.97 }}
          animate={{
            opacity: 1,
            y: 0,
            scale: 1,
            transition: SURFACE_ENTER_TRANSITION,
          }}
          exit={{
            opacity: 0,
            y: 10,
            scale: 0.97,
            transition: SURFACE_EXIT_TRANSITION,
          }}
          style={
            {
              "--dock-mobile-bottom":
                bottomChrome > 0
                  ? `calc(${bottomChrome}px + 0.75rem)`
                  : "max(0.75rem, var(--safe-bottom, 0px))",
              "--mini-offset": `${miniPlayerHeight}px`,
            } as React.CSSProperties
          }
          className="ui-density-adaptive pointer-events-none fixed inset-x-3 bottom-(--dock-mobile-bottom) z-40 flex flex-col md:inset-x-auto md:right-4 md:bottom-[calc(max(1rem,var(--safe-bottom,0px))+var(--mini-offset,0px))] md:w-88"
        >
          <div className="border-border/80 bg-popover text-popover-foreground pointer-events-auto overflow-hidden rounded-xl border shadow-lg">
            {visible.length > 1 || onOpenActivity ? (
              <DockSummary items={visible} onOpenActivity={onOpenActivity} />
            ) : null}
            <div className="divide-border/70 divide-y">
              <AnimatePresence initial={false}>
                {shown.map((item) => (
                  <m.div
                    key={item.id}
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={COLLAPSE_TRANSITION}
                    className="overflow-hidden"
                  >
                    <DockItem
                      transfer={item}
                      onCancel={() => void actions.cancelTransfer(item)}
                      onTogglePause={() => void actions.togglePause(item)}
                      onRetry={() => void actions.retryTransfer(item)}
                      onDismiss={() => dismiss(item.id)}
                    />
                  </m.div>
                ))}
              </AnimatePresence>
            </div>
            {hiddenCount > 0 ? (
              <CollapseButton onClick={() => setExpanded(true)}>
                <Trans>展开其余 {hiddenCount} 个任务</Trans>
              </CollapseButton>
            ) : expanded && visible.length > COLLAPSED_COUNT ? (
              <CollapseButton onClick={() => setExpanded(false)}>
                <Trans>收起</Trans>
              </CollapseButton>
            ) : null}
          </div>
        </m.div>
      ) : null}
    </AnimatePresence>
  );
}

function CollapseButton({
  onClick,
  children,
}: {
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      className="border-border/70 text-muted-foreground hover:bg-muted/60 hover:text-foreground focus-visible:ring-ring w-full cursor-pointer border-t px-3 py-2 text-xs transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset"
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function DockSummary({
  items,
  onOpenActivity,
}: {
  items: TransferState[];
  onOpenActivity?: () => void;
}) {
  const running = items.filter((item) => item.status === "running").length;
  const failed = items.filter((item) => item.status === "error").length;
  // 总进度只统计运行中的任务；已完成任务计入分母会让百分比倒退。
  const transferred = items.reduce(
    (sum, item) => sum + (item.status === "running" ? item.transferred : 0),
    0,
  );
  const total = items.reduce(
    (sum, item) => sum + (item.status === "running" ? (item.total ?? 0) : 0),
    0,
  );
  const percent = total > 0 ? Math.round((transferred / total) * 100) : null;
  return (
    <div className="border-border/70 bg-muted/40 flex items-center gap-2 border-b px-3 py-2 text-xs">
      <span className="text-foreground font-medium">
        {running > 0 ? (
          <Trans>{running} 个传输中</Trans>
        ) : failed > 0 ? (
          <Trans>{failed} 个失败</Trans>
        ) : (
          <Trans>已完成</Trans>
        )}
      </span>
      {percent !== null ? (
        <span className="text-muted-foreground tabular-nums">{percent}%</span>
      ) : null}
      {onOpenActivity ? (
        <button
          type="button"
          onClick={onOpenActivity}
          className="text-muted-foreground hover:text-foreground ml-auto cursor-pointer transition-colors"
        >
          <Trans>全部任务</Trans>
        </button>
      ) : null}
    </div>
  );
}

function DockItem({
  transfer,
  onCancel,
  onRetry,
  onTogglePause,
  onDismiss,
}: {
  transfer: TransferState;
  onCancel: () => void;
  onRetry: () => void;
  onTogglePause: () => void;
  onDismiss: () => void;
}) {
  const { t } = useLingui();
  const errorText = transfer.controlError ?? transfer.error;
  return (
    <div className="flex flex-col gap-1.5 px-3 py-2.5">
      <div className="flex items-center gap-2">
        <TransferStatusIcon transfer={transfer} />
        <span
          title={transfer.label}
          className="min-w-0 flex-1 truncate text-[13px] font-medium"
        >
          {transfer.label}
        </span>
        <TransferControls
          transfer={transfer}
          onCancel={onCancel}
          onTogglePause={onTogglePause}
          onRetry={onRetry}
          onDismiss={onDismiss}
        />
      </div>
      <TransferProgress transfer={transfer} />
      <TransferMetadata transfer={transfer} />
      {errorText ? (
        <InlineErrorBanner>{describeError(errorText, t)}</InlineErrorBanner>
      ) : null}
    </div>
  );
}
