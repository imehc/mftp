import type { ComponentProps } from "react";

import { SurfacePanel } from "~/components/workbench";
import { useLiquidPageActive } from "~/components/workbench/LiquidPageScope";
import { SettingsGroup } from "~/features/settings/SettingsEntry";

/** 液态抽屉复用设置页的外置标题，其他材质保留原面板结构。 */
export function KeyManagerGroup({
  variant,
  ...props
}: ComponentProps<typeof SurfacePanel>) {
  const liquidPage = useLiquidPageActive();
  return liquidPage ? (
    <SettingsGroup {...props} title={props.title} />
  ) : (
    <SurfacePanel {...props} variant={variant} />
  );
}
