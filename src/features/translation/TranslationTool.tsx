import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { isTauri } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  ArrowLeftRight,
  Eraser,
  ExternalLink,
  Languages,
  LoaderCircle,
  Settings,
  Square,
  TriangleAlert,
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
import { ToolPageHeader } from "~/components/ToolPageHeader";
import { Button } from "~/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { useTranslationSelection } from "~/features/translation/selection/integration";
import { describeError, toIpcError } from "~/lib/errors";
import { triggerHaptic } from "~/lib/haptics";
import { isMacosPlatform, isMobilePlatform } from "~/lib/platform";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { type Language, languages } from "./languages";
import { ModelManager } from "./ModelManager";
import { TranslationCanvasMobile } from "./TranslationCanvas.mobile";
import { TranslationHistory } from "./TranslationHistory";
import { useTranslation } from "./use-translation";

function isLanguage(value: string): value is Language {
  return languages.some((item) => item.value === value);
}

/**
 * 翻译（全画布无缝双栏工作台）：
 * 与加解密、格式化保持同一冷静工程风——唯一顶栏承载模型/历史/设置入口，
 * 下方满高双栏就近承接语言选择、互换、快捷键翻译（⌘/Ctrl+Enter）与流式译文复制。
 */
export default function TranslationTool({
  modelManagerOpen = false,
  setModelManagerOpen,
}: {
  modelManagerOpen?: boolean;
  setModelManagerOpen: (open: boolean) => void;
}) {
  const { i18n, t } = useLingui();
  const desktop = useDesktopLayout();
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
  const sourceLabel = languages.find(
    (language) => language.value === sourceLanguage,
  )?.label;
  const targetLabel = languages.find(
    (language) => language.value === targetLanguage,
  )?.label;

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

  return (
    <main
      data-bottom-inset="scroll"
      className="ui-density-adaptive bg-background text-foreground flex h-full min-h-0 flex-col overflow-hidden"
    >
      <ToolPageHeader
        title={<Trans>翻译</Trans>}
        trailing={
          <div className="flex items-center gap-1">
            <TranslationHistory
              onUseEntry={(entry) => {
                controller.clear();
                setInput(entry.original);
                if (isLanguage(entry.sourceLanguage)) {
                  setSourceLanguage(entry.sourceLanguage);
                }
                if (isLanguage(entry.targetLanguage)) {
                  setTargetLanguage(entry.targetLanguage);
                }
              }}
            />
            <ModelManager
              controller={controller}
              open={modelManagerOpen}
              onOpenChange={setModelManagerOpen}
            />
            <Button variant="ghost" size="icon-sm" asChild>
              <Link
                to="/settings"
                search={{ panel: "translation" }}
                aria-label={t`翻译设置`}
                title={t`翻译设置`}
              >
                <Settings />
              </Link>
            </Button>
          </div>
        }
      >
        {snapshot && !model?.installed ? (
          <button
            type="button"
            onClick={() => setModelManagerOpen(true)}
            className="bg-warning/12 text-warning hover:bg-warning/20 ml-1 hidden h-6 shrink-0 cursor-pointer items-center gap-1 rounded-md px-2 text-[11px] font-medium transition-colors md:inline-flex"
          >
            <TriangleAlert aria-hidden className="size-3 shrink-0" />
            <Trans>未配置模型</Trans>
          </button>
        ) : null}
      </ToolPageHeader>

      {/* 桌面端满高双栏；移动端统一语言栏 + 自适应上下流（软键盘友好） */}
      {desktop ? (
        <div className="grid min-h-0 flex-1 grid-cols-2 grid-rows-1">
          {/* 左栏：源语言与输入 */}
          <section className="border-border/80 flex min-h-0 min-w-0 flex-col border-r">
            <div className="border-border/70 flex h-11 shrink-0 items-center justify-between gap-2 border-b px-4">
              <div className="flex min-w-0 items-center gap-1.5">
                <Select
                  disabled={running}
                  value={sourceLanguage}
                  onValueChange={(value) =>
                    setSourceLanguage(value as Language)
                  }
                >
                  <SelectTrigger
                    size="sm"
                    className="h-7.5 w-auto max-w-48 min-w-0 text-xs"
                    aria-label={t`选择源语言`}
                  >
                    <SelectValue>
                      {i18n._(sourceLabel ?? languages[0].label)}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {languages.map((language) => (
                        <SelectItem key={language.value} value={language.value}>
                          {i18n._(language.label)}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>

                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={t`互换语言`}
                  title={t`互换语言`}
                  onClick={swapLanguages}
                  disabled={
                    running ||
                    sourceLanguage === "auto" ||
                    targetLanguage === "auto"
                  }
                >
                  <ArrowLeftRight />
                </Button>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {input ? (
                  <>
                    <span className="text-muted-foreground font-mono text-[11px] tabular-nums">
                      <Plural
                        value={input.length}
                        one="# 个字符"
                        other="# 个字符"
                        comment="翻译输入文本的字符数"
                      />
                    </span>
                    <Button
                      variant="ghost"
                      size="icon-xs"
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

            <textarea
              id="translation-input"
              data-slot="textarea"
              value={input}
              onChange={(event) => handleInputChange(event.target.value)}
              onPaste={handlePaste}
              onKeyDown={handleKeyDown}
              placeholder={t`输入要翻译的文本`}
              aria-label={t`翻译输入`}
              className="placeholder:text-muted-foreground/55 app-scroll-safe-end min-h-0 flex-1 resize-none bg-transparent p-4 text-[15px] leading-relaxed outline-none"
            />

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
                    variant="soft"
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
          </section>

          {/* 右栏：目标语言与流式译文 */}
          <section className="workbench-pane bg-canvas/40 flex min-h-0 min-w-0 flex-col">
            <div className="border-border/70 flex h-11 shrink-0 items-center justify-between gap-2 border-b px-4">
              <div className="flex min-w-0 items-center gap-2">
                <Select
                  disabled={running}
                  value={targetLanguage}
                  onValueChange={(value) =>
                    setTargetLanguage(value as Language)
                  }
                >
                  <SelectTrigger
                    size="sm"
                    className="h-7.5 w-auto max-w-48 min-w-0 text-xs"
                    aria-label={t`选择目标语言`}
                  >
                    <SelectValue>
                      {i18n._(targetLabel ?? languages[1].label)}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {languages.map((language) => (
                        <SelectItem key={language.value} value={language.value}>
                          {i18n._(language.label)}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>

                {stale ? (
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
                {output ? (
                  <span className="text-muted-foreground font-mono text-[11px] tabular-nums">
                    <Plural
                      value={output.length}
                      one="# 个字符"
                      other="# 个字符"
                      comment="翻译结果文本的字符数"
                    />
                  </span>
                ) : null}
                <CopyButton
                  variant="soft"
                  size="xs"
                  value={output}
                  disabled={!output}
                  showLabel
                  label={t`复制结果`}
                  onError={(error) => toast.error(describeError(error, t))}
                />
              </div>
            </div>

            <div className="relative flex min-h-0 flex-1 flex-col">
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
                  value={output}
                  readOnly
                  placeholder={t`译文将显示在这里`}
                  aria-label={t`翻译输出`}
                  className="placeholder:text-muted-foreground/70 app-scroll-safe-end min-h-0 flex-1 resize-none bg-transparent p-4 text-[15px] leading-relaxed outline-none"
                />
              )}
            </div>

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
          </section>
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
}
