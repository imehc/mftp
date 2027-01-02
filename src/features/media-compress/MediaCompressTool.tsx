import { Trans } from "@lingui/react/macro";
import { useNavigate } from "@tanstack/react-router";
import { lazy, Suspense, useState } from "react";

import { StateView } from "~/components/workbench";
import { withLiquidPage } from "~/components/workbench/LiquidPageScope";
import { CompressModeTabs } from "~/features/media-compress/components/CompressModeTabs";
import type { CompressModeId } from "~/features/media-compress/types";

import { MediaPage } from "./MediaMaterial";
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

/** 已访问的面板在切换页签及材质时保持挂载，保留文件、参数和在途任务。 */
function MediaCompressTool({ mode }: MediaCompressToolProps) {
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
      <MediaPage tabs={modeTabs}>
        <div data-material-paint-region="" className="min-w-0">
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
        </div>
      </MediaPage>
    </MediaProcessingGuard>
  );
}

export default withLiquidPage(MediaCompressTool);
