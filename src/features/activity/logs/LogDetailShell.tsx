import { Trans, useLingui } from "@lingui/react/macro";
import { ArrowLeft, Ellipsis } from "lucide-react";
import { type ReactNode, useLayoutEffect, useRef } from "react";

import { ToolPageHeader } from "~/components/ToolPageHeader";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";

/** 历史摘要与执行日志详情共用的标题栏、上下文带、元信息开关和可聚焦滚动外壳。 */
export function LogDetailShell({
  focusKey,
  title,
  description,
  contextMeta,
  contextAction,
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
  metadataOpen: boolean;
  onMetadataOpenChange: (open: boolean) => void;
  onBack: (event?: { detail: number }) => void;
  children: ReactNode;
}) {
  const { t } = useLingui();
  const scroll = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    scroll.current?.focus();
  }, [focusKey]);

  return (
    <>
      <ToolPageHeader
        showHome={false}
        showActivity={false}
        title={title}
        description={description}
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
        }
      />

      <div
        ref={scroll}
        className="app-scroll-safe-end min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain outline-none"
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

        <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 px-3 py-4 md:px-4">
          {children}
        </div>
      </div>
    </>
  );
}
