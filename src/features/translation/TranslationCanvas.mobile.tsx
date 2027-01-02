import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { isTauri } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  ArrowLeftRight,
  Eraser,
  ExternalLink,
  Languages,
  LoaderCircle,
  Square,
} from "lucide-react";
import type { ClipboardEvent, KeyboardEvent } from "react";
import { toast } from "sonner";

import type { TranslationModel, TranslationSnapshot } from "~/bindings";
import { CopyButton } from "~/components/CopyButton";
import { Button } from "~/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { describeError } from "~/lib/errors";
import { triggerHaptic } from "~/lib/haptics";

import { type Language, languages } from "./languages";

export interface TranslationCanvasMobileProps {
  sourceLanguage: Language;
  targetLanguage: Language;
  onSourceLanguageChange: (language: Language) => void;
  onTargetLanguageChange: (language: Language) => void;
  onSwapLanguages: () => void;
  input: string;
  output: string;
  onInputChange: (value: string) => void;
  onPaste: (event: ClipboardEvent<HTMLTextAreaElement>) => void;
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  onClear: () => void;
  onRun: () => void;
  onStop: () => void;
  onOpenModels: () => void;
  busy: boolean;
  running: boolean;
  stopping: boolean;
  stale: boolean;
  model: TranslationModel | undefined;
  snapshot: TranslationSnapshot | null;
}

/** 移动端翻译工作区：顶部统一语言切换栏 + 软键盘友好的自适应上下流卡片。 */
export function TranslationCanvasMobile({
  sourceLanguage,
  targetLanguage,
  onSourceLanguageChange,
  onTargetLanguageChange,
  onSwapLanguages,
  input,
  output,
  onInputChange,
  onPaste,
  onKeyDown,
  onClear,
  onRun,
  onStop,
  onOpenModels,
  busy,
  running,
  stopping,
  stale,
  model,
  snapshot,
}: TranslationCanvasMobileProps) {
  const { i18n, t } = useLingui();
  const sourceLabel = languages.find(
    (language) => language.value === sourceLanguage,
  )?.label;
  const targetLabel = languages.find(
    (language) => language.value === targetLanguage,
  )?.label;
  const modelName = model?.name ?? "";

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* 移动端顶部统一语言切换栏：源语言 ⇄ 目标语言等高居中 */}
      <div
        data-liquid-toolbar=""
        className="border-border/80 bg-canvas/35 grid shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 border-b px-3 py-2"
      >
        <Select
          disabled={running}
          value={sourceLanguage}
          onValueChange={(value) => onSourceLanguageChange(value as Language)}
        >
          <SelectTrigger
            size="sm"
            className="w-full min-w-0 justify-between"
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
          size="icon-sm"
          aria-label={t`互换语言`}
          title={t`互换语言`}
          onClick={onSwapLanguages}
          disabled={
            running || sourceLanguage === "auto" || targetLanguage === "auto"
          }
        >
          <ArrowLeftRight />
        </Button>

        <Select
          disabled={running}
          value={targetLanguage}
          onValueChange={(value) => onTargetLanguageChange(value as Language)}
        >
          <SelectTrigger
            size="sm"
            className="w-full min-w-0 justify-between"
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
      </div>

      {/* 移动端上下流画布：避免 50/50 对半压扁，软键盘弹出时输入与操作区完整可用 */}
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain p-3">
        <section className="border-border/80 bg-card flex flex-col overflow-hidden rounded-xl border">
          <textarea
            id="translation-input"
            data-slot="textarea"
            value={input}
            onChange={(event) => onInputChange(event.target.value)}
            onPaste={onPaste}
            onKeyDown={onKeyDown}
            placeholder={t`输入要翻译的文本`}
            aria-label={t`翻译输入`}
            className="placeholder:text-muted-foreground/55 min-h-36 w-full resize-none bg-transparent p-3.5 text-base leading-relaxed outline-none"
          />
          <div className="border-border/60 flex items-center justify-between gap-2 border-t px-3 py-2">
            <div className="flex min-w-0 items-center gap-1.5">
              {input ? (
                <>
                  <span className="text-muted-foreground font-mono text-xs tabular-nums">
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
                    onClick={onClear}
                  >
                    <Eraser />
                  </Button>
                </>
              ) : null}
            </div>

            {running ? (
              <Button
                variant="outline"
                size="sm"
                disabled={stopping}
                onClick={onStop}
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
                onClick={() => {
                  triggerHaptic("light");
                  onRun();
                }}
              >
                <Languages data-icon="inline-start" />
                <Trans>翻译</Trans>
              </Button>
            )}
          </div>
        </section>

        <section className="border-border/80 bg-canvas/50 flex min-h-40 flex-1 flex-col overflow-hidden rounded-xl border">
          <div className="border-border/60 flex items-center justify-between gap-2 border-b px-3 py-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="text-muted-foreground truncate text-xs font-medium">
                {i18n._(targetLabel ?? languages[1].label)}
              </span>
              {stale ? (
                <button
                  type="button"
                  disabled={
                    busy || running || !model?.installed || !input.trim()
                  }
                  onClick={onRun}
                  className="bg-warning/12 text-warning hover:bg-warning/20 cursor-pointer truncate rounded-md px-2 py-1 text-xs font-medium transition-colors disabled:pointer-events-none"
                >
                  <Trans>内容已变动，点此重译</Trans>
                </button>
              ) : null}
            </div>
            <CopyButton
              variant="soft"
              size="icon-xs"
              value={output}
              disabled={!output}
              label={t`复制`}
              onError={(error) => toast.error(describeError(error, t))}
            />
          </div>

          <div className="relative flex min-h-32 flex-1 flex-col">
            {running && !output ? (
              <div
                role="status"
                className="text-muted-foreground flex flex-1 items-center justify-center gap-2 p-4 text-sm"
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
                className="placeholder:text-muted-foreground/70 min-h-32 w-full flex-1 resize-none bg-transparent p-3.5 text-base leading-relaxed outline-none"
              />
            )}
          </div>
        </section>
      </div>

      <div className="border-border/60 bg-background flex shrink-0 items-center justify-between gap-2 border-t px-3.5 pt-2.5 pb-[max(0.75rem,var(--safe-bottom,0px))] text-xs">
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
                <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
              </a>{" "}
              驱动
            </Trans>
          </p>
        ) : snapshot ? (
          <p className="app-description truncate" role="status">
            <Trans>未配置驱动模型，</Trans>{" "}
            <button
              type="button"
              onClick={onOpenModels}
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
  );
}
