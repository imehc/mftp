import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { ArrowRight, ChevronRight, CornerUpLeft, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";

import type { TranslationHistoryEntry } from "~/bindings";
import { CopyButton } from "~/components/CopyButton";
import { CollapsibleMotion } from "~/components/motion";
import { Button } from "~/components/ui/button";
import { describeError } from "~/lib/errors";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { languages } from "./languages";

export function HistoryRow({
  liquid,
  row,
  onDelete,
  onUse,
}: {
  liquid: boolean;
  row: TranslationHistoryEntry;
  onDelete: () => void;
  onUse?: () => void;
}) {
  const { t, i18n } = useLingui();
  const desktop = useDesktopLayout();
  const detailId = useId();
  const [open, setOpen] = useState(false);
  const dateFormat = new Intl.DateTimeFormat(i18n.locales ?? i18n.locale, {
    dateStyle: "short",
    timeStyle: "short",
  });
  const sourceLanguage = languages.find(
    (language) => language.value === row.sourceLanguage,
  );
  const targetLanguage = languages.find(
    (language) => language.value === row.targetLanguage,
  );
  const sourceLabel = sourceLanguage
    ? i18n._(sourceLanguage.label)
    : row.sourceLanguage;
  const targetLabel = targetLanguage
    ? i18n._(targetLanguage.label)
    : row.targetLanguage;
  const preview = row.translated || row.original;
  const showDeleteLabel = desktop && !liquid;
  const deleteLabel = t({
    comment: "打开单条翻译历史的删除确认",
    message: "删除",
  });

  return (
    <div className="relative min-w-0">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={detailId}
        onClick={() => setOpen((current) => !current)}
        className="hover:bg-muted/45 focus-visible:ring-ring flex w-full cursor-pointer items-start gap-2.5 px-3 py-2.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset"
      >
        <span className="grid min-w-0 flex-1 gap-1">
          <span className="app-description flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11px]">
            <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="inline-flex min-w-0 items-center gap-1 font-medium">
                <span className="wrap-anywhere">{sourceLabel}</span>
                <ArrowRight className="size-3 shrink-0" aria-hidden="true" />
                <span className="wrap-anywhere">{targetLabel}</span>
              </span>
              {open && row.modelId ? (
                <span className="font-mono wrap-anywhere">{row.modelId}</span>
              ) : null}
              {row.fromSelection ? (
                <span className="bg-accent-soft text-primary rounded px-1.5 py-0.25 text-[10px] font-medium">
                  <Trans comment="翻译历史来源标签，表示从系统划词入口发起">
                    划词翻译
                  </Trans>
                </span>
              ) : null}
            </span>
            <time
              dateTime={new Date(row.createdAt).toISOString()}
              className="font-mono tabular-nums"
            >
              {dateFormat.format(new Date(row.createdAt))}
            </time>
          </span>
          {!open ? (
            <>
              <span
                dir="auto"
                className="line-clamp-2 text-[13px] leading-snug wrap-anywhere"
              >
                {preview}
              </span>
              {row.translated && row.translated !== row.original ? (
                <span
                  dir="auto"
                  className="app-description line-clamp-1 wrap-anywhere"
                >
                  {row.original}
                </span>
              ) : null}
            </>
          ) : (
            <span className="sr-only">{preview}</span>
          )}
        </span>
        <ChevronRight
          aria-hidden="true"
          className={`text-muted-foreground mt-0.5 size-3.5 shrink-0 transition-transform duration-150 motion-reduce:transition-none ${open ? "rotate-90" : ""}`}
        />
      </button>

      <CollapsibleMotion open={open} id={detailId}>
        <div className="border-border/60 bg-canvas/45 grid gap-3 border-t p-3">
          <div className="grid gap-1">
            <p className="text-muted-foreground text-[11px] font-medium">
              <Trans comment="翻译历史详情中的源文本标签">原文</Trans>
            </p>
            <p
              dir="auto"
              className="text-muted-foreground text-xs leading-relaxed wrap-anywhere whitespace-pre-wrap"
            >
              {row.original}
            </p>
          </div>
          <div className="grid gap-1">
            <p className="text-muted-foreground text-[11px] font-medium">
              <Trans comment="翻译历史详情中的翻译结果标签">译文</Trans>
            </p>
            <p
              dir="auto"
              className="text-foreground text-[13px] leading-relaxed wrap-anywhere whitespace-pre-wrap"
            >
              {row.translated}
            </p>
          </div>
          <div
            className={
              liquid
                ? "flex flex-wrap items-center justify-end gap-2"
                : "flex flex-wrap items-center justify-end gap-1.5"
            }
            data-history-actions=""
          >
            {onUse ? (
              <Button
                variant={liquid ? "outline" : "ghost"}
                materialBackdrop={liquid ? "scene" : undefined}
                size="xs"
                onClick={onUse}
              >
                {desktop ? (
                  <CornerUpLeft data-icon="inline-start" aria-hidden="true" />
                ) : null}
                <Trans>填入翻译</Trans>
              </Button>
            ) : null}
            <CopyButton
              variant={liquid ? "outline" : "soft"}
              materialBackdrop={liquid ? "scene" : undefined}
              size={desktop ? "xs" : "icon-xs"}
              preserveLabel={liquid}
              value={row.translated}
              showLabel={desktop}
              label={t({
                comment: "复制当前历史记录的译文",
                message: "复制译文",
              })}
              onError={(error) => toast.error(describeError(error, t))}
            />
            <Button
              variant={liquid ? "destructive" : "ghost"}
              materialBackdrop={liquid ? "scene" : undefined}
              size={liquid ? "icon-sm" : desktop ? "xs" : "icon-xs"}
              aria-label={showDeleteLabel ? undefined : deleteLabel}
              title={liquid || showDeleteLabel ? undefined : deleteLabel}
              className={cn(
                !liquid && "text-muted-foreground hover:text-destructive",
              )}
              onClick={onDelete}
            >
              <Trash2
                data-icon={showDeleteLabel ? "inline-start" : undefined}
                aria-hidden="true"
              />
              {showDeleteLabel ? deleteLabel : null}
            </Button>
          </div>
        </div>
      </CollapsibleMotion>
    </div>
  );
}
