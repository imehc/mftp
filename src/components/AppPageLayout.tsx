import { cn } from "cn";
import type { ReactNode } from "react";

import AppPageContent from "~/components/AppPageContent";
import { ToolPageHeader } from "~/components/ToolPageHeader";

interface Props {
  title: ReactNode;
  description?: ReactNode;
  leading?: ReactNode;
  showHome?: boolean;
  showActivity?: boolean;
  actions?: ReactNode;
  headerActionsClassName?: string;
  desktopHeaderMode?: "default" | "title-only";
  liquidToolbar?: boolean;
  subHeader?: ReactNode;
  children: ReactNode;
  width?: "standard" | "full";
  scroll?: "page" | "content";
  horizontalScroll?: boolean;
  adaptiveDensity?: boolean;
  contentDensity?: "standard" | "compact";
  // 未显式指定时，内容自行滚动默认把底部安全区交给内部滚动容器。
  bottomInset?: "page" | "scroll";
  // 只处理内容区布局；默认间距用 contentDensity，不在这里重写 gap。
  contentClassName?: string;
}

export default function AppPageLayout({
  title,
  description,
  leading,
  showHome,
  showActivity,
  actions,
  headerActionsClassName,
  desktopHeaderMode,
  liquidToolbar = false,
  subHeader,
  children,
  width = "standard",
  scroll = "page",
  horizontalScroll = true,
  adaptiveDensity = true,
  contentDensity = "standard",
  bottomInset,
  contentClassName,
}: Props) {
  const inset = bottomInset ?? (scroll === "content" ? "scroll" : "page");
  return (
    <main
      data-bottom-inset={inset}
      className={cn(
        "bg-background text-foreground flex h-full min-h-0 flex-col overflow-hidden",
        adaptiveDensity && "ui-density-adaptive",
      )}
    >
      <ToolPageHeader
        desktopMode={desktopHeaderMode}
        liquidToolbar={liquidToolbar}
        title={title}
        description={description}
        leading={leading}
        showHome={showHome}
        showActivity={showActivity}
        trailing={actions}
        trailingClassName={headerActionsClassName}
      />
      {subHeader}
      <AppPageContent
        width={width}
        scroll={scroll}
        horizontalScroll={horizontalScroll}
        density={contentDensity}
        bottomInset={inset}
        className={contentClassName}
      >
        {children}
      </AppPageContent>
    </main>
  );
}
