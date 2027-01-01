import { Trans, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import {
  ArrowLeftRight,
  History,
  RefreshCw,
  Settings,
  Settings2,
  TriangleAlert,
} from "lucide-react";
import { type ReactNode, useId, useRef, useState } from "react";

import type { TranslationHistoryEntry } from "~/bindings";
import { ToolPageHeader } from "~/components/ToolPageHeader";
import { ActionGroup, ActionGroupItem } from "~/components/ui/action-group";
import { Button } from "~/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { useLiquidPageActive } from "~/components/workbench/LiquidPageScope";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { type Language, languages } from "./languages";
import { ModelManager } from "./ModelManager";
import { TranslationHistory } from "./TranslationHistory";
import type { useTranslation } from "./use-translation";

export function LanguageSelect({
  value,
  onChange,
  disabled,
  label,
  liquid,
}: {
  value: Language;
  onChange: (value: Language) => void;
  disabled: boolean;
  label: string;
  liquid: boolean;
}) {
  const { i18n } = useLingui();
  const current =
    languages.find((item) => item.value === value) ?? languages[0];
  const name = i18n._(current.label);
  return (
    <Select
      value={value}
      onValueChange={(next) => onChange(next as Language)}
      disabled={disabled}
    >
      <SelectTrigger
        size={liquid ? "default" : "sm"}
        wrapValue={liquid}
        className={
          !liquid
            ? "h-7.5 w-auto max-w-48 min-w-0 text-xs"
            : "w-full min-w-0 justify-between"
        }
        aria-label={label}
      >
        <SelectValue>
          {liquid && value !== "auto" ? (
            <>
              <span data-language-name="">{name}</span>
              <span data-language-code="" aria-hidden="true" className="hidden">
                {value.split("-")[0].toUpperCase()}
              </span>
            </>
          ) : (
            name
          )}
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
  );
}

export function SwapLanguages({
  disabled,
  onSwap,
  liquid,
}: {
  disabled: boolean;
  onSwap: () => void;
  liquid: boolean;
}) {
  const { t } = useLingui();
  const active = useLiquidPageActive();
  return (
    <Tooltip liquidMode="essential" open={active ? undefined : false}>
      <TooltipTrigger asChild>
        <Button
          data-slot="button"
          variant={liquid ? "outline" : "ghost"}
          size={liquid ? "icon" : "icon-xs"}
          aria-label={t`互换语言`}
          title={active ? undefined : t`互换语言`}
          onClick={onSwap}
          disabled={disabled}
        >
          <ArrowLeftRight />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{t`互换语言`}</TooltipContent>
    </Tooltip>
  );
}

/** 仅桌面液态将页级动作并入语言行。 */
export function TranslationToolbar({
  liquid,
  languageBar,
  controller,
  missingModel,
  modelManagerOpen,
  setModelManagerOpen,
  onUseEntry,
}: {
  liquid: boolean;
  languageBar: ReactNode;
  controller: ReturnType<typeof useTranslation>;
  missingModel: boolean;
  modelManagerOpen: boolean;
  setModelManagerOpen: (open: boolean) => void;
  onUseEntry: (entry: TranslationHistoryEntry) => void;
}) {
  const { t } = useLingui();
  const active = useLiquidPageActive();
  const noInstalledModel = controller.snapshot?.models.every(
    (model) => !model.installed,
  );
  const desktop = useDesktopLayout();
  const [historyOpen, setHistoryOpen] = useState(false);
  const historyRef = useRef<HTMLButtonElement>(null);
  const modelRef = useRef<HTMLButtonElement>(null);
  const historyId = useId();
  const modelId = useId();
  const historyLabel = t({
    comment: "翻译工具标题栏打开历史的按钮",
    message: "翻译历史",
  });
  const SettingsButton = liquid ? ActionGroupItem : Button;
  const actions = (
    <>
      <Tooltip liquidMode="essential" open={active ? undefined : false}>
        <TooltipTrigger asChild>
          <SettingsButton
            ref={historyRef}
            variant="ghost"
            size={liquid ? "icon" : "icon-sm"}
            density={liquid ? "default" : "auto"}
            aria-label={historyLabel}
            title={active ? undefined : historyLabel}
            aria-haspopup="dialog"
            aria-expanded={historyOpen}
            aria-controls={historyId}
            onClick={() => setHistoryOpen(true)}
          >
            <History aria-hidden="true" />
          </SettingsButton>
        </TooltipTrigger>
        <TooltipContent>{historyLabel}</TooltipContent>
      </Tooltip>
      {!liquid || !noInstalledModel ? (
        <Tooltip liquidMode="essential" open={active ? undefined : false}>
          <TooltipTrigger asChild>
            <SettingsButton
              ref={modelRef}
              variant="ghost"
              size={liquid ? "icon" : desktop ? "sm" : "icon-sm"}
              density={liquid ? "default" : "auto"}
              aria-label={t`管理模型`}
              title={active ? undefined : t`管理模型`}
              aria-haspopup="dialog"
              aria-expanded={modelManagerOpen}
              aria-controls={modelId}
              onClick={() => setModelManagerOpen(true)}
              className="shrink-0"
            >
              <Settings2
                data-icon={!liquid && desktop ? "inline-start" : undefined}
              />
              {!liquid && desktop ? <Trans>管理模型</Trans> : null}
            </SettingsButton>
          </TooltipTrigger>
          <TooltipContent>{t`管理模型`}</TooltipContent>
        </Tooltip>
      ) : null}
      <Tooltip liquidMode="essential" open={active ? undefined : false}>
        <TooltipTrigger asChild>
          <SettingsButton
            data-slot="button"
            variant="ghost"
            size={liquid ? "icon" : "icon-sm"}
            density={liquid ? "default" : "auto"}
            className={liquid ? "text-inherit" : undefined}
            asChild
          >
            <Link
              to="/settings"
              search={{ panel: "translation" }}
              aria-label={t`翻译设置`}
              title={active ? undefined : t`翻译设置`}
            >
              <Settings />
            </Link>
          </SettingsButton>
        </TooltipTrigger>
        <TooltipContent>{t`翻译设置`}</TooltipContent>
      </Tooltip>
    </>
  );
  const trailing = liquid ? (
    <ActionGroup size="md" className="ml-auto" aria-label={t`翻译`}>
      {actions}
    </ActionGroup>
  ) : (
    <div className="flex items-center gap-1">{actions}</div>
  );
  return (
    <>
      <ToolPageHeader
        liquidToolbar
        desktopMode={liquid ? "title-only" : "default"}
        title={<Trans>翻译</Trans>}
        trailing={trailing}
      >
        {!liquid && missingModel ? (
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
      {liquid ? (
        <div
          data-window-toolbar=""
          data-liquid-toolbar=""
          data-tauri-drag-region="deep"
          className="flex min-w-0 shrink-0 flex-wrap items-center gap-2 px-4 py-3"
        >
          {languageBar}
          {trailing}
        </div>
      ) : null}
      <TranslationHistory
        id={historyId}
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        returnFocusRef={historyRef}
        onUseEntry={onUseEntry}
      />
      <ModelManager
        id={modelId}
        controller={controller}
        open={modelManagerOpen}
        onOpenChange={setModelManagerOpen}
        trigger={null}
        returnFocusRef={modelRef}
      />
    </>
  );
}

/** 面板内空间不足时保留图标及完整可访问提示。 */
export function RetranslateButton({
  disabled,
  onRun,
}: {
  disabled: boolean;
  onRun: () => void;
}) {
  const { t } = useLingui();
  const label = t`内容已变动，点此重译`;
  return (
    <Button
      variant="outline"
      size="sm"
      data-translation-retry=""
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onRun}
    >
      <RefreshCw data-icon="inline-start" aria-hidden="true" />
      <span>{label}</span>
    </Button>
  );
}
