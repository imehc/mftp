import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Copy,
  PanelLeftClose,
  PanelLeftOpen,
  Rows2,
  Shuffle,
  Tag,
} from "lucide-react";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { useStore } from "zustand";

import { Button } from "~/components/ui/button";
import { Tabs, TabsContent } from "~/components/ui/tabs";
import { InlineErrorBanner, StateView } from "~/components/workbench";
import { copyPlainText } from "~/lib/clipboard";
import { describeError } from "~/lib/errors";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import type { AuthorBio, PoemDetail as PoemDetailModel } from "~/types";

import { usePoetryReadingPosition } from "../hooks/use-poetry-reading-position";
import { usePoetrySpeech } from "../hooks/use-poetry-speech";
import { usePoetrySpeechFollow } from "../hooks/use-poetry-speech-follow";
import { poetryReadingSession } from "../reading-session";
import {
  type PoetryReadingView,
  resolvePoetryReadingView,
} from "../reading-view";
import { createSpeechDocument } from "../speech-document";
import { usePoetryStore } from "../store/poetry-store";
import {
  AuthorBioSheet,
  CollapsibleStrains,
  PoemAnnotationContent,
} from "./PoemAnnotations";
import PoetrySpeech from "./PoetrySpeech";
import PoetryTranslationSection from "./PoetryTranslationSection";
import ReadingControlsMobile from "./ReadingControls.mobile";
import ReadingModeTabs from "./ReadingModeTabs";
import ReadingSettingsPopover from "./ReadingSettingsPopover";

interface PoemDetailViewProps {
  settingsInHeader?: boolean;
  detail: PoemDetailModel | null;
  loading: boolean;
  fontSize: number;
  lineHeight: number;
  onFontSizeChange: (size: number) => void;
  onLineHeightChange: (height: number) => void;
  onRandom?: () => void;
  onPrev?: (() => void) | null;
  onNext?: (() => void) | null;
  onBrowseAuthor?: (author: string) => void;
  sidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
  view?: PoetryReadingView;
  onViewChange?: (view: PoetryReadingView) => void;
  returnQuery?: string;
  returnPage?: "library" | "detail";
}

function formatPoemForCopy(detail: PoemDetailModel): string {
  const byline = [detail.dynasty ? `[${detail.dynasty}]` : "", detail.author]
    .filter(Boolean)
    .join(" ");
  return [detail.title, byline, "", ...detail.body].join("\n").trim();
}

export default function PoemDetail({
  detail,
  loading,
  settingsInHeader = false,
  fontSize,
  lineHeight,
  onFontSizeChange,
  onLineHeightChange,
  onRandom,
  onPrev,
  onNext,
  onBrowseAuthor,
  sidebarCollapsed = false,
  onToggleSidebar,
  view: controlledView,
  onViewChange,
  returnQuery,
  returnPage,
}: PoemDetailViewProps) {
  const { t } = useLingui();
  const narrow = !useDesktopLayout();
  const originalLabelId = useId();
  const preferredView = usePoetryStore((state) => state.readingView);
  const preferredReference = usePoetryStore((state) => state.referenceView);
  const readingLayout = usePoetryStore((state) => state.readingLayout);
  const setPreferredView = usePoetryStore((state) => state.setReadingView);
  const setReadingLayout = usePoetryStore((state) => state.setReadingLayout);
  const savedView = useStore(
    poetryReadingSession,
    (state) => state.entries.find((entry) => entry.uid === detail?.uid)?.view,
  );
  const savedReference = useStore(
    poetryReadingSession,
    (state) =>
      state.entries.find((entry) => entry.uid === detail?.uid)?.referenceView,
  );
  const strainsOpen = useStore(
    poetryReadingSession,
    (state) =>
      state.entries.find((entry) => entry.uid === detail?.uid)?.strainsOpen ??
      false,
  );
  const view = controlledView ?? savedView ?? preferredView;
  const referenceView =
    view === "original" ? (savedReference ?? preferredReference) : view;
  const activeView = narrow ? view : referenceView;
  const splitMode = !narrow && readingLayout === "split";
  const [translationReadyUid, setTranslationReadyUid] = useState<string>();
  const [bio, setBio] = useState<AuthorBio | null>(null);
  const [speechSettingsOpen, setSpeechSettingsOpen] = useState(false);
  const [copiedUid, setCopiedUid] = useState<string | null>(null);
  const readingRoot = useRef<HTMLElement>(null);
  const outerViewport = useRef<HTMLDivElement>(null);
  const originalViewport = useRef<HTMLDivElement>(null);
  const activeScrollViewport = splitMode ? originalViewport : outerViewport;
  const capturePosition = usePoetryReadingPosition({
    uid: loading ? undefined : detail?.uid,
    positionKey: narrow ? `mobile-${view}` : `desktop-${referenceView}`,
    ready:
      !loading &&
      !!detail &&
      (activeView !== "translation" || translationReadyUid === detail.uid),
    viewport: outerViewport,
  });
  const speechText = createSpeechDocument(loading ? null : detail);
  const speech = usePoetrySpeech(loading ? null : (detail?.uid ?? null));
  usePoetrySpeechFollow(
    readingRoot,
    activeScrollViewport,
    speechText,
    speech.snapshot,
    speechSettingsOpen || Boolean(bio) || (narrow && view !== "original"),
  );
  const [prevUid, setPrevUid] = useState(detail?.uid);
  if (prevUid !== detail?.uid) {
    setPrevUid(detail?.uid);
    setBio(null);
    setSpeechSettingsOpen(false);
    setCopiedUid(null);
  }

  if (loading)
    return (
      <StateView
        kind="loading"
        className="h-full"
        title={<Trans>加载中…</Trans>}
      />
    );
  if (!detail)
    return (
      <StateView
        kind="empty"
        className="h-full"
        icon={<BookOpen className="size-4" />}
        title={<Trans>尚未选择作品</Trans>}
        description={
          <Trans comment="诗词详情页未选中作品时的引导，列表在左侧">
            从左侧选择
          </Trans>
        }
        action={
          onRandom ? (
            <Button variant="soft" size="sm" onClick={onRandom}>
              <Shuffle data-icon="inline-start" />
              <Trans>随机</Trans>
            </Button>
          ) : undefined
        }
      />
    );

  const settings = {
    fontSize,
    lineHeight,
    onFontSizeChange,
    onLineHeightChange,
  };
  const annotation = detail.annotation;
  const provenance = [detail.collectionName, detail.chapter]
    .filter(Boolean)
    .join(" · ");
  const copied = copiedUid === detail.uid;

  async function handleCopy() {
    if (!detail) return;
    try {
      await copyPlainText(formatPoemForCopy(detail));
      setCopiedUid(detail.uid);
      toast.success(t`已复制`);
    } catch (error) {
      toast.error(t`复制失败`, {
        description: describeError(error, t),
      });
    }
  }

  return (
    <Tabs
      value={activeView}
      onValueChange={(value) => {
        const nextView = resolvePoetryReadingView(value);
        if (!nextView) return;
        capturePosition();
        poetryReadingSession.getState().update(detail.uid, {
          view: nextView,
          referenceView: nextView === "original" ? referenceView : nextView,
        });
        setPreferredView(nextView);
        onViewChange?.(nextView);
      }}
      className="flex h-full min-h-0 flex-col gap-0"
    >
      {narrow ? (
        <ReadingControlsMobile
          settings={settings}
          settingsInHeader={settingsInHeader}
        />
      ) : (
        <div className="workbench-pane border-border/80 bg-background flex h-11 shrink-0 items-center justify-between gap-3 border-b px-4">
          <div className="flex min-w-0 items-center gap-2">
            {onToggleSidebar ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={sidebarCollapsed ? t`展开侧栏` : t`收起侧栏`}
                title={sidebarCollapsed ? t`展开侧栏` : t`收起侧栏`}
                onClick={onToggleSidebar}
              >
                {sidebarCollapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
              </Button>
            ) : null}
            <span
              id={originalLabelId}
              className="text-muted-foreground min-w-0 truncate text-xs font-medium"
              title={provenance || undefined}
            >
              {provenance || <Trans>原文</Trans>}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <PoetrySpeech
              key={detail.uid}
              speech={speech}
              text={speechText}
              onSettingsOpenChange={setSpeechSettingsOpen}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t`复制`}
              title={t`复制`}
              onClick={() => void handleCopy()}
            >
              {copied ? <Check className="text-primary" /> : <Copy />}
            </Button>
            <Button
              type="button"
              variant={splitMode ? "soft" : "ghost"}
              size="icon-sm"
              aria-label={splitMode ? t`切换为通读布局` : t`切换为对照布局`}
              title={splitMode ? t`切换为通读布局` : t`切换为对照布局`}
              onClick={() => setReadingLayout(splitMode ? "stacked" : "split")}
            >
              {splitMode ? <Columns2 /> : <Rows2 />}
            </Button>
            {!settingsInHeader ? (
              <ReadingSettingsPopover
                {...settings}
                readingLayout={readingLayout}
                onReadingLayoutChange={setReadingLayout}
              />
            ) : null}
          </div>
        </div>
      )}

      {/* 朗读错误独立呈现在单行工具条之下，不撑破 h-11 顶栏并保留 role="alert"。 */}
      {!narrow && speech.error && !speechSettingsOpen ? (
        <div className="border-border/75 shrink-0 border-b px-4 py-2">
          <InlineErrorBanner
            action={
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={speech.busy}
                onClick={() => void speech.refresh()}
              >
                <Trans>重试</Trans>
              </Button>
            }
          >
            {describeError(speech.error, t)}
          </InlineErrorBanner>
        </div>
      ) : null}

      {/* 单一 React 元素树在「左右独立滚动对照」与「上下通读」间无缝切换，绝不卸载译文与编辑草稿。 */}
      <div
        ref={outerViewport}
        className={cn(
          "relative min-h-0 flex-1",
          splitMode
            ? "grid grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] overflow-hidden"
            : "app-scroll-safe-end overflow-y-auto px-4 md:px-8",
        )}
      >
        <TabsContent
          value="original"
          forceMount
          hidden={narrow && view !== "original"}
          {...(!narrow && {
            role: "region",
            "aria-labelledby": originalLabelId,
            tabIndex: undefined,
          })}
          className={cn(
            "m-0 outline-none",
            splitMode
              ? "app-scroll-safe-end min-h-0 overflow-y-auto px-6 py-7 lg:px-10 lg:py-9"
              : "mx-auto w-full max-w-prose pt-4 pb-6 md:pt-7 md:pb-8",
          )}
        >
          <div
            ref={originalViewport}
            className={cn(splitMode && "mx-auto w-full max-w-prose")}
          >
            <article ref={readingRoot} className="flex flex-col gap-5">
              {narrow ? (
                <div className="flex w-full items-center justify-between gap-2 font-sans">
                  <span
                    id={originalLabelId}
                    className="text-muted-foreground min-w-0 truncate text-xs"
                  >
                    {provenance || <Trans>原文</Trans>}
                  </span>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <PoetrySpeech
                      key={detail.uid}
                      speech={speech}
                      text={speechText}
                      onSettingsOpenChange={setSpeechSettingsOpen}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t`复制`}
                      title={t`复制`}
                      onClick={() => void handleCopy()}
                    >
                      {copied ? <Check className="text-primary" /> : <Copy />}
                    </Button>
                  </div>
                </div>
              ) : null}

              {narrow && speech.error && !speechSettingsOpen ? (
                <InlineErrorBanner
                  action={
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      disabled={speech.busy}
                      onClick={() => void speech.refresh()}
                    >
                      <Trans>重试</Trans>
                    </Button>
                  }
                >
                  {describeError(speech.error, t)}
                </InlineErrorBanner>
              ) : null}

              <header className="font-poetry flex flex-col items-center gap-2.5 text-center">
                <h2
                  data-poetry-speech="title"
                  className="text-2xl leading-snug font-semibold tracking-[0.06em] wrap-break-word md:text-[26px]"
                >
                  {detail.title}
                </h2>
                <div className="text-muted-foreground flex flex-wrap items-center justify-center gap-x-2 gap-y-1.5 text-sm">
                  {detail.dynasty ? (
                    <span
                      data-poetry-speech="dynasty"
                      className="border-primary/25 bg-primary/6 text-primary/90 rounded border px-1.5 py-0.5 font-sans text-[11px] leading-none font-medium"
                    >
                      {detail.dynasty}
                    </span>
                  ) : null}
                  {detail.authorBio?.desc ? (
                    <button
                      data-poetry-speech="author"
                      type="button"
                      className="decoration-border hover:text-foreground hover:decoration-foreground cursor-pointer underline decoration-dashed underline-offset-4 transition-colors"
                      onClick={() => setBio(detail.authorBio ?? null)}
                    >
                      {detail.author}
                    </button>
                  ) : onBrowseAuthor && detail.author ? (
                    <button
                      data-poetry-speech="author"
                      type="button"
                      className="decoration-border hover:text-foreground hover:decoration-foreground cursor-pointer underline decoration-dashed underline-offset-4 transition-colors"
                      onClick={() => onBrowseAuthor(detail.author)}
                    >
                      {detail.author}
                    </button>
                  ) : (
                    <span data-poetry-speech="author">{detail.author}</span>
                  )}
                  {detail.rhythmic ? (
                    <span className="bg-muted/75 text-muted-foreground inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-sans text-xs">
                      <Tag className="size-3 opacity-75" aria-hidden />
                      {detail.rhythmic}
                    </span>
                  ) : null}
                  {annotation?.hasAudio ? (
                    <span className="bg-muted/75 text-muted-foreground inline-flex items-center rounded-md px-2 py-0.5 font-sans text-xs">
                      <Trans>有朗诵</Trans>
                    </span>
                  ) : null}
                </div>
                <span
                  aria-hidden
                  className="bg-border/90 mt-2 block h-px w-10"
                />
              </header>

              <div
                className="font-poetry flex flex-col gap-3.5 py-1 text-center wrap-break-word"
                style={{ fontSize: `${fontSize / 16}rem`, lineHeight }}
              >
                {detail.body.map((paragraph, index) => (
                  <p key={index} data-poetry-speech={`body-${index}`}>
                    {paragraph}
                  </p>
                ))}
              </div>

              <CollapsibleStrains
                strains={detail.strains}
                open={strainsOpen}
                onOpenChange={(open) =>
                  poetryReadingSession
                    .getState()
                    .update(detail.uid, { strainsOpen: open })
                }
              />

              {onPrev || onNext || onRandom ? (
                <footer className="border-border/60 mt-4 flex items-center justify-center gap-2 border-t pt-4 font-sans">
                  {onPrev !== undefined ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size={narrow ? "icon-sm" : "xs"}
                      aria-label={
                        narrow
                          ? t({ message: "上一首", context: "poetry" })
                          : undefined
                      }
                      title={
                        narrow
                          ? t({ message: "上一首", context: "poetry" })
                          : undefined
                      }
                      disabled={!onPrev}
                      onClick={() => onPrev?.()}
                    >
                      <ChevronLeft
                        data-icon={narrow ? undefined : "inline-start"}
                        aria-hidden
                      />
                      {narrow ? null : <Trans context="poetry">上一首</Trans>}
                    </Button>
                  ) : null}
                  {onRandom ? (
                    <Button
                      type="button"
                      variant="soft"
                      size={narrow ? "icon-sm" : "xs"}
                      aria-label={narrow ? t`随机` : undefined}
                      title={narrow ? t`随机` : undefined}
                      onClick={onRandom}
                    >
                      <Shuffle
                        data-icon={narrow ? undefined : "inline-start"}
                        aria-hidden
                      />
                      {narrow ? null : <Trans>随机</Trans>}
                    </Button>
                  ) : null}
                  {onNext !== undefined ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size={narrow ? "icon-sm" : "xs"}
                      aria-label={
                        narrow
                          ? t({ message: "下一首", context: "poetry" })
                          : undefined
                      }
                      title={
                        narrow
                          ? t({ message: "下一首", context: "poetry" })
                          : undefined
                      }
                      disabled={!onNext}
                      onClick={() => onNext?.()}
                    >
                      {narrow ? null : <Trans context="poetry">下一首</Trans>}
                      <ChevronRight
                        data-icon={narrow ? undefined : "inline-end"}
                        aria-hidden
                      />
                    </Button>
                  ) : null}
                </footer>
              ) : null}
            </article>
          </div>
        </TabsContent>

        <div
          hidden={narrow && activeView === "original"}
          className={cn(
            splitMode
              ? "workbench-pane border-border/75 bg-canvas/35 flex min-h-0 flex-col overflow-hidden border-l"
              : "mx-auto w-full max-w-prose pb-10",
          )}
        >
          {!narrow ? (
            <div
              className={cn(
                "border-border/75 shrink-0 border-b",
                splitMode ? "flex h-10 items-center px-4" : "mb-4 pt-2",
              )}
            >
              <ReadingModeTabs desktop />
            </div>
          ) : null}

          <div
            className={cn(
              splitMode
                ? "app-scroll-safe-end min-h-0 flex-1 overflow-y-auto px-5 py-5"
                : "py-1",
            )}
          >
            <TabsContent
              value="annotations"
              forceMount
              hidden={activeView !== "annotations"}
              className="m-0 outline-none"
            >
              <PoemAnnotationContent
                remark={annotation?.remark ?? ""}
                appreciation={annotation?.appreciation ?? ""}
                notes={detail.notes}
              />
            </TabsContent>
            {/* 三个面板保持挂载；切换只改变可见性，保留翻译订阅与编辑草稿。 */}
            <TabsContent
              value="translation"
              forceMount
              hidden={activeView !== "translation"}
              className="m-0 outline-none"
            >
              <PoetryTranslationSection
                key={detail.uid}
                uid={detail.uid}
                {...settings}
                referenceTranslation={annotation?.translation}
                returnQuery={returnQuery}
                returnPage={returnPage}
                onReady={setTranslationReadyUid}
              />
            </TabsContent>
          </div>
        </div>
      </div>

      <AuthorBioSheet
        bio={bio}
        onClose={() => setBio(null)}
        onBrowseAuthor={onBrowseAuthor}
      />
    </Tabs>
  );
}
