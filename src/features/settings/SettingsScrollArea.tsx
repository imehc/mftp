import type { ComponentProps } from "react";

import AppPageContent from "~/components/AppPageContent";
import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";

import { useSettingsScroll } from "./use-settings-scroll";

export function SettingsScrollEdges({ bottom = false }: { bottom?: boolean }) {
  const liquid = useLiquidMaterialEffects();
  return liquid ? (
    <>
      <div data-settings-scroll-edge="top" aria-hidden />
      {bottom ? <div data-settings-scroll-edge="bottom" aria-hidden /> : null}
    </>
  ) : null;
}

/** 设置页共用正文边界；固定标题下的原有留白由实际高度补齐。 */
export default function SettingsScrollArea({
  horizontalScroll = true,
  ...props
}: Omit<ComponentProps<typeof AppPageContent>, "scroll">) {
  const liquid = useLiquidMaterialEffects();
  const scrollRef = useSettingsScroll(liquid);

  return (
    <div
      ref={scrollRef}
      data-settings-scroll-area=""
      data-settings-scroll-effects={liquid ? "" : undefined}
      className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
    >
      <div
        data-settings-scroll-content=""
        className="relative flex min-h-0 min-w-0 flex-1"
      >
        <AppPageContent
          horizontalScroll={!liquid && horizontalScroll}
          {...props}
        />
      </div>
      <SettingsScrollEdges />
    </div>
  );
}
