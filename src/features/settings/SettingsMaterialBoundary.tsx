import type { ReactNode } from "react";

import { MaterialPaintBoundary } from "~/components/workbench/MaterialPaintBoundary";

const REGIONS =
  "[data-settings-actions], " +
  "[data-settings-scroll-shell] > [data-slot=split-workbench] > section, " +
  "[data-settings-scroll-shell] > [data-settings-scroll-area], " +
  "[data-settings-scroll-shell] > [data-slot=tabs], " +
  "[data-settings-scroll-shell] > [data-slot=tool-page-header] > :last-child:not([data-slot=tool-page-header-leading]), " +
  "[data-settings-scroll-shell] > [data-slot=tool-page-header] > [data-slot=tool-page-header-leading] > :is(button, a)";

/** 设置页保留分类导航和正文边界，共享层不依赖设置页的 DOM。 */
export function SettingsMaterialBoundary(props: {
  generation: string;
  children: ReactNode;
}) {
  return (
    <MaterialPaintBoundary
      {...props}
      regionSelector={REGIONS}
      shellSelector="[data-settings-scroll-shell]"
    />
  );
}
