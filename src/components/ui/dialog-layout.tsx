import { Trans } from "@lingui/react/macro";
import { cn } from "cn";
import { XIcon } from "lucide-react";
import * as React from "react";

import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { Button } from "~/components/ui/button";
import {
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
} from "~/components/ui/dialog";
import { useLiquidPageActive } from "~/components/workbench/LiquidPageScope";
import { isDesktopPlatform } from "~/lib/platform";

/**
 * 通用对话框框架：标题栏和操作栏保持不动，仅主体区域滚动。
 * 调用方结合已有的 Dialog root/title API 组合使用。
 */
function DialogLayoutContent({
  className,
  adaptiveDensity = true,
  ...props
}: React.ComponentProps<typeof DialogContent>) {
  return (
    <DialogContent
      adaptiveDensity={adaptiveDensity}
      className={cn("flex flex-col overflow-hidden", className)}
      {...props}
    />
  );
}

function DialogLayoutHeader({
  className,
  children,
  showCloseButton = false,
  ...props
}: React.ComponentProps<typeof DialogHeader> & { showCloseButton?: boolean }) {
  const effects = useLiquidMaterialEffects();
  const liquidPage = useLiquidPageActive();
  const liquid = liquidPage || effects;
  return (
    <DialogHeader
      className={cn(
        "border-border shrink-0 border-b pr-10 pb-3",
        showCloseButton && "flex-row items-center justify-between gap-2 pr-0",
        className,
      )}
      {...props}
    >
      {showCloseButton ? (
        <>
          <div className="min-w-0 flex-1">{children}</div>
          {/* 同排关闭入口随标题与缩放居中；Content 应关闭默认的绝对定位入口。 */}
          <DialogClose asChild>
            <Button
              variant={liquid ? "outline" : "ghost"}
              materialBackdrop={liquidPage ? "scene" : undefined}
              size="icon-sm"
              className={cn("-my-2 -mr-2 shrink-0", liquid && "size-10")}
            >
              <XIcon />
              <span className="sr-only">
                <Trans>关闭</Trans>
              </span>
            </Button>
          </DialogClose>
        </>
      ) : (
        children
      )}
    </DialogHeader>
  );
}

function DialogLayoutBody({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-layout-body"
      data-material-scroll-gutter={isDesktopPlatform() ? "" : undefined}
      className={cn(
        "min-h-0 flex-1 overflow-y-auto overscroll-contain [overflow-anchor:none]",
        className,
      )}
      {...props}
    />
  );
}

function DialogLayoutFooter({
  className,
  ...props
}: React.ComponentProps<typeof DialogFooter>) {
  return <DialogFooter className={cn("shrink-0", className)} {...props} />;
}

/** 操作弹层把留白放在标题和行内，让相邻选项在窄屏连续铺开。 */
function ActionListSheetContent({
  header,
  children,
  ...props
}: Pick<
  React.ComponentProps<typeof DialogContent>,
  "children" | "aria-describedby"
> & {
  header: React.ReactNode;
}) {
  return (
    <DialogLayoutContent
      {...props}
      placement="responsive-sheet"
      showCloseButton={false}
      className="max-md:gap-0 max-md:px-0 max-md:pb-(--safe-bottom,0px)"
    >
      <DialogLayoutHeader
        showCloseButton
        className="max-md:px-4 max-md:pt-2 max-md:pb-2.5"
      >
        {header}
      </DialogLayoutHeader>
      <DialogLayoutBody className="flex flex-col md:gap-1">
        {children}
      </DialogLayoutBody>
    </DialogLayoutContent>
  );
}

export {
  ActionListSheetContent,
  DialogLayoutBody,
  DialogLayoutContent,
  DialogLayoutFooter,
  DialogLayoutHeader,
};
