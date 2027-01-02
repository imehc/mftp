import { cn } from "cn";
import { Toolbar } from "radix-ui";
import type { ComponentProps } from "react";
import { createContext, lazy, Suspense, useContext } from "react";

import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { loadLiquidActions } from "~/components/liquid-glass/preload";
import { SurfaceBoundary } from "~/components/liquid-glass/SurfaceBoundary";

import { Button } from "./button";

const LiquidActionGroupSurface = lazy(loadLiquidActions);
const ActionGroupContext = createContext(false);

/** 液态动作共用一块玻璃与单一 Tab 入口，标准模式保留原行内按钮布局。 */
function ActionGroup({
  className,
  children,
  material = true,
  size = "sm",
  ...props
}: ComponentProps<"div"> & {
  material?: boolean;
  size?: "sm" | "md" | "lg";
}) {
  const liquid = useLiquidMaterialEffects() && material;
  const content = (
    <div
      data-slot="action-group"
      data-material-actions={liquid ? "" : undefined}
      data-material-actions-size={liquid ? size : undefined}
      data-glass-host={liquid ? "" : undefined}
      data-material-paint={liquid ? "layer" : undefined}
      className={cn("flex shrink-0 items-center gap-0.5", className)}
      {...props}
    >
      {liquid ? (
        <SurfaceBoundary>
          <Suspense fallback={null}>
            <LiquidActionGroupSurface />
          </Suspense>
        </SurfaceBoundary>
      ) : null}
      <ActionGroupContext.Provider value={liquid}>
        {children}
      </ActionGroupContext.Provider>
    </div>
  );
  return liquid ? (
    <Toolbar.Root asChild loop>
      {content}
    </Toolbar.Root>
  ) : (
    content
  );
}

function ActionGroupItem({
  destructive = false,
  className,
  ...props
}: ComponentProps<typeof Button> & { destructive?: boolean }) {
  const liquid = useContext(ActionGroupContext);
  const button = (
    <Button
      variant="ghost"
      data-destructive={destructive ? "" : undefined}
      className={cn(
        destructive && "text-destructive hover:text-destructive",
        className,
      )}
      {...props}
    />
  );
  return liquid ? <Toolbar.Button asChild>{button}</Toolbar.Button> : button;
}

export { ActionGroup, ActionGroupItem };
