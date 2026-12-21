import "./selection.css";

import { Trans, useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import {
  ChevronDown,
  Download,
  Languages,
  Pin,
  SquareArrowOutUpRight,
  X,
} from "lucide-react";
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import type { SelectionCandidate, TranslationSnapshot } from "~/bindings";
import { CopyButton } from "~/components/CopyButton";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { Spinner } from "~/components/ui/spinner";
import { InlineErrorBanner } from "~/components/workbench";
import { describeError } from "~/lib/errors";
import { listenTranslationEvent, SELECTION_CHANGED } from "~/lib/events";
import { restoreStoredAppearance } from "~/lib/initial-appearance";
import { selectionAction, selectionCurrent } from "~/lib/ipc";
import { useSettingsStore } from "~/store/settings";

import { languages } from "../languages";
import { translationSnapshotQuery } from "../queries";
import { useTranslation } from "../use-translation";
import { SelectionBubble } from "./bubble/SelectionBubble";

export function SelectionPanel() {
  const { t } = useLingui();
  const [candidate, setCandidate] = useState<SelectionCandidate | null>(null);
  const [leaving, setLeaving] = useState<Pick<
    SelectionCandidate,
    "id" | "source"
  > | null>(null);
  const [target, setTarget] = useState("auto");
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    let active = true;
    let version = 0;
    let previous: SelectionCandidate | null = null;

    async function load() {
      const current = ++version;
      try {
        const next = await selectionCurrent();
        if (active && current === version) {
          // 隐藏的 WebView 可能错过存储事件，每次出现前与主窗口读取同一组外观与语言偏好。
          if (next) {
            restoreStoredAppearance();
            void useSettingsStore.persist.rehydrate();
          }
          if (next?.id !== previous?.id && !next?.pinned) setTarget("auto");
          if (next) setLeaving(null);
          else if (previous && !previous.expanded) {
            // 退场只保留图标身份，失效文字不会进入翻译或卡片。
            setLeaving({ id: previous.id, source: previous.source });
          }
          previous = next;
          setCandidate(next);
          setError(null);
        }
      } catch (e) {
        if (active && current === version) setError(e);
      }
    }

    // 先订阅再读，覆盖窗口首次加载期间发生的选区替换。
    const ready = listenTranslationEvent(SELECTION_CHANGED, () => void load());
    void ready
      .then(() => {
        if (active) void load();
      })
      .catch((e) => {
        if (active) setError(e);
      });
    return () => {
      active = false;
      void ready.then((dispose) => dispose()).catch(() => {});
    };
  }, []);
  if (error != null) {
    return (
      <main className="border-border/80 bg-surface text-foreground rounded-xl border p-3 shadow-lg">
        <InlineErrorBanner>{describeError(error, t)}</InlineErrorBanner>
      </main>
    );
  }
  if (!candidate?.expanded) {
    const icon = candidate ?? leaving;
    return icon ? (
      <SelectionBubble
        key={icon.id}
        id={icon.id}
        source={icon.source}
        exiting={!candidate}
        onExited={(id) => setLeaving((old) => (old?.id === id ? null : old))}
      />
    ) : null;
  }
  return (
    <ResultCard
      key={candidate.id}
      candidate={candidate}
      target={target}
      setTarget={setTarget}
    />
  );
}

function ResultCard({
  candidate,
  target,
  setTarget,
}: {
  candidate: SelectionCandidate;
  target: string;
  setTarget: (target: string) => void;
}) {
  const { t, i18n } = useLingui();
  const [waitingForWorker, setWaitingForWorker] = useState(false);
  const initialRequestHandled = useRef(false);
  const [localError, setLocalError] = useState<unknown>(null);
  const [pinPending, setPinPending] = useState(false);
  const card = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState<HTMLDivElement | null>(null);
  const controller = useTranslation();
  const { snapshot, busy, running, output, error, resultKey } = controller;
  const model = snapshot?.models.find(
    (item) => item.id === snapshot.selectedId,
  );
  const client = useQueryClient();

  useLayoutEffect(() => {
    const element = card.current;
    if (!element) return;
    let previous: number | null | undefined;

    function present() {
      if (!element) return;
      const { offsetWidth, offsetHeight } = element;
      // 小图标的视口尚不能测量正文换行。先让原生窗扩宽，再按实际内容显示。
      // Portal 里的语言菜单可以比短译文高，按 trigger 底边 + sideOffset(4px) + 菜单高度 + 阴影留白扩窗。
      const menuBottom =
        menu && trigger.current
          ? trigger.current.offsetTop +
            trigger.current.offsetHeight +
            menu.scrollHeight +
            12
          : 0;
      const height =
        offsetWidth < 64 ? null : Math.ceil(Math.max(offsetHeight, menuBottom));
      if (height === previous) return;
      previous = height;
      if (height !== null) element.dataset.presenting = "true";
      void selectionAction({
        kind: "presented",
        id: candidate.id,
        expanded: true,
        height,
      }).catch(setLocalError);
    }

    const observer = new ResizeObserver(present);
    observer.observe(element);
    if (menu) observer.observe(menu);
    present();
    return () => observer.disconnect();
  }, [candidate.id, menu]);

  function run(language: string) {
    if (candidate.tooLong || !model?.installed || busy) return;
    setLocalError(null);
    void controller.run({
      selectionId: candidate.id,
      text: candidate.text,
      modelId: model.id,
      sourceLanguage: "auto",
      targetLanguage: language,
    });
  }

  const start = useEffectEvent((initial: TranslationSnapshot) => {
    if (initialRequestHandled.current) return;
    if (
      initial.task &&
      initial.task.requestId === candidate.waitingForRequestId
    ) {
      setWaitingForWorker(true);
      return;
    }
    initialRequestHandled.current = true;
    setWaitingForWorker(false);
    if (
      !initial.task &&
      initial.models.some((m) => m.id === initial.selectedId && m.installed)
    ) {
      void controller.run({
        selectionId: candidate.id,
        text: candidate.text,
        modelId: initial.selectedId,
        sourceLanguage: "auto",
        targetLanguage: target,
      });
    }
  });

  const activeRequestId = snapshot?.task?.requestId;
  useEffect(() => {
    // 点击新选区后，只等它替换掉的那笔原生任务实际退出。
    if (
      candidate.tooLong ||
      initialRequestHandled.current ||
      (waitingForWorker && activeRequestId === candidate.waitingForRequestId)
    )
      return;
    let active = true;
    void client
      .query(translationSnapshotQuery())
      .then((initial) => {
        if (active) start(initial);
      })
      .catch((error) => {
        if (active) setLocalError(error);
      });
    return () => {
      active = false;
    };
  }, [
    activeRequestId,
    candidate.tooLong,
    candidate.waitingForRequestId,
    client,
    waitingForWorker,
  ]);

  async function togglePin() {
    setPinPending(true);
    try {
      await selectionAction({
        kind: "setPinned",
        id: candidate.id,
        pinned: !candidate.pinned,
      });
    } catch (error) {
      setLocalError(error);
    } finally {
      setPinPending(false);
    }
  }

  const problem = localError ?? error;
  const openToolLabel = t({
    message: "在翻译页打开",
    comment:
      "Open the full translation tool and bring the selected text into its input.",
  });
  const pinLabel = t({
    message: "固定显示",
    comment:
      "Toggle that keeps the current translation popup above other apps.",
  });
  const unpinLabel = t({
    message: "取消固定显示",
    comment:
      "Tooltip for releasing the current translation popup so it can dismiss automatically.",
  });
  return (
    <main
      ref={card}
      data-selection-source={candidate.source}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.defaultPrevented && !menu)
          void selectionAction({ kind: "close", id: candidate.id }).catch(
            setLocalError,
          );
      }}
      className="selection-card-enter bg-surface text-foreground border-border/80 ring-foreground/6 flex max-h-[min(20rem,360px)] flex-col overflow-hidden rounded-xl border text-sm ring-1"
    >
      {/* 浮窗固定 360px 宽且只在桌面出现，恒落在 max-md 触控密度内；
          按钮按 44px 布局会把标题挤成省略号，因此这里显式使用紧凑密度。 */}
      <header
        className="border-border/80 bg-canvas/80 flex h-9 shrink-0 cursor-grab items-center gap-1.5 border-b px-3 select-none active:cursor-grabbing"
        onMouseDown={(event) => {
          if (event.button !== 0 || (event.target as Element).closest("button"))
            return;
          event.preventDefault();
          void getCurrentWebviewWindow().startDragging().catch(setLocalError);
        }}
      >
        <Languages aria-hidden className="text-primary size-3.5 shrink-0" />
        <h1 className="mr-auto min-w-0 truncate text-[13px] font-semibold">
          <Trans>划词翻译</Trans>
        </h1>
        {!candidate.tooLong && model?.installed && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                ref={trigger}
                variant="outline"
                size="xs"
                density="default"
                disabled={busy}
                aria-label={t`选择目标语言`}
                className="border-border/80 bg-muted/35 hover:bg-accent h-6 rounded-md px-2 text-xs font-normal shadow-none"
              >
                {i18n._(
                  languages.find((l) => l.value === target)?.label ??
                    languages[0].label,
                )}
                <ChevronDown aria-hidden data-icon="inline-end" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              ref={setMenu}
              adaptiveDensity={false}
              align="end"
              collisionPadding={4}
              className="min-w-28"
            >
              <DropdownMenuRadioGroup
                value={target}
                onValueChange={(value) => {
                  if (value === target || busy) return;
                  setTarget(value);
                  run(value);
                }}
              >
                {languages.map((language) => (
                  <DropdownMenuRadioItem
                    key={language.value}
                    value={language.value}
                    className="ui-touch:gap-1.5 ui-touch:py-1 ui-touch:pr-7 ui-touch:pl-2 ui-touch:text-xs py-1 pr-7 pl-2 text-xs [&_svg:not([class*='size-'])]:size-3.5"
                  >
                    {i18n._(language.label)}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        {!candidate.tooLong && (
          <CopyButton
            size="icon-xs"
            density="default"
            variant="ghost"
            value={output}
            disabled={!output || busy || running || menu !== null}
            onError={setLocalError}
          />
        )}
        {!candidate.tooLong && (
          <Button
            size="icon-xs"
            density="default"
            variant="ghost"
            aria-label={openToolLabel}
            title={openToolLabel}
            onClick={() =>
              void selectionAction({
                kind: "openTool",
                id: candidate.id,
              }).catch(setLocalError)
            }
          >
            <SquareArrowOutUpRight aria-hidden />
          </Button>
        )}
        {(!candidate.tooLong || candidate.pinned) && (
          <Button
            size="icon-xs"
            density="default"
            variant="ghost"
            aria-label={pinLabel}
            aria-pressed={candidate.pinned}
            title={candidate.pinned ? unpinLabel : pinLabel}
            className="aria-pressed:bg-accent-soft aria-pressed:text-primary"
            disabled={pinPending}
            onClick={() => void togglePin()}
          >
            <Pin aria-hidden />
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon-xs"
          density="default"
          aria-label={t`关闭`}
          title={t`关闭`}
          onClick={() =>
            void selectionAction({ kind: "close", id: candidate.id }).catch(
              setLocalError,
            )
          }
        >
          <X />
        </Button>
      </header>
      <div className="min-h-0 space-y-2.5 overflow-y-auto px-3 py-3">
        {!candidate.tooLong && (
          <blockquote className="border-primary/45 bg-canvas/65 text-muted-foreground line-clamp-3 rounded-r-md border-s-2 px-2.5 py-1.5 text-xs leading-relaxed break-words whitespace-pre-wrap">
            {candidate.text}
          </blockquote>
        )}
        {candidate.tooLong ? (
          <InlineErrorBanner>
            <Trans>选中文字过长，请缩小选区后重试。</Trans>
          </InlineErrorBanner>
        ) : output ? (
          <p className="text-[13.5px] leading-relaxed break-words whitespace-pre-wrap select-text">
            {output}
          </p>
        ) : null}
        {problem != null ? (
          <InlineErrorBanner>{describeError(problem, t)}</InlineErrorBanner>
        ) : candidate.tooLong ? null : !snapshot || (running && !output) ? (
          <p
            role="status"
            className="text-muted-foreground flex items-center gap-2 py-1 text-xs"
          >
            <Spinner className="size-3.5 shrink-0" />
            <Trans>正在准备翻译…</Trans>
          </p>
        ) : !model?.installed ? (
          <div className="border-border/80 bg-canvas/70 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-2">
            <p className="app-description">
              <Trans>请先安装离线翻译模型。</Trans>
            </p>
            <Button
              size="sm"
              density="default"
              variant="soft"
              onClick={() =>
                void selectionAction({ kind: "model", id: candidate.id }).catch(
                  setLocalError,
                )
              }
            >
              <Download aria-hidden data-icon="inline-start" />
              <Trans>去下载</Trans>
            </Button>
          </div>
        ) : !running && busy ? (
          <p
            role="status"
            className="text-muted-foreground flex items-center gap-2 py-1 text-xs"
          >
            <Spinner className="size-3.5 shrink-0" />
            <Trans>翻译引擎正在处理其他任务。</Trans>
          </p>
        ) : null}
        {!candidate.tooLong &&
          (!snapshot || model?.installed || problem != null) &&
          !running &&
          (problem != null || !resultKey) && (
            <Button
              variant="soft"
              size="sm"
              density="default"
              disabled={busy}
              onClick={() => {
                if (!snapshot) void controller.refresh();
                else run(target);
              }}
            >
              <Trans>重试</Trans>
            </Button>
          )}
      </div>
    </main>
  );
}
