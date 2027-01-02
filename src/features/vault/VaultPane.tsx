import { cn } from "cn";
import type { ReactNode } from "react";

import { MaterialScrollEdges } from "~/components/workbench/MaterialScrollEdges";
import { useMaterialScroll } from "~/components/workbench/use-material-scroll";

/** 详情和原位编辑共用滚动边缘。窄窗子视图独立承担窗口按钮避让。 */
export default function VaultPane({
  liquid,
  showBack,
  header,
  children,
  footer,
  editing = false,
}: {
  liquid: boolean;
  showBack: boolean;
  header: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  editing?: boolean;
}) {
  const { ref } = useMaterialScroll(liquid, {
    namespace: "vault-pane",
    shellSelector: "[data-vault-pane]",
    topSelector: ":scope > [data-vault-heading]",
    scrollerSelector: "[data-vault-content]",
    footerSelector: ":scope > [data-vault-footer]",
  });
  return (
    <div
      ref={liquid ? ref : undefined}
      data-vault-pane={liquid ? "" : undefined}
      data-vault-editor={liquid && editing && !showBack ? "" : undefined}
      className={cn(
        "flex min-h-0 flex-1 flex-col overflow-hidden",
        !editing &&
          "motion-safe:animate-in fade-in-0 duration-150 ease-(--ease-ui-out) motion-reduce:animate-none",
      )}
    >
      <div
        data-vault-heading={liquid ? "" : undefined}
        data-liquid-toolbar=""
        data-window-toolbar={liquid && showBack ? "" : undefined}
        data-tauri-drag-region={liquid && showBack ? "deep" : undefined}
        className={
          liquid
            ? "flex shrink-0 flex-wrap items-center justify-between gap-2 px-(--liquid-page-gutter)"
            : "border-border/80 flex min-h-13 shrink-0 items-center justify-between gap-2 border-b px-3 py-2 md:min-h-0 md:px-6 md:py-2.5"
        }
      >
        {header}
      </div>
      <div
        data-vault-content={liquid ? "" : undefined}
        className={cn(
          "min-h-0 flex-1 overflow-y-auto px-4 py-5 md:px-6",
          !editing && "app-scroll-safe-end",
        )}
      >
        {children}
      </div>
      {footer ? (
        <div
          data-vault-footer={liquid ? "" : undefined}
          className={
            liquid
              ? "mt-auto shrink-0 p-(--liquid-page-gutter)"
              : "border-border/80 bg-canvas/55 shrink-0 border-t px-4 pt-2.5 pb-[max(0.75rem,var(--safe-bottom,0px))]"
          }
        >
          {footer}
        </div>
      ) : null}
      {liquid ? (
        <MaterialScrollEdges namespace="vault-pane" bottom={!!footer} />
      ) : null}
    </div>
  );
}
