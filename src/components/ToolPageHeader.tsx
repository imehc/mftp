import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import ActivityEntry from "~/features/activity/ActivityEntry";
import { BackLink } from "~/features/navigation/BackLink";
import { TOUCH_TARGET_CHILDREN_CLASS } from "~/lib/touch";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

interface ToolPageHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  trailing?: ReactNode;
  trailingClassName?: string;
  leading?: ReactNode;
  children?: ReactNode;
  showHome?: boolean;
  showActivity?: boolean;
  status?: ReactNode;
  /** 一级工作区在桌面仅保留读屏标题，不创建空标题栏。 */
  desktopMode?: "default" | "title-only";
  /** 主操作栏在桌面液态模式采用常规密度，正文小操作不接入。 */
  liquidToolbar?: boolean;
}

export function ToolPageHeader({
  title,
  description,
  trailing,
  trailingClassName,
  leading,
  children,
  showHome = true,
  showActivity = true,
  status,
  desktopMode = "default",
  liquidToolbar = false,
}: ToolPageHeaderProps) {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  if (desktop && desktopMode === "title-only")
    return <h1 className="sr-only">{title}</h1>;
  return (
    <header
      data-slot="tool-page-header"
      data-liquid-toolbar={liquidToolbar ? "" : undefined}
      data-tauri-drag-region="deep"
      className={cn(
        "border-border flex min-h-11 shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b px-3 max-md:min-h-13 sm:gap-x-3 md:px-4 pointer-coarse:min-h-13",
        TOUCH_TARGET_CHILDREN_CLASS,
      )}
    >
      <div
        data-slot="tool-page-header-leading"
        data-tauri-drag-region="deep"
        className="flex min-w-0 flex-1 items-center gap-1 sm:gap-2"
      >
        {leading}
        {showHome ? (
          <Button
            variant="ghost"
            size="icon-sm"
            className="shrink-0 md:hidden"
            asChild
          >
            <BackLink to="/" aria-label={t`返回首页`} title={t`返回首页`}>
              <ArrowLeft />
              <span className="sr-only">
                <Trans>首页</Trans>
              </span>
            </BackLink>
          </Button>
        ) : null}
        {/* 标题在所有宽度都要可识别：窄屏只截断，不隐藏。 */}
        <div className="min-w-0">
          <h1 className="truncate text-sm font-semibold">{title}</h1>
          {description ? (
            <p className="app-description truncate">{description}</p>
          ) : null}
        </div>
        {children}
      </div>
      {trailing || status || showActivity ? (
        <div
          className={cn(
            "ml-auto flex max-w-full shrink-0 flex-wrap items-center justify-end gap-1 sm:gap-2",
            trailingClassName,
          )}
        >
          {trailing}
          {status}
          {showActivity ? <ActivityEntry variant="header" /> : null}
        </div>
      ) : null}
    </header>
  );
}
