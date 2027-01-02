import { Plural, Trans } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import {
  BookOpen,
  CalendarDays,
  ChevronRight,
  Shuffle,
  SlidersHorizontal,
} from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { StateView } from "~/components/workbench";
import { MaterialScrollEdges } from "~/components/workbench/MaterialScrollEdges";
import { useMaterialScroll } from "~/components/workbench/use-material-scroll";
import type { PoemDetail, PoetryCollectionStatus } from "~/types";

import { usePoetryLiquid } from "../poetry-material";
import { usePoetryStore } from "../store/poetry-store";

interface LibraryWelcomePaneProps {
  manageLink: ReactNode;
  daily: PoemDetail | null;
  collections: PoetryCollectionStatus[];
  onSelectPoem: (uid: string) => void;
  onSelectCollection: (id: string) => void;
  onRandom: () => void;
}

/**
 * 桌面端未选中具体作品时的「书斋扉页」：
 * 以每日一诗笺纸与已装典籍书架取代空洞的占位图，打开即入诗境。
 */
export default function LibraryWelcomePane({
  manageLink,
  daily,
  collections,
  onSelectPoem,
  onSelectCollection,
  onRandom,
}: LibraryWelcomePaneProps) {
  const installed = collections.filter((item) => item.installed);
  const count = installed.reduce((sum, item) => sum + item.poemCount, 0);

  const liquid = usePoetryLiquid();
  const fontSize = usePoetryStore((s) => s.fontSize);
  const lineHeight = usePoetryStore((s) => s.lineHeight);
  const { ref } = useMaterialScroll(liquid, {
    namespace: "poetry-daily",
    shellSelector: "[data-poetry-daily]",
    scrollerSelector: "article",
    topSelector: "[data-window-toolbar]",
  });
  if (liquid)
    return (
      <div
        ref={ref}
        data-poetry-daily=""
        className="relative flex h-full min-w-0 flex-col"
      >
        <div
          data-window-toolbar=""
          data-liquid-toolbar=""
          data-tauri-drag-region="deep"
          className="relative z-2 flex shrink-0 flex-wrap items-center gap-2 px-4"
        >
          {daily ? (
            <span className="text-muted-foreground flex items-center gap-2 text-sm">
              <CalendarDays className="size-4" aria-hidden />
              <Trans>每日一诗</Trans>
            </span>
          ) : null}
          <div className="ml-auto flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={onRandom}>
              <Shuffle data-icon="inline-start" />
              <Trans>随机</Trans>
            </Button>
            {manageLink}
          </div>
        </div>
        <article className="app-scroll-safe-end flex min-h-0 flex-1 flex-col overflow-y-auto px-4 text-center">
          {daily ? (
            <div className="mx-auto my-auto flex w-full max-w-prose flex-col items-center gap-7 py-8">
              <header className="font-poetry flex flex-col gap-3">
                <h2 className="text-3xl leading-snug font-semibold tracking-wider text-balance wrap-anywhere">
                  {daily.title}
                </h2>
                <p className="text-muted-foreground text-base">
                  {[daily.dynasty, daily.author, daily.rhythmic]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </header>
              <div
                className="font-poetry flex flex-col gap-3 wrap-anywhere"
                style={{ fontSize: `${fontSize / 16}rem`, lineHeight }}
              >
                {daily.body.map((line, i) => (
                  <p key={i}>{line}</p>
                ))}
              </div>
              <div className="flex flex-col items-center gap-4">
                {daily.collectionName ? (
                  <p className="text-muted-foreground text-xs">
                    {[daily.collectionName, daily.chapter]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                ) : null}
                <Button variant="soft" onClick={() => onSelectPoem(daily.uid)}>
                  <BookOpen data-icon="inline-start" />
                  <Trans>进入阅读</Trans>
                </Button>
              </div>
            </div>
          ) : (
            <div className="mx-auto my-auto flex w-full max-w-sm flex-col gap-2 py-4">
              {installed.map((item) => (
                <Button
                  key={item.id}
                  variant="outline"
                  onClick={() => onSelectCollection(item.id)}
                >
                  {item.name}
                </Button>
              ))}
            </div>
          )}
        </article>
        <MaterialScrollEdges namespace="poetry-daily" />
      </div>
    );
  if (!daily && installed.length === 0) {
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
          <Button variant="soft" size="sm" onClick={onRandom}>
            <Shuffle data-icon="inline-start" />
            <Trans>随机</Trans>
          </Button>
        }
      />
    );
  }

  const previewLines = daily ? daily.body.slice(0, 4) : [];
  const hasMoreLines = daily ? daily.body.length > 4 : false;

  return (
    <div className="app-scroll-safe-end flex h-full min-h-0 flex-1 overflow-y-auto px-6 py-8 lg:px-10 lg:py-10">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-8">
        {daily ? (
          <section className="border-border/80 bg-surface/80 relative overflow-hidden rounded-xl border px-6 py-7 md:px-10 md:py-9">
            <div className="text-muted-foreground flex items-center justify-between gap-3 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <CalendarDays className="text-primary size-3.5" aria-hidden />
                <Trans>每日一诗</Trans>
              </span>
              {daily.collectionName ? (
                <span className="truncate opacity-80">
                  {daily.collectionName}
                </span>
              ) : null}
            </div>

            <div className="font-poetry mt-6 flex flex-col items-center text-center">
              <h2 className="text-2xl leading-snug font-semibold tracking-[0.06em] wrap-break-word">
                {daily.title}
              </h2>
              <div className="text-muted-foreground mt-2 flex flex-wrap items-center justify-center gap-1.5 font-sans text-xs">
                {daily.dynasty ? (
                  <span className="border-primary/25 bg-primary/6 text-primary/90 rounded border px-1.5 py-0.5 text-[11px] font-medium">
                    {daily.dynasty}
                  </span>
                ) : null}
                <span className="font-poetry text-sm">{daily.author}</span>
                {daily.rhythmic ? (
                  <span className="text-muted-foreground/80">
                    · {daily.rhythmic}
                  </span>
                ) : null}
              </div>

              <span aria-hidden className="bg-border/90 my-5 block h-px w-10" />

              <div className="flex flex-col gap-2.5 text-lg leading-8">
                {previewLines.map((line, index) => (
                  <p key={index} className="wrap-break-word">
                    {line}
                  </p>
                ))}
                {hasMoreLines ? (
                  <p className="text-muted-foreground/70 text-sm">……</p>
                ) : null}
              </div>
            </div>

            <div className="mt-7 flex flex-wrap items-center justify-center gap-2">
              <Button
                variant="soft"
                size="sm"
                onClick={() => onSelectPoem(daily.uid)}
              >
                <BookOpen data-icon="inline-start" />
                <Trans>品读全文</Trans>
              </Button>
              <Button variant="outline" size="sm" onClick={onRandom}>
                <Shuffle data-icon="inline-start" />
                <Trans>随机</Trans>
              </Button>
            </div>
          </section>
        ) : null}

        {installed.length > 0 ? (
          <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <div className="flex items-baseline gap-2">
                <h3 className="text-muted-foreground text-xs font-medium">
                  <Trans>已安装</Trans>
                </h3>
                <span className="text-muted-foreground/75 font-mono text-[11px] tabular-nums">
                  <Plural value={count} one="# 篇" other="# 篇" />
                </span>
              </div>
              <Button variant="ghost" size="xs" asChild>
                <Link to="/library/manage">
                  <SlidersHorizontal data-icon="inline-start" />
                  <Trans>数据管理</Trans>
                </Link>
              </Button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-3">
              {installed.map((collection) => {
                const count = collection.poemCount;
                return (
                  <button
                    key={collection.id}
                    type="button"
                    onClick={() => onSelectCollection(collection.id)}
                    className="group border-border/75 bg-surface/60 hover:border-border hover:bg-accent/45 flex min-w-0 cursor-pointer flex-col gap-1 rounded-lg border px-3.5 py-3 text-left transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate text-sm font-medium">
                        {collection.name}
                      </span>
                      <ChevronRight
                        aria-hidden
                        className="text-muted-foreground/50 group-hover:text-foreground size-3.5 shrink-0 transition-transform group-hover:translate-x-0.5 motion-reduce:transform-none motion-reduce:transition-none"
                      />
                    </div>
                    <span className="text-muted-foreground truncate text-xs tabular-nums">
                      {collection.dynasty ? `${collection.dynasty} · ` : ""}
                      <Plural value={count} one="# 篇" other="# 篇" />
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}
