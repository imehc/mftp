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
import { ActionGroup, ActionGroupItem } from "~/components/ui/action-group";
import { Button } from "~/components/ui/button";
import { StateView, SurfacePanel } from "~/components/workbench";
import { describeError } from "~/lib/errors";
import type { VaultEntry, VaultEntryInput } from "~/types";

import VaultInlineEditor, { passwordStrength } from "./VaultInlineEditor";
import VaultPane from "./VaultPane";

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
  liquid = false,
  mode,
  categories,
  busy,
  showBack,
  onBack,
  onStartCreate,
  onStartEdit,
  onCancelEdit,
  onDirtyChange,
  onSubmit,
  onDelete,
}: {
  entry: VaultEntry | null;
  liquid?: boolean;
  mode: "view" | "edit" | "create";
  categories: string[];
  busy: boolean;
  showBack: boolean;
  onBack: () => void;
  onStartCreate: () => void;
  onStartEdit: (entry: VaultEntry) => void;
  onCancelEdit: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  onSubmit: (input: VaultEntryInput) => Promise<void>;
  onDelete: (entry: VaultEntry) => void;
}) {
  const { t } = useLingui();
  // 按账号 ID 绑定可见状态，切换账号自动回落为掩码，避免串显其他账号明文。
  const [revealedId, setRevealedId] = useState<string | null>(null);
  const visible = entry !== null && revealedId === entry.id;

  if (mode === "edit" || mode === "create") {
    return (
      <VaultInlineEditor
        liquid={liquid}
        key={mode === "create" ? "__create__" : (entry?.id ?? "__edit__")}
        entry={mode === "edit" ? entry : null}
        categories={categories}
        busy={busy}
        showBack={showBack}
        onCancel={onCancelEdit}
        onDirtyChange={onDirtyChange}
        onSubmit={onSubmit}
      />
    );
  }

  if (!entry) {
    if (liquid) return null;
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <StateView
          kind="empty"
          icon={<KeyRound className="size-4" />}
          title={<Trans>选择账号查看详情</Trans>}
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
    try {
      const parsed = new URL(entry.url);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return;
    } catch {
      return;
    }
    void openUrl(entry.url).catch((error) =>
      toast.error(describeError(error, t)),
    );
  }

  const passwordActions = (
    <>
      <ActionGroupItem
        variant="ghost"
        size="icon-sm"
        disabled={!entry.password}
        aria-label={visible ? t`隐藏密码` : t`显示密码`}
        onClick={() => setRevealedId(visible ? null : entry.id)}
      >
        {visible ? <EyeOff /> : <Eye />}
      </ActionGroupItem>
      <ActionGroupItem asChild size="icon-sm">
        <CopyButton
          variant="ghost"
          size="icon-sm"
          value={entry.password ?? ""}
          disabled={!entry.password}
          label={t`复制密码`}
          onError={(error) => toast.error(describeError(error, t))}
        />
      </ActionGroupItem>
    </>
  );

  const iconOnly = liquid || showBack;
  const header = (
    <>
      <div
        className={cn("flex min-w-0 items-center gap-2", liquid && "flex-1")}
      >
        {showBack ? (
          <Button
            variant={liquid ? "outline" : "ghost"}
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
      <ActionGroup
        material={liquid}
        aria-label={liquid ? entry.title : undefined}
        className={liquid ? undefined : "gap-1"}
      >
        <ActionGroupItem
          variant={iconOnly ? "ghost" : "outline"}
          size={iconOnly ? "icon-sm" : "sm"}
          aria-label={t`编辑`}
          title={t`编辑`}
          disabled={busy}
          onClick={() => onStartEdit(entry)}
        >
          <Pencil data-icon={iconOnly ? undefined : "inline-start"} />
          {!iconOnly ? <Trans>编辑</Trans> : null}
        </ActionGroupItem>
        <ActionGroupItem
          destructive={liquid}
          size="icon-sm"
          disabled={busy}
          aria-label={t`删除`}
          title={t`删除`}
          className={
            liquid ? undefined : "text-muted-foreground hover:text-destructive"
          }
          onClick={() => onDelete(entry)}
        >
          <Trash2 />
        </ActionGroupItem>
      </ActionGroup>
    </>
  );

  return (
    <VaultPane
      key={entry.id}
      liquid={liquid}
      showBack={showBack}
      header={header}
    >
      <div
        className={cn("flex flex-col gap-4", !liquid && "mx-auto max-w-2xl")}
      >
        <VaultGroup liquid={liquid} className="divide-border/70 divide-y">
          <DetailRow
            liquid={liquid}
            label={t`账号`}
            value={
              <span className="text-sm break-all select-all">
                {entry.username || "—"}
              </span>
            }
            actions={
              <ActionGroupItem asChild size="icon-sm">
                <CopyButton
                  variant="ghost"
                  size="icon-sm"
                  value={entry.username ?? ""}
                  disabled={!entry.username}
                  label={t`复制账号`}
                  onError={(error) => toast.error(describeError(error, t))}
                />
              </ActionGroupItem>
            }
          />
          <DetailRow
            liquid={liquid}
            label={t`密码`}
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
                  <div
                    className={cn(
                      "flex items-center gap-2",
                      liquid && "flex-wrap",
                    )}
                  >
                    <div className="flex gap-1">
                      {[1, 2, 3].map((step) => (
                        <span
                          key={step}
                          className={cn(
                            "h-1 w-6 rounded-full transition-colors motion-reduce:transition-none",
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
              liquid ? (
                passwordActions
              ) : (
                <div className="flex items-center gap-0.5">
                  {passwordActions}
                </div>
              )
            }
          />
          {entry.url ? (
            <DetailRow
              liquid={liquid}
              label={t`网址`}
              value={
                <button
                  type="button"
                  onClick={handleOpenUrl}
                  className="text-primary inline-flex min-h-9 max-w-full cursor-pointer items-center gap-1.5 py-1 text-left text-sm break-all hover:underline md:min-h-0 md:py-0"
                >
                  <span>{entry.url}</span>
                  <ExternalLink aria-hidden className="size-3.5 shrink-0" />
                </button>
              }
              actions={
                <ActionGroupItem asChild size="icon-sm">
                  <CopyButton
                    variant="ghost"
                    size="icon-sm"
                    value={entry.url}
                    label={t`复制网址`}
                    onError={(error) => toast.error(describeError(error, t))}
                  />
                </ActionGroupItem>
              }
            />
          ) : null}
        </VaultGroup>

        {entry.notes ? (
          <VaultGroup liquid={liquid} className="flex flex-col gap-1.5 p-4">
            <span className="text-muted-foreground text-xs font-medium">
              <Trans>备注</Trans>
            </span>
            <p className="text-sm leading-relaxed break-words whitespace-pre-wrap select-text">
              {entry.notes}
            </p>
          </VaultGroup>
        ) : null}
      </div>
    </VaultPane>
  );
}

function VaultGroup({
  liquid,
  className,
  children,
}: {
  liquid: boolean;
  className: string;
  children: ReactNode;
}) {
  return liquid ? (
    <div data-material-panel="">
      <SurfacePanel variant="inset" className={cn("p-0", className)}>
        {children}
      </SurfacePanel>
    </div>
  ) : (
    <div
      className={cn("border-border/80 bg-surface rounded-lg border", className)}
    >
      {children}
    </div>
  );
}

function DetailRow({
  liquid,
  label,
  value,
  actions,
}: {
  liquid: boolean;
  label: string;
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
      {actions ? (
        <div className="shrink-0">
          {liquid ? (
            <ActionGroup aria-label={label}>{actions}</ActionGroup>
          ) : (
            actions
          )}
        </div>
      ) : null}
    </div>
  );
}
