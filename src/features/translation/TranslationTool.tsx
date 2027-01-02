import "./translation-material.css";

import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { isTauri } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  Eraser,
  ExternalLink,
  Languages,
  LoaderCircle,
  Square,
} from "lucide-react";
import {
  type ClipboardEvent,
  type KeyboardEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";

import { CopyButton } from "~/components/CopyButton";
import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { Button } from "~/components/ui/button";
import { SurfacePanel } from "~/components/workbench";
import { withLiquidPage } from "~/components/workbench/LiquidPageScope";
import { MaterialPaintBoundary } from "~/components/workbench/MaterialPaintBoundary";
import { useTranslationSelection } from "~/features/translation/selection/integration";
import { describeError, toIpcError } from "~/lib/errors";
import { triggerHaptic } from "~/lib/haptics";
import {
  isDesktopPlatform,
  isMacosPlatform,
  isMobilePlatform,
} from "~/lib/platform";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { type Language, languages } from "./languages";
import { TranslationCanvasMobile } from "./TranslationCanvas.mobile";
import {
  LanguageSelect,
  RetranslateButton,
  SwapLanguages,
  TranslationToolbar,
} from "./TranslationToolbar";
import { useTranslation } from "./use-translation";

function isLanguage(value: string): value is Language {
  return languages.some((item) => item.value === value);
}

/** 工作区复用同一份输入、结果和翻译控制器，材质切换只调整控件及内容表面。 */
function TranslationTool({
  modelManagerOpen = false,
  setModelManagerOpen,
}: {
  modelManagerOpen?: boolean;
  setModelManagerOpen: (open: boolean) => void;
}) {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const liquid = useLiquidMaterialEffects() && desktop && isDesktopPlatform();
  const [sourceLanguage, setSourceLanguage] = useState<Language>("auto");
  const [targetLanguage, setTargetLanguage] = useState<Language>("auto");
  const [input, setInput] = useState("");
  const controller = useTranslation();
  const { output, snapshot, busy, running, stopping, error } = controller;
  const macos = isMacosPlatform();

  useTranslationSelection((text) => {
    controller.clear();
    setInput(text);
  });

  const notifiedError = useRef("");
  const model = snapshot?.models.find(
    (item) => item.id === snapshot.selectedId,
  );
  const modelName = model?.name ?? "";
  const request = {
    modelId: snapshot?.selectedId ?? "",
    text: input,
    sourceLanguage,
    targetLanguage,
  };
  const stale =
    output.length > 0 && controller.resultKey !== JSON.stringify(request);

  useEffect(() => {
    if (error == null) {
      notifiedError.current = "";
      return;
    }
    const { kind, code, message } = toIpcError(error).payload;
    // 轮询失败会重复产生相同错误，只在错误内容变化时提示一次。
    const key = `${controller.errorSource}:${kind}:${code}:${message}`;
    if (notifiedError.current === key) return;
    notifiedError.current = key;
    // 模型操作的错误留在管理面板，不与全局 toast 重复提示。
    if (controller.errorSource === "model") return;
    toast.error(describeError(error, t));
  }, [error, controller.errorSource, t]);

  function swapLanguages() {
    triggerHaptic("selection");
    setSourceLanguage(targetLanguage === "auto" ? "zh-CN" : targetLanguage);
    setTargetLanguage(sourceLanguage === "auto" ? "en" : sourceLanguage);
  }

  function handleInputChange(value: string) {
    setInput(value);
    if (!value) controller.clear();
  }

  function clearAll() {
    setInput("");
    controller.clear();
  }

  function handlePaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const pastedText = event.clipboardData.getData("text");
    if (!pastedText) return;

    event.preventDefault();
    const textarea = event.currentTarget;
    const nextInput =
      input.slice(0, textarea.selectionStart) +
      pastedText +
      input.slice(textarea.selectionEnd);
    setInput(nextInput);
    if (!busy && !running && model?.installed && nextInput.trim()) {
      void controller.run({ ...request, text: nextInput });
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.nativeEvent.isComposing || event.key === "Process") return;
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
      event.preventDefault();
      if (!busy && !running && model?.installed && input.trim()) {
        void controller.run(request);
      }
    }
  }

  const shortcut = macos ? "⌘↵" : "Ctrl+↵";

  const source = (
    <LanguageSelect
      liquid={liquid}
      value={sourceLanguage}
      onChange={setSourceLanguage}
      disabled={running}
      label={t`选择源语言`}
    />
  );
  const target = (
    <LanguageSelect
      liquid={liquid}
      value={targetLanguage}
      onChange={setTargetLanguage}
      disabled={running}
      label={t`选择目标语言`}
    />
  );
  const swap = (
    <SwapLanguages
      liquid={liquid}
      onSwap={swapLanguages}
      disabled={
        running || sourceLanguage === "auto" || targetLanguage === "auto"
      }
    />
  );
  const inputCount = input ? (
    <span className="text-muted-foreground font-mono text-[11px] tabular-nums">
      <Plural
        value={input.length}
        one="# 个字符"
        other="# 个字符"
        comment="翻译输入文本的字符数"
      />
    </span>
  ) : null;
  const outputCount = output ? (
    <span className="text-muted-foreground font-mono text-[11px] tabular-nums">
      <Plural
        value={output.length}
        one="# 个字符"
        other="# 个字符"
        comment="翻译结果文本的字符数"
      />
    </span>
  ) : null;
  const page = (
    <main
      data-translation-page={liquid ? "" : undefined}
      data-material-paint-region={liquid ? "" : undefined}
      data-bottom-inset="scroll"
      className="ui-density-adaptive bg-background text-foreground flex h-full min-h-0 flex-col overflow-hidden"
    >
      <TranslationToolbar
        liquid={liquid}
        languageBar={
          <div
            data-translation-languages=""
            className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center"
          >
            {source}
            {swap}
            {target}
          </div>
        }
        controller={controller}
        missingModel={!!snapshot && !model?.installed}
        modelManagerOpen={modelManagerOpen}
        setModelManagerOpen={setModelManagerOpen}
        onUseEntry={(entry) => {
          controller.clear();
          setInput(entry.original);
          if (isLanguage(entry.sourceLanguage))
            setSourceLanguage(entry.sourceLanguage);
          if (isLanguage(entry.targetLanguage))
            setTargetLanguage(entry.targetLanguage);
        }}
      />

      {/* 桌面端满高双栏；移动端统一语言栏 + 自适应上下流（软键盘友好） */}
      {desktop ? (
        <div
          data-material-panel={liquid ? "" : undefined}
          className="grid min-h-0 flex-1 grid-cols-2 grid-rows-1"
        >
          {/* 左栏：源语言与输入 */}
          <div
            data-translation-pane=""
            className={
              liquid
                ? "min-h-0 min-w-0"
                : "border-border/80 flex min-h-0 min-w-0 flex-col border-r"
            }
          >
            <div className="border-border/70 flex h-11 shrink-0 items-center justify-between gap-2 border-b px-4">
              <div className="flex min-w-0 items-center gap-1.5">
                {liquid ? (
                  <label
                    htmlFor="translation-input"
                    className="text-foreground text-xs font-semibold"
                  >
                    <Trans>原文</Trans>
                  </label>
                ) : (
                  <>
                    {source}
                    {swap}
                  </>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {input ? (
                  <>
                    {!liquid && inputCount}
                    <Button
                      variant={liquid ? "outline" : "ghost"}
                      size={liquid ? "icon" : "icon-xs"}
                      aria-label={t`清空`}
                      title={t`清空`}
                      disabled={running}
                      onClick={clearAll}
                    >
                      <Eraser />
                    </Button>
                  </>
                ) : null}
              </div>
            </div>

            <SurfacePanel
              variant={liquid ? "inset" : "plain"}
              className={liquid ? "min-h-0 overflow-hidden p-0" : "contents"}
            >
              <textarea
                id="translation-input"
                data-slot="textarea"
                data-variant={liquid ? "quiet" : undefined}
                value={input}
                onChange={(event) => handleInputChange(event.target.value)}
                onPaste={handlePaste}
                onKeyDown={handleKeyDown}
                placeholder={t`输入要翻译的文本`}
                aria-label={t`翻译输入`}
                className="placeholder:text-muted-foreground/55 app-scroll-safe-end min-h-0 flex-1 resize-none bg-transparent p-4 text-[15px] leading-relaxed outline-none"
              />
              {liquid && inputCount}
            </SurfacePanel>

            <div className="border-border/60 flex h-11 shrink-0 items-center justify-between gap-2 border-t px-4">
              {!isMobilePlatform() ? (
                <span className="text-muted-foreground text-[11px]">
                  <Trans>
                    按{" "}
                    <kbd className="border-border bg-muted/60 rounded border px-1 py-0.25 font-mono text-[10.5px]">
                      {shortcut}
                    </kbd>{" "}
                    立即翻译
                  </Trans>
                </span>
              ) : null}
              <div className="ml-auto flex items-center gap-1.5">
                {running ? (
                  <Button
                    key={liquid ? "stop" : undefined}
                    variant="outline"
                    size="sm"
                    disabled={stopping}
                    onClick={() => void controller.stop()}
                  >
                    {stopping ? (
                      <LoaderCircle
                        data-icon="inline-start"
                        className="motion-safe:animate-spin"
                      />
                    ) : (
                      <Square data-icon="inline-start" className="size-3" />
                    )}
                    {stopping ? <Trans>正在停止…</Trans> : <Trans>停止</Trans>}
                  </Button>
                ) : (
                  <Button
                    key={liquid ? "translate" : undefined}
                    variant={liquid ? "default" : "soft"}
                    size="sm"
                    disabled={busy || !input.trim() || !model?.installed}
                    onClick={() => void controller.run(request)}
                  >
                    <Languages data-icon="inline-start" />
                    <Trans>翻译</Trans>
                  </Button>
                )}
              </div>
            </div>
          </div>

          {/* 右栏：目标语言与流式译文 */}
          <div
            data-translation-pane=""
            className={
              liquid
                ? "min-h-0 min-w-0"
                : "workbench-pane bg-canvas/40 flex min-h-0 min-w-0 flex-col"
            }
          >
            <div className="border-border/70 flex h-11 shrink-0 items-center justify-between gap-2 border-b px-4">
              <div className="flex min-w-0 items-center gap-2">
                {liquid ? (
                  <label
                    htmlFor="translation-output"
                    className="text-foreground text-xs font-semibold"
                  >
                    <Trans>译文</Trans>
                  </label>
                ) : (
                  target
                )}
                {liquid && stale ? (
                  <RetranslateButton
                    disabled={
                      busy || running || !model?.installed || !input.trim()
                    }
                    onRun={() => void controller.run(request)}
                  />
                ) : null}
                {!liquid && stale ? (
                  <button
                    type="button"
                    disabled={
                      busy || running || !model?.installed || !input.trim()
                    }
                    onClick={() => void controller.run(request)}
                    className="bg-warning/12 text-warning hover:bg-warning/20 cursor-pointer truncate rounded px-1.5 py-0.5 text-[11px] font-medium transition-colors disabled:pointer-events-none"
                  >
                    <Trans>内容已变动，点此重译</Trans>
                  </button>
                ) : null}
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {!liquid && outputCount}
                <CopyButton
                  variant={liquid ? "outline" : "soft"}
                  size={liquid ? "sm" : "xs"}
                  preserveLabel={liquid}
                  value={output}
                  disabled={!output}
                  showLabel
                  label={t`复制`}
                  onError={(error) => toast.error(describeError(error, t))}
                />
              </div>
            </div>

            <SurfacePanel
              variant={liquid ? "inset" : "plain"}
              className={
                liquid
                  ? "min-h-0 overflow-hidden p-0"
                  : "relative flex min-h-0 flex-1 flex-col"
              }
            >
              {running && !output ? (
                <div
                  role="status"
                  className="text-muted-foreground flex flex-1 items-center justify-center gap-2 p-4 text-xs"
                >
                  <LoaderCircle className="size-4 motion-safe:animate-spin" />
                  <Trans>正在翻译…</Trans>
                </div>
              ) : (
                <textarea
                  id="translation-output"
                  data-slot="textarea"
                  data-variant={liquid ? "quiet" : undefined}
                  value={output}
                  readOnly
                  placeholder={t`译文将显示在这里`}
                  aria-label={t`翻译输出`}
                  className="placeholder:text-muted-foreground/70 app-scroll-safe-end min-h-0 flex-1 resize-none bg-transparent p-4 text-[15px] leading-relaxed outline-none"
                />
              )}
              {liquid && outputCount}
            </SurfacePanel>

            <div className="border-border/60 flex min-h-11 shrink-0 items-center justify-between gap-2 border-t px-4 text-xs">
              {model?.installed ? (
                <p className="app-description truncate">
                  <Trans comment="翻译区域下方的模型来源说明；链接文字是当前所选模型名称">
                    由{" "}
                    <a
                      href={model.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-foreground focus-visible:ring-ring inline-flex max-w-full items-center gap-1 rounded-sm underline underline-offset-4 outline-none focus-visible:ring-2"
                      onClick={(event) => {
                        if (!isTauri()) return;
                        event.preventDefault();
                        void openUrl(model.sourceUrl).catch((error) =>
                          toast.error(describeError(error, t)),
                        );
                      }}
                    >
                      {modelName}
                      <ExternalLink
                        className="size-3 shrink-0"
                        aria-hidden="true"
                      />
                    </a>{" "}
                    驱动
                  </Trans>
                </p>
              ) : snapshot ? (
                <p className="app-description truncate" role="status">
                  <Trans>未配置驱动模型，</Trans>{" "}
                  <button
                    type="button"
                    onClick={() => setModelManagerOpen(true)}
                    className="text-primary cursor-pointer font-medium underline underline-offset-4"
                  >
                    <Trans>去下载</Trans>
                  </button>
                </p>
              ) : (
                <span />
              )}
            </div>
          </div>
        </div>
      ) : (
        <TranslationCanvasMobile
          sourceLanguage={sourceLanguage}
          targetLanguage={targetLanguage}
          onSourceLanguageChange={setSourceLanguage}
          onTargetLanguageChange={setTargetLanguage}
          onSwapLanguages={swapLanguages}
          input={input}
          output={output}
          onInputChange={handleInputChange}
          onPaste={handlePaste}
          onKeyDown={handleKeyDown}
          onClear={clearAll}
          onRun={() => void controller.run(request)}
          onStop={() => void controller.stop()}
          onOpenModels={() => setModelManagerOpen(true)}
          busy={busy}
          running={running}
          stopping={stopping}
          stale={stale}
          model={model}
          snapshot={snapshot}
        />
      )}
    </main>
  );
  if (!desktop || !isDesktopPlatform()) return page;
  return (
    <MaterialPaintBoundary
      generation="translation"
      shellSelector="[data-translation-page]"
      regionSelector="[data-material-paint-region]"
    >
      {page}
    </MaterialPaintBoundary>
  );
}

export default withLiquidPage(TranslationTool);
