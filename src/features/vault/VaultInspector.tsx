import { Trans, useLingui } from "@lingui/react/macro";
import { openUrl } from "@tauri-apps/plugin-opener";
import { cn } from "cn";
import {
  ArrowLeft,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";

import { CopyButton } from "~/components/CopyButton";
import { Button } from "~/components/ui/button";
import { StateView } from "~/components/workbench";
import { describeError } from "~/lib/errors";
import type { VaultEntry, VaultEntryInput } from "~/types";

import VaultInlineEditor, { passwordStrength } from "./VaultInlineEditor";

function entryInitial(title: string): string {
  const trimmed = title.trim();
  return trimmed ? trimmed[0].toUpperCase() : "?";
}

/**
 * 密码本右侧检视与原位编辑面板（1Password 风格）：
 * 桌面端点击账号直接呈现完整属性表，点击“编辑”或“新建”在同侧原位切换编辑态，
 * 彻底告别遮挡全屏的传统表单弹窗。
 */
export default function VaultInspector({
  entry,
  mode,
  categories,
  busy,
  showBack,
  onBack,
  onStartCreate,
  onStartEdit,
  onCancelEdit,
  onSubmit,
  onDelete,
}: {
  entry: VaultEntry | null;
  mode: "view" | "edit" | "create";
  categories: string[];
  busy: boolean;
  showBack: boolean;
  onBack: () => void;
  onStartCreate: () => void;
  onStartEdit: (entry: VaultEntry) => void;
  onCancelEdit: () => void;
  onSubmit: (input: VaultEntryInput) => Promise<void>;
  onDelete: (entry: VaultEntry) => void;
}) {
  const { t } = useLingui();
  const [visible, setVisible] = useState(false);

  if (mode === "edit" || mode === "create") {
    return (
      <VaultInlineEditor
        key={mode === "create" ? "__create__" : (entry?.id ?? "__edit__")}
        entry={mode === "edit" ? entry : null}
        categories={categories}
        busy={busy}
        showBack={showBack}
        onCancel={onCancelEdit}
        onSubmit={onSubmit}
      />
    );
  }

  if (!entry) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <StateView
          kind="empty"
          icon={<KeyRound className="size-4" />}
          title={<Trans>选择账号查看详情</Trans>}
          description={
            <Trans>点击左侧任意条目查看与复制，或直接新建账号</Trans>
          }
          action={
            <Button variant="soft" size="sm" onClick={onStartCreate}>
              <Plus data-icon="inline-start" />
              <Trans>新建账号</Trans>
            </Button>
          }
        />
      </div>
    );
  }

  const strength = passwordStrength(entry.password ?? "");

  function handleOpenUrl() {
    if (!entry?.url) return;
    void openUrl(entry.url).catch((error) => toast.error(describeError(error)));
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="border-border/80 flex shrink-0 items-center justify-between gap-2 border-b px-4 py-2.5 md:px-6">
        <div className="flex min-w-0 items-center gap-2">
          {showBack ? (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t`返回列表`}
              onClick={onBack}
            >
              <ArrowLeft />
            </Button>
          ) : null}
          <span className="bg-accent-soft text-primary flex size-9 shrink-0 items-center justify-center rounded-xl text-sm font-semibold">
            {entryInitial(entry.title)}
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold" title={entry.title}>
              {entry.title}
            </h2>
            {entry.category ? (
              <span className="text-muted-foreground block truncate text-xs">
                {entry.category}
              </span>
            ) : null}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button
            variant="soft"
            size="sm"
            disabled={busy}
            onClick={() => onStartEdit(entry)}
          >
            <Pencil data-icon="inline-start" />
            <Trans>编辑</Trans>
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={busy}
            aria-label={t`删除`}
            title={t`删除`}
            className="hover:text-destructive"
            onClick={() => onDelete(entry)}
          >
            <Trash2 />
          </Button>
        </div>
      </div>

      <div className="app-scroll-safe-end min-h-0 flex-1 overflow-y-auto px-4 py-5 md:px-6">
        <div className="mx-auto flex max-w-2xl flex-col gap-4">
          <div className="border-border/80 bg-card/70 divide-border/70 divide-y rounded-xl border">
            <DetailRow
              label={<Trans>账号</Trans>}
              value={
                <span className="text-sm break-all select-all">
                  {entry.username || "—"}
                </span>
              }
              actions={
                <CopyButton
                  variant="ghost"
                  size="icon-sm"
                  value={entry.username ?? ""}
                  disabled={!entry.username}
                  label={t`复制账号`}
                  onError={(error) => toast.error(describeError(error))}
                />
              }
            />
            <DetailRow
              label={<Trans>密码</Trans>}
              value={
                <div className="flex flex-col gap-1.5">
                  <span className="font-mono text-sm break-all select-all">
                    {entry.password
                      ? visible
                        ? entry.password
                        : "••••••••••••"
                      : "—"}
                  </span>
                  {entry.password ? (
                    <div className="flex items-center gap-2">
                      <div className="flex gap-1">
                        {[1, 2, 3].map((step) => (
                          <span
                            key={step}
                            className={cn(
                              "h-1 w-6 rounded-full transition-colors",
                              strength.level >= step
                                ? strength.barClass
                                : "bg-muted",
                            )}
                          />
                        ))}
                      </div>
                      <span className="text-muted-foreground text-[11px]">
                        {strength.level === 3
                          ? t`强密码`
                          : strength.level === 2
                            ? t`中等强度`
                            : t`建议增强`}
                      </span>
                    </div>
                  ) : null}
                </div>
              }
              actions={
                <div className="flex items-center gap-0.5">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    disabled={!entry.password}
                    aria-label={visible ? t`隐藏密码` : t`显示密码`}
                    onClick={() => setVisible(!visible)}
                  >
                    {visible ? <EyeOff /> : <Eye />}
                  </Button>
                  <CopyButton
                    variant="ghost"
                    size="icon-sm"
                    value={entry.password ?? ""}
                    disabled={!entry.password}
                    label={t`复制密码`}
                    onError={(error) => toast.error(describeError(error))}
                  />
                </div>
              }
            />
            {entry.url ? (
              <DetailRow
                label={<Trans>网址</Trans>}
                value={
                  <button
                    type="button"
                    onClick={handleOpenUrl}
                    className="text-primary inline-flex max-w-full cursor-pointer items-center gap-1.5 text-left text-sm break-all hover:underline"
                  >
                    <span>{entry.url}</span>
                    <ExternalLink aria-hidden className="size-3.5 shrink-0" />
                  </button>
                }
                actions={
                  <CopyButton
                    variant="ghost"
                    size="icon-sm"
                    value={entry.url}
                    label={t`复制网址`}
                    onError={(error) => toast.error(describeError(error))}
                  />
                }
              />
            ) : null}
          </div>

          {entry.notes ? (
            <div className="border-border/80 bg-card/70 flex flex-col gap-1.5 rounded-xl border p-4">
              <span className="text-muted-foreground text-xs font-medium">
                <Trans>备注</Trans>
              </span>
              <p className="text-sm leading-relaxed break-words whitespace-pre-wrap select-text">
                {entry.notes}
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function DetailRow({
  label,
  value,
  actions,
}: {
  label: ReactNode;
  value: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <div className="text-muted-foreground mb-0.5 text-[11px] font-medium">
          {label}
        </div>
        <div className="min-w-0">{value}</div>
      </div>
      {actions ? <div className="shrink-0">{actions}</div> : null}
    </div>
  );
}
