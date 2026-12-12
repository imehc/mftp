import { Trans } from "@lingui/react/macro";
import { useNavigate } from "@tanstack/react-router";
import { lazy, Suspense, useState } from "react";

import AppPageContent from "~/components/AppPageContent";
import { ToolPageHeader } from "~/components/ToolPageHeader";
import { StateView } from "~/components/workbench";
import { CompressModeTabs } from "~/features/media-compress/components/CompressModeTabs";
import type { CompressModeId } from "~/features/media-compress/types";

import { MediaProcessingGuard } from "./MediaProcessingGuard";

const ImageCompressPanel = lazy(
  () => import("~/features/media-compress/image/ImageCompressPanel"),
);
const ImageResizePanel = lazy(
  () => import("~/features/media-compress/resize/ImageResizePanel"),
);
const VideoCompressPanel = lazy(
  () => import("~/features/media-compress/video/VideoCompressPanel"),
);

interface MediaCompressToolProps {
  mode: CompressModeId;
}

/**
 * 媒体处理工作台：
 * 桌面端将「图片压缩 / 视频压缩 / 调整尺寸」直接融合进唯一顶栏，消除双层头部堆叠；
 * 移动端在标题栏下方提供紧凑横排模式条。
 */
export default function MediaCompressTool({ mode }: MediaCompressToolProps) {
  const navigate = useNavigate();
  const [visitedModes, setVisitedModes] = useState<Set<CompressModeId>>(
    () => new Set([mode]),
  );
  const [prevMode, setPrevMode] = useState(mode);
  if (prevMode !== mode) {
    setPrevMode(mode);
    setVisitedModes((current) => {
      if (current.has(mode)) return current;
      const next = new Set(current);
      next.add(mode);
      return next;
    });
  }

  function handleModeChange(next: CompressModeId) {
    void navigate({
      to: "/tools/media-compress",
      search: { mode: next },
      replace: true,
    });
  }

  const modeTabs = (
    <CompressModeTabs value={mode} onChange={handleModeChange} />
  );

  return (
    <MediaProcessingGuard>
      <main
        data-bottom-inset="scroll"
        className="ui-density-adaptive bg-background text-foreground flex h-full min-h-0 flex-col overflow-hidden"
      >
        <ToolPageHeader
          title={<Trans>媒体处理</Trans>}
          trailing={<div className="hidden md:flex">{modeTabs}</div>}
        />

        <div className="border-border/80 bg-canvas/45 flex shrink-0 items-center overflow-x-auto border-b px-3 py-1.5 md:hidden">
          {modeTabs}
        </div>

        <AppPageContent bottomInset="scroll" density="compact">
          <Suspense
            fallback={
              <StateView
                kind="loading"
                className="min-h-56"
                title={<Trans>正在加载处理工具…</Trans>}
              />
            }
          >
            {visitedModes.has("image") ? (
              <div
                role="tabpanel"
                id="media-panel-image"
                aria-labelledby="media-tab-image"
                tabIndex={0}
                hidden={mode !== "image"}
              >
                <ImageCompressPanel />
              </div>
            ) : null}
            {visitedModes.has("video") ? (
              <div
                role="tabpanel"
                id="media-panel-video"
                aria-labelledby="media-tab-video"
                tabIndex={0}
                hidden={mode !== "video"}
              >
                <VideoCompressPanel />
              </div>
            ) : null}
            {visitedModes.has("resize") ? (
              <div
                role="tabpanel"
                id="media-panel-resize"
                aria-labelledby="media-tab-resize"
                tabIndex={0}
                hidden={mode !== "resize"}
              >
                <ImageResizePanel />
              </div>
            ) : null}
          </Suspense>
        </AppPageContent>
      </main>
    </MediaProcessingGuard>
  );
}
