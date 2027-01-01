import { Trans, useLingui } from "@lingui/react/macro";
import {
  Check,
  Download,
  LoaderCircle,
  Pause,
  Play,
  RefreshCw,
  Settings2,
  Trash2,
  X,
} from "lucide-react";
import type { ReactNode, RefObject } from "react";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import type {
  TranslationModel,
  TranslationPhase,
  TranslationTask,
} from "~/bindings";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Progress } from "~/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "~/components/ui/sheet";
import {
  HairlineList,
  InlineErrorBanner,
  PropertyRow,
  SurfacePanel,
} from "~/components/workbench";
import { useLiquidPageActive } from "~/components/workbench/LiquidPageScope";
import { describeError } from "~/lib/errors";
import { formatBytes } from "~/lib/format";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { isModelManagementError } from "./error-scope";
import { ModelManagerButton as Button } from "./ModelManagerButton";
import type { useTranslation } from "./use-translation";

function ModelNote({ model }: { model: TranslationModel }) {
  switch (model.restriction) {
    case "licenseReview":
      return <Trans>许可待确认，暂不开放下载</Trans>;
    case "pendingValidation":
      return <Trans>此平台尚未完成验证</Trans>;
    case "physicalMemory":
      return <Trans>需要超过 4 GB 的可识别内存</Trans>;
    case "memoryPressure":
      return <Trans>当前可用内存不足，请稍后重试</Trans>;
    case "storage":
      return <Trans>剩余存储空间不足，请清理后重试</Trans>;
  }
  if (model.recommendation === "lowMemory")
    return <Trans>内存占用较低，适合此设备</Trans>;
  if (model.recommendation === "balanced")
    return <Trans>兼顾翻译质量和资源占用</Trans>;
  return null;
}

interface ModelAction {
  icon: ReactNode;
  label: string;
  disabled: boolean;
  onClick?: () => void;
}

/**
 * 离线翻译模型管理抽屉：
 * 右侧滑出 Sheet + HairlineList 扁平列表，消除多层嵌套边框与裸旋转动画。
 */
export function ModelManager({
  controller,
  open,
  onOpenChange,
  trigger,
  returnFocusRef,
  id,
}: {
  controller: ReturnType<typeof useTranslation>;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** 传 null 时仅保留受控抽屉，例如未安装模型时通过「去下载」打开。 */
  trigger?: ReactNode;
  returnFocusRef?: RefObject<HTMLButtonElement | null>;
  id?: string;
}) {
  const { t } = useLingui();
  const desktopActions = useDesktopLayout();
  const liquid = useLiquidPageActive();
  const opener = useRef<HTMLElement | null>(null);
  const [removing, setRemoving] = useState<TranslationModel | null>(null);
  const [lastDownloadId, setLastDownloadId] = useState<string | null>(null);
  const { snapshot, busy, error } = controller;
  const modelName = removing?.name ?? "";
  const installError =
    error != null &&
    (controller.errorSource === "model" || isModelManagementError(error));

  const models = snapshot?.models ?? [];
  const families = [...new Set(models.map((model) => model.family))];
  const selectable = models.filter(
    (model) => model.installed && !model.restriction,
  );
  const refreshOnOpen = useEffectEvent(() => void controller.refresh());
  useEffect(() => {
    if (open) refreshOnOpen();
  }, [open]);

  /** 下载完成后的收尾阶段保留状态文案，避免仅有旋转图标而无法识别阶段。 */
  function installPhaseLabel(phase: TranslationPhase): string {
    switch (phase) {
      case "verifying":
        return t`校验中`;
      case "stopping":
        return t`正在停止…`;
      default:
        return t`准备中`;
    }
  }

  function selectInstalled(id: string) {
    setLastDownloadId(null);
    void controller.select(id);
  }

  function startDownload(modelId: string) {
    setLastDownloadId(modelId);
    void controller.download(modelId);
  }

  function actionFor(
    model: TranslationModel,
    task: TranslationTask | null,
  ): ModelAction {
    if (task?.phase === "downloading") {
      return {
        icon: <Pause data-icon="inline-start" />,
        label: t`暂停`,
        disabled: controller.stopping,
        onClick: () => void controller.stop(),
      };
    }
    if (task) {
      return {
        icon: (
          <LoaderCircle
            data-icon="inline-start"
            className="motion-safe:animate-spin"
          />
        ),
        label: installPhaseLabel(task.phase),
        disabled: true,
      };
    }
    if (installError && lastDownloadId === model.id) {
      return {
        icon: <RefreshCw data-icon="inline-start" />,
        label: t`重试`,
        disabled: busy,
        onClick: () => startDownload(model.id),
      };
    }
    if (model.downloadedBytes > 0) {
      return {
        icon: <Play data-icon="inline-start" />,
        label: t`继续`,
        disabled: busy,
        onClick: () => startDownload(model.id),
      };
    }
    return {
      icon: <Download data-icon="inline-start" />,
      label: t`下载`,
      disabled: busy,
      onClick: () => startDownload(model.id),
    };
  }

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        {trigger !== null ? (
          <SheetTrigger asChild>
            {trigger ?? (
              <Button
                variant="ghost"
                size={desktopActions ? "sm" : "icon-sm"}
                aria-label={t`管理模型`}
                title={t`管理模型`}
                className="shrink-0"
              >
                <Settings2
                  data-icon={desktopActions ? "inline-start" : undefined}
                />
                {desktopActions ? <Trans>管理模型</Trans> : null}
              </Button>
            )}
          </SheetTrigger>
        ) : null}

        <SheetContent
          id={id}
          side="right"
          materialVariant="panel"
          onOpenAutoFocus={() => {
            if (
              trigger === null &&
              document.activeElement instanceof HTMLElement
            )
              opener.current = document.activeElement;
          }}
          onCloseAutoFocus={(event) => {
            // 无顶部触发器时，关闭抽屉后回到仍在页面上的「去下载」。
            const target = returnFocusRef?.current ?? opener.current;
            opener.current = null;
            if (trigger !== null || !target?.isConnected) return;
            event.preventDefault();
            target.focus({ preventScroll: true });
          }}
          showCloseButton={false}
          aria-describedby={undefined}
          className="flex w-full max-w-full flex-col gap-0 overflow-hidden md:max-w-lg"
        >
          <SheetHeader
            showCloseButton={!liquid}
            className="border-border/80 border-b"
            actions={
              <>
                <Button
                  variant={liquid ? "outline" : "ghost"}
                  size={liquid ? "icon" : "icon-sm"}
                  aria-label={t`刷新`}
                  title={t`刷新`}
                  disabled={busy}
                  onClick={() => void controller.refresh(true)}
                >
                  <RefreshCw />
                </Button>
                {liquid ? (
                  <SheetClose asChild>
                    <Button
                      variant="outline"
                      hint={false}
                      size="icon"
                      aria-label={t`关闭`}
                      title={t`关闭`}
                    >
                      <X />
                    </Button>
                  </SheetClose>
                ) : null}
              </>
            }
          >
            <SheetTitle>
              <Trans>离线翻译模型</Trans>
            </SheetTitle>
          </SheetHeader>

          <div
            data-slot="sheet-body"
            data-model-manager={liquid ? "" : undefined}
            className="app-scroll-safe-end flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4"
          >
            <SurfacePanel
              variant="inset"
              data-model-manager={liquid ? "" : undefined}
            >
              <PropertyRow
                label={<Trans>当前模型</Trans>}
                className="min-h-0 py-0.5"
              >
                <Select
                  value={snapshot?.selectedId ?? ""}
                  disabled={!selectable.length || busy}
                  onValueChange={selectInstalled}
                >
                  <SelectTrigger
                    className="max-w-full min-w-0"
                    aria-label={t`当前模型`}
                    data-glass-fill={liquid ? "" : undefined}
                  >
                    <SelectValue placeholder={t`请先下载模型`} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {selectable.map((model) => (
                        <SelectItem key={model.id} value={model.id}>
                          {model.family} 1.8B ·{" "}
                          {model.tier === "light" ? (
                            <Trans>轻量版</Trans>
                          ) : (
                            <Trans>均衡版</Trans>
                          )}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </PropertyRow>
            </SurfacePanel>

            {error != null && !snapshot ? (
              <InlineErrorBanner
                action={
                  <Button
                    variant="outline"
                    size="xs"
                    disabled={busy}
                    onClick={() => void controller.refresh(true)}
                  >
                    {desktopActions ? (
                      <RefreshCw data-icon="inline-start" />
                    ) : null}
                    <Trans>重试</Trans>
                  </Button>
                }
              >
                <Trans>模型列表加载失败</Trans>
              </InlineErrorBanner>
            ) : null}

            {snapshot && installError ? (
              <InlineErrorBanner>{describeError(error, t)}</InlineErrorBanner>
            ) : null}
            {families.map((family) => (
              <SurfacePanel key={family} variant="inset" title={family}>
                <HairlineList>
                  {models
                    .filter((model) => model.family === family)
                    .map((model) => {
                      const task =
                        snapshot?.task?.modelId === model.id
                          ? snapshot.task
                          : null;
                      const name = model.name;
                      const size = formatBytes(model.bytes);
                      const downloading = task?.phase === "downloading";
                      const progressBytes = downloading
                        ? task.completedBytes
                        : model.downloadedBytes;
                      const downloadPercent = Math.min(
                        100,
                        Math.floor((progressBytes / model.bytes) * 100),
                      );
                      const hasPartialDownload =
                        !model.installed && progressBytes > 0;
                      const action = actionFor(model, task);
                      const iconAction =
                        liquid && (!task || task.phase === "downloading");
                      const isSelected = snapshot?.selectedId === model.id;

                      return (
                        <div
                          key={model.id}
                          className="flex flex-col gap-2 py-3 first:pt-0.5 last:pb-0.5"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <h3
                                  className="min-w-0 truncate text-[13px] font-medium"
                                  title={model.name}
                                >
                                  {model.tier === "light" ? (
                                    <Trans>轻量版</Trans>
                                  ) : (
                                    <Trans>均衡版</Trans>
                                  )}
                                </h3>
                                {model.recommendation ? (
                                  <span
                                    data-model-status=""
                                    className="bg-accent-soft text-primary shrink-0 rounded px-1.5 py-0.25 text-[10.5px] font-medium"
                                  >
                                    <Trans>推荐</Trans>
                                  </span>
                                ) : null}
                                {model.installed ? (
                                  <span
                                    data-model-status=""
                                    className="bg-success/12 text-success inline-flex shrink-0 items-center gap-0.5 rounded px-1.5 py-0.25 text-[10.5px] font-medium"
                                  >
                                    <Check aria-hidden className="size-2.5" />
                                    <Trans>已安装</Trans>
                                  </span>
                                ) : null}
                                {isSelected && model.installed ? (
                                  <span
                                    data-model-status=""
                                    className="bg-muted text-muted-foreground shrink-0 rounded px-1.5 py-0.25 text-[10.5px]"
                                  >
                                    <Trans>当前</Trans>
                                  </span>
                                ) : null}
                              </div>
                              <p className="text-muted-foreground mt-0.5 truncate font-mono text-[11px] tabular-nums">
                                {size} · {model.quantization}
                                {model.license ? ` · ${model.license}` : null}
                              </p>
                              {model.restriction || model.recommendation ? (
                                <p className="text-muted-foreground mt-1 text-xs">
                                  <ModelNote model={model} />
                                </p>
                              ) : null}
                            </div>

                            <div
                              className={
                                liquid
                                  ? "flex shrink-0 items-center gap-2"
                                  : "flex shrink-0 items-center gap-1"
                              }
                            >
                              {!model.installed ? (
                                <Button
                                  variant={liquid ? "outline" : "soft"}
                                  size={iconAction ? "icon-sm" : "xs"}
                                  aria-label={action.label}
                                  disabled={
                                    action.disabled ||
                                    (!task && !!model.restriction)
                                  }
                                  onClick={action.onClick}
                                >
                                  {action.icon}
                                  <span
                                    className={
                                      iconAction ? "sr-only" : undefined
                                    }
                                  >
                                    {action.label}
                                  </span>
                                </Button>
                              ) : (
                                <>
                                  {!isSelected && !model.restriction ? (
                                    <Button
                                      size="xs"
                                      variant={liquid ? "outline" : "soft"}
                                      disabled={busy}
                                      onClick={() => selectInstalled(model.id)}
                                    >
                                      <Trans>使用</Trans>
                                    </Button>
                                  ) : null}
                                  <Button
                                    variant={liquid ? "destructive" : "ghost"}
                                    size={liquid ? "icon-sm" : "icon-xs"}
                                    aria-label={t`移除 ${name}`}
                                    title={t`移除`}
                                    className={
                                      liquid
                                        ? undefined
                                        : "text-muted-foreground hover:text-destructive"
                                    }
                                    disabled={busy}
                                    onClick={() => setRemoving(model)}
                                  >
                                    <Trash2 />
                                  </Button>
                                </>
                              )}
                            </div>
                          </div>

                          {downloading || hasPartialDownload ? (
                            <div className="flex flex-col gap-1">
                              <div
                                data-model-meta=""
                                className="text-muted-foreground flex justify-between gap-3 font-mono text-[11px] tabular-nums"
                              >
                                <span>
                                  {formatBytes(progressBytes)} / {size}
                                </span>
                                <span>{downloadPercent}%</span>
                              </div>
                              <Progress
                                value={downloadPercent}
                                className="h-1.5"
                                aria-label={t`模型下载进度`}
                              />
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                </HairlineList>
              </SurfacePanel>
            ))}
          </div>
        </SheetContent>
      </Sheet>

      <AlertDialog
        open={removing != null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <Trans>移除模型</Trans>
            </AlertDialogTitle>
            <AlertDialogDescription>
              <Trans>移除「{modelName}」模型，之后可重新下载。</Trans>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              <Trans>取消</Trans>
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setLastDownloadId(null);
                if (removing) void controller.remove(removing.id);
                setRemoving(null);
              }}
            >
              <Trans>移除</Trans>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
