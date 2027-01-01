import { Trans, useLingui } from "@lingui/react/macro";
import { ArrowLeft, Ellipsis } from "lucide-react";
import {
  type KeyboardEvent,
  type ReactNode,
  useLayoutEffect,
  useRef,
} from "react";

import { ToolPageHeader } from "~/components/ToolPageHeader";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { SurfacePanel } from "~/components/workbench";
import { withLiquidPage } from "~/components/workbench/LiquidPageScope";
import { useSettingsStore } from "~/store/settings";

/** 历史摘要与执行日志详情共用的标题栏、上下文带、元信息开关和可聚焦滚动外壳。 */
function LogDetailShellContent({
  focusKey,
  title,
  description,
  contextMeta,
  contextAction,
  summary,
  notices,
  metadataOpen,
  onMetadataOpenChange,
  onBack,
  children,
}: {
  focusKey: string;
  title: ReactNode;
  description?: ReactNode;
  contextMeta: ReactNode;
  contextAction?: ReactNode;
  summary?: ReactNode;
  notices?: ReactNode;
  metadataOpen: boolean;
  onMetadataOpenChange: (open: boolean) => void;
  onBack: (event?: { detail: number }) => void;
  children: ReactNode;
}) {
  const { t } = useLingui();
  const liquid = useSettingsStore((state) => state.material === "liquid");
  const scroll = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    scroll.current?.focus();
  }, [focusKey]);
  const summaryHeader = (
    <div className="border-border/70 bg-muted/35 border-b px-3.5 py-2">
      <h2 className="text-muted-foreground text-xs font-medium">
        <Trans comment="日志详情中已持久保存的业务信息或错误">历史摘要</Trans>
      </h2>
    </div>
  );

  function handleBackKey(event: KeyboardEvent<HTMLElement>) {
    if (
      event.defaultPrevented ||
      event.nativeEvent.isComposing ||
      event.key === "Process" ||
      !event.currentTarget.contains(event.target as Node)
    )
      return;
    if (event.key === "Escape") {
      event.preventDefault();
      onBack();
    }
  }

  return (
    <>
      <ToolPageHeader
        liquidToolbar
        showHome={false}
        showActivity={false}
        title={title}
        description={description}
        leading={
          <Button
            data-material-paint-region=""
            variant={liquid ? "outline" : "ghost"}
            size="icon-sm"
            aria-label={t({
              comment: "单条日志详情返回摘要列表",
              message: "返回日志列表",
            })}
            onClick={onBack}
            onKeyDown={liquid ? handleBackKey : undefined}
          >
            <ArrowLeft />
          </Button>
        }
        trailing={
          <div
            data-material-paint-region=""
            className={liquid ? "flex items-center gap-2" : "contents"}
            onKeyDown={liquid ? handleBackKey : undefined}
          >
            {liquid ? contextAction : null}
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
              <DropdownMenuContent align="end">
                <DropdownMenuGroup>
                  <DropdownMenuCheckboxItem
                    checked={metadataOpen}
                    onCheckedChange={onMetadataOpenChange}
                  >
                    <Trans comment="日志详情菜单，按需显示操作ID和统计">
                      元信息
                    </Trans>
                  </DropdownMenuCheckboxItem>
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        }
      />

      <div
        ref={scroll}
        data-activity-scroller="detail"
        data-material-paint-region=""
        className="app-scroll-safe-end min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain outline-none"
        role="region"
        aria-label={t({
          comment: "单条日志详情的无障碍名称",
          message: "日志详情",
        })}
        tabIndex={0}
        onKeyDown={handleBackKey}
      >
        {!liquid ? (
          <div
            data-log-context
            className="border-border/70 bg-canvas/45 border-b px-3 py-2 md:sticky md:top-0 md:z-10 md:px-4 md:backdrop-blur-xs"
          >
            <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                {contextMeta}
              </div>
              {contextAction}
            </div>
          </div>
        ) : null}

        <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 px-3 py-4 md:px-4">
          {notices}
          {liquid ? (
            <SurfacePanel variant="inset" className="activity-log-overview p-0">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3.5 py-3 text-xs">
                {contextMeta}
              </div>
              {summary ? (
                <div className="border-border/70 border-t">
                  {summaryHeader}
                  {summary}
                </div>
              ) : null}
            </SurfacePanel>
          ) : summary ? (
            <section
              data-activity-content-panel=""
              className="border-border/80 bg-card/70 overflow-hidden rounded-xl border"
            >
              {summaryHeader}
              {summary}
            </section>
          ) : null}
          {children}
        </div>
      </div>
    </>
  );
}

export const LogDetailShell = withLiquidPage(LogDetailShellContent);
