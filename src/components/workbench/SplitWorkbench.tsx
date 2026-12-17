import { cn } from "cn";
import type { ReactNode } from "react";

/**
 * 共享主从分栏工作台骨架：
 * - 桌面端（md+）：左侧固定宽度主列表/导航（淡底色 + 细分割线）+ 右侧独立滚动详情/编辑画布；
 * - 移动端（< md）：根据 `mobileView` 单栏切换主列表或详情，彻底取代反复弹出的遮罩表单弹窗。
 */
export function SplitWorkbench({
  master,
  detail,
  mobileView = "master",
  masterWidth = "md",
  masterClassName,
  detailClassName,
  className,
}: {
  master: ReactNode;
  detail: ReactNode;
  mobileView?: "master" | "detail";
  masterWidth?: "sm" | "md" | "lg";
  masterClassName?: string;
  detailClassName?: string;
  className?: string;
}) {
  const widthClass =
    masterWidth === "sm"
      ? "md:w-56"
      : masterWidth === "lg"
        ? "md:w-80 lg:w-88"
        : "md:w-72 lg:w-80";

  return (
    <div
      data-slot="split-workbench"
      className={cn("flex min-h-0 min-w-0 flex-1 overflow-hidden", className)}
    >
      <aside
        className={cn(
          "border-border bg-canvas/55 flex min-h-0 min-w-0 shrink-0 flex-col md:border-r",
          widthClass,
          mobileView === "detail" ? "hidden md:flex" : "w-full",
          masterClassName,
        )}
      >
        {master}
      </aside>
      <section
        className={cn(
          "bg-background flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden",
          mobileView === "master"
            ? "hidden md:flex"
            : "max-md:motion-safe:animate-in max-md:fade-in-0 max-md:slide-in-from-right-3 w-full max-md:duration-200 max-md:ease-(--ease-ui-out) max-md:motion-reduce:animate-none",
          detailClassName,
        )}
      >
        {detail}
      </section>
    </div>
  );
}
