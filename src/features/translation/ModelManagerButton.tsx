import type { ComponentProps } from "react";

import { Button } from "~/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { useLiquidPageActive } from "~/components/workbench/LiquidPageScope";

/** 模型管理同排动作共享色场，忙碌状态只换内容，不换几何。 */
export function ModelManagerButton({
  title,
  hint = true,
  ...props
}: ComponentProps<typeof Button> & { hint?: boolean }) {
  const liquid = useLiquidPageActive();
  const icon = props.size?.startsWith("icon");
  return (
    <Tooltip
      liquidMode="essential"
      open={liquid && icon && hint ? undefined : false}
    >
      <TooltipTrigger asChild>
        <Button
          {...props}
          materialBackdrop={liquid ? "scene" : undefined}
          title={liquid ? undefined : title}
        />
      </TooltipTrigger>
      <TooltipContent>{props["aria-label"] ?? title}</TooltipContent>
    </Tooltip>
  );
}
