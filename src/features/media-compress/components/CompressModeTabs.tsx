import { Trans, useLingui } from "@lingui/react/macro";

import { Tabs, TabsList, TabsTrigger } from "~/components/ui/tabs";

import { useMediaLiquid } from "../media-liquid";
import type { CompressModeId } from "../types";

export function CompressModeTabs({
  value,
  onChange,
  disabled,
}: {
  value: CompressModeId;
  onChange: (mode: CompressModeId) => void;
  disabled?: boolean;
}) {
  const { t } = useLingui();
  const liquid = useMediaLiquid();
  return (
    <Tabs
      value={value}
      onValueChange={(next) => {
        if (next === "image" || next === "video" || next === "resize")
          onChange(next);
      }}
      className={liquid ? "media-mode-tabs min-w-0 gap-0" : "gap-0"}
    >
      <TabsList
        size={liquid ? "md" : undefined}
        className="h-7.5 p-0.5"
        aria-label={t`媒体处理模式`}
      >
        <TabsTrigger
          className="px-2.5 text-xs"
          id="media-tab-image"
          aria-controls="media-panel-image"
          value="image"
          disabled={disabled}
        >
          <Trans>图片压缩</Trans>
        </TabsTrigger>
        <TabsTrigger
          className="px-2.5 text-xs"
          id="media-tab-video"
          aria-controls="media-panel-video"
          value="video"
          disabled={disabled}
        >
          <Trans>视频压缩</Trans>
        </TabsTrigger>
        <TabsTrigger
          className="px-2.5 text-xs"
          id="media-tab-resize"
          aria-controls="media-panel-resize"
          value="resize"
          disabled={disabled}
        >
          <Trans>调整尺寸</Trans>
        </TabsTrigger>
      </TabsList>
    </Tabs>
  );
}
