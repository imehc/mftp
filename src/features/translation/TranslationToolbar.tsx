import { Trans, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import {
  ArrowLeftRight,
  RefreshCw,
  Settings,
  Settings2,
  TriangleAlert,
} from "lucide-react";
import type { ReactNode } from "react";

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
  return (
    <Button
      variant={liquid ? "outline" : "ghost"}
      size={liquid ? "icon" : "icon-xs"}
      aria-label={t`互换语言`}
      title={t`互换语言`}
      onClick={onSwap}
      disabled={disabled}
    >
      <ArrowLeftRight />
    </Button>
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
  const noInstalledModel = controller.snapshot?.models.every(
    (model) => !model.installed,
  );
  const SettingsButton = liquid ? ActionGroupItem : Button;
  const actions = (
    <>
      <TranslationHistory onUseEntry={onUseEntry} grouped={liquid} />
      <ModelManager
        controller={controller}
        open={modelManagerOpen}
        onOpenChange={setModelManagerOpen}
        trigger={
          !liquid ? undefined : noInstalledModel ? null : (
            <ActionGroupItem
              size="icon"
              density="default"
              aria-label={t`管理模型`}
              title={t`管理模型`}
            >
              <Settings2 />
            </ActionGroupItem>
          )
        }
      />
      <SettingsButton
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
          title={t`翻译设置`}
        >
          <Settings />
        </Link>
      </SettingsButton>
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
          data-tauri-drag-region="deep"
          className="flex min-w-0 shrink-0 flex-wrap items-center gap-2 px-4 py-3"
        >
          {languageBar}
          {trailing}
        </div>
      ) : null}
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
