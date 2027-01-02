import { Trans, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, BookOpen, SlidersHorizontal } from "lucide-react";

import { ToolPageHeader } from "~/components/ToolPageHeader";
import { Button } from "~/components/ui/button";
import { StateView } from "~/components/workbench";
import { withLiquidPage } from "~/components/workbench/LiquidPageScope";
import { BackLink } from "~/features/navigation/BackLink";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import PoemDetail from "./components/PoemDetail";
import PoetryReadError from "./components/PoetryReadError";
import ReadingSettingsPopover from "./components/ReadingSettingsPopover";
import { usePoemRead } from "./hooks/use-poem-read";
import PoetryPage, { useDesktopPoetryMaterial } from "./PoetryPage";
import type { PoetryReadingView } from "./reading-view";
import { usePoetryStore } from "./store/poetry-store";

/**
 * 直接访问 `/library/$id` 时的整页详情。桌面端的常规
 * 流程是在 `/library` 内部展示详情面板。
 */
function PoemDetailPage({
  uid,
  backQuery,
  view,
  onViewChange,
}: {
  uid: string;
  backQuery?: string;
  view?: PoetryReadingView;
  onViewChange?: (view: PoetryReadingView) => void;
}) {
  const { t } = useLingui();
  const fontSize = usePoetryStore((s) => s.fontSize);
  const lineHeight = usePoetryStore((s) => s.lineHeight);
  const readingLayout = usePoetryStore((s) => s.readingLayout);
  const setFontSize = usePoetryStore((s) => s.setFontSize);
  const setLineHeight = usePoetryStore((s) => s.setLineHeight);
  const setReadingLayout = usePoetryStore((s) => s.setReadingLayout);
  const { detail, error, loading, retry } = usePoemRead(uid);
  const desktop = useDesktopLayout();
  const glass = useDesktopPoetryMaterial() && desktop;
  const backLink = (
    <Button variant={glass ? "outline" : "ghost"} size="icon-sm" asChild>
      <BackLink
        aria-label={t`返回古诗词`}
        title={t`返回古诗词`}
        to="/library"
        search={{
          q: backQuery,
          poem: undefined,
        }}
      >
        <ArrowLeft data-icon="inline-start" />
      </BackLink>
    </Button>
  );
  const manageLink = (
    <Button variant={glass ? "outline" : "ghost"} size="icon-sm" asChild>
      <Link
        to="/library/manage"
        search={{ poem: uid, q: backQuery, view, from: "detail" }}
        aria-label={t`数据管理`}
        title={t`数据管理`}
      >
        <SlidersHorizontal aria-hidden />
      </Link>
    </Button>
  );
  return (
    <PoetryPage page="detail">
      <ToolPageHeader
        liquidToolbar
        desktopMode={glass ? "title-only" : "default"}
        showHome={false}
        title={detail?.title ?? <Trans>古诗词</Trans>}
        trailing={
          <>
            <ReadingSettingsPopover
              fontSize={fontSize}
              lineHeight={lineHeight}
              readingLayout={readingLayout}
              onFontSizeChange={setFontSize}
              onLineHeightChange={setLineHeight}
              onReadingLayoutChange={setReadingLayout}
            />
            {manageLink}
          </>
        }
        leading={backLink}
      />
      {glass && (loading || !detail) ? (
        <div
          data-window-toolbar=""
          data-liquid-toolbar=""
          data-tauri-drag-region="deep"
          className="flex items-center justify-between px-4"
        >
          {backLink}
          {manageLink}
        </div>
      ) : null}
      {error ? <PoetryReadError error={error} onRetry={retry} /> : null}
      {error && !detail ? null : !loading && !detail ? (
        <StateView
          kind="empty"
          className="flex-1"
          icon={<BookOpen className="size-4" />}
          title={<Trans>没有找到作品</Trans>}
        />
      ) : (
        <PoemDetail
          settingsInHeader={!glass}
          manageLink={glass ? manageLink : undefined}
          backLink={glass ? backLink : undefined}
          detail={detail}
          loading={loading}
          fontSize={fontSize}
          lineHeight={lineHeight}
          onFontSizeChange={setFontSize}
          onLineHeightChange={setLineHeight}
          view={view}
          onViewChange={onViewChange}
          returnQuery={backQuery}
          returnPage="detail"
        />
      )}
    </PoetryPage>
  );
}

export default withLiquidPage(PoemDetailPage);
