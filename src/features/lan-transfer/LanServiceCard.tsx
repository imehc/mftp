import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { Check, Copy, QrCode, Shield } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";

import { CopyButton, useCopyFeedback } from "~/components/CopyButton";
import { MaterialLayer } from "~/components/liquid-glass/surface/MaterialLayer";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "~/components/ui/dialog";
import { DialogLayoutHeader } from "~/components/ui/dialog-layout";
import { describeError } from "~/lib/errors";
import { useSettingsStore } from "~/store/settings";
import type { LanTransferSettings, LanTransferStatus } from "~/types";

import { lanPermissionLabel, lanSecurityModeLabel } from "./labels";
import { useLanDialogFocus } from "./use-lan-dialog-focus";

/**
 * 局域网传输顶部一体化状态横幅：
 * 紧凑呈现运行态、安全策略、本机访问地址、一键复制确认码与深浅色均可清晰扫描的二维码。
 */
export default function LanServiceCard({
  settings,
  status,
  actions,
}: {
  settings: LanTransferSettings;
  status: LanTransferStatus | null;
  actions?: ReactNode;
}) {
  const { t } = useLingui();
  const deviceName = settings.deviceName || t`局域网传输`;
  const liquid = useSettingsStore((state) => state.material === "liquid");
  const running = !!status?.running;
  const onlineConnections = running ? (status?.onlineConnections ?? 0) : 0;
  const [qrOpen, setQrOpen] = useState(false);
  const qrFocus = useLanDialogFocus();
  const { copied: copiedCode, copy: copyCodeValue } = useCopyFeedback({
    onError: (error) => toast.error(describeError(error, t)),
  });
  const { copied: copiedAddress, copy: copyAddress } = useCopyFeedback({
    onError: (error) => toast.error(describeError(error, t)),
  });
  const hasCodeMode =
    running && settings.securityMode === "code" && !!status?.confirmationCode;
  // 确认码模式下通过 URL fragment 附带确认码；主题与日夜间模式已由后端实时推送，不污染访问地址。
  const accessUrl = status?.url
    ? hasCodeMode && status.confirmationCode
      ? `${status.url}#code=${encodeURIComponent(status.confirmationCode)}`
      : status.url
    : "";

  const serviceAddress = status?.url ? (
    <p className="text-muted-foreground mt-0.5 font-mono text-xs break-all select-all">
      {status.url}
    </p>
  ) : (
    <p className="text-muted-foreground mt-0.5 text-xs">
      <Trans>启动服务后自动生成局域网访问地址与二维码</Trans>
    </p>
  );
  const serviceDot = (
    <span
      aria-hidden={actions ? undefined : true}
      role={actions ? "img" : undefined}
      aria-label={actions ? (running ? t`运行中` : t`已停止`) : undefined}
      title={
        actions
          ? `${settings.deviceName} · ${running ? t`运行中` : t`已停止`}`
          : undefined
      }
      className={cn(
        "size-2.5 shrink-0 rounded-full",
        running ? "bg-success" : "bg-muted-foreground/40",
      )}
    />
  );
  const serviceMetadata = (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="truncate text-sm font-semibold">{deviceName}</span>
      <span
        className={cn(
          "rounded px-1.5 py-0.5 text-[11px] leading-tight font-medium",
          running
            ? "bg-success/15 text-success"
            : "bg-muted text-muted-foreground",
        )}
      >
        {running ? t`运行中` : t`已停止`}
      </span>
      <span className="text-muted-foreground inline-flex items-center gap-1 text-xs">
        <Shield aria-hidden className="size-3 shrink-0" />
        {lanSecurityModeLabel(settings.securityMode)} ·{" "}
        {lanPermissionLabel(settings.defaultPermission)}
      </span>
      {running ? (
        <span className="text-muted-foreground text-xs tabular-nums">
          · <Trans>{onlineConnections} 个在线连接</Trans>
        </span>
      ) : null}
    </div>
  );
  const serviceIdentity = (
    <div className="flex min-w-0 items-center gap-3">
      {serviceDot}
      <div className="min-w-0">
        {serviceMetadata}
        {serviceAddress}
      </div>
    </div>
  );
  const accessActions =
    running && status?.url ? (
      <div
        data-lan-service-actions=""
        className={cn(
          "flex items-center",
          actions ? "min-w-0 flex-1 gap-2" : "flex-wrap gap-1.5",
        )}
      >
        {actions ? (
          <Button
            variant="outline"
            size="sm"
            className="max-w-full min-w-0 shrink"
            aria-label={copiedAddress ? t`已复制` : t`复制地址`}
            title={status.url}
            onClick={() => void copyAddress(accessUrl)}
          >
            {copiedAddress ? <Check className="text-success" /> : <Copy />}
            <span className="truncate text-sm font-semibold">{deviceName}</span>
          </Button>
        ) : null}
        {status.confirmationCode ? (
          actions ? (
            <Button
              variant="outline"
              size="sm"
              className="shrink-0"
              aria-label={copiedCode ? t`已复制` : t`复制确认码`}
              title={t`点击复制确认码`}
              onClick={() => void copyCodeValue(status.confirmationCode ?? "")}
            >
              {copiedCode ? <Check className="text-success" /> : <Copy />}
              <span className="font-mono font-semibold tracking-wider tabular-nums">
                {status.confirmationCode}
              </span>
            </Button>
          ) : (
            <button
              type="button"
              data-slot={liquid ? "button" : undefined}
              data-ui-control={liquid ? "button" : undefined}
              data-material-button={liquid ? "" : undefined}
              data-variant={liquid ? "outline" : undefined}
              data-size={liquid ? "sm" : undefined}
              onClick={() => void copyCodeValue(status.confirmationCode ?? "")}
              title={t`点击复制确认码`}
              aria-label={t`复制确认码`}
              className="border-border/80 bg-background hover:bg-accent/70 focus-visible:ring-ring/50 inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs transition-colors outline-none focus-visible:ring-2"
            >
              <MaterialLayer variant="button" />
              {copiedCode ? (
                <Check className="text-success size-3 shrink-0" />
              ) : (
                <Copy className="text-muted-foreground size-3 shrink-0" />
              )}
              <span className="text-muted-foreground">
                <Trans>确认码</Trans>
              </span>
              <span className="text-foreground font-mono font-semibold tracking-wider tabular-nums">
                {status.confirmationCode}
              </span>
            </button>
          )
        ) : null}
        {!actions ? (
          <CopyButton
            variant="outline"
            size="sm"
            value={accessUrl}
            showLabel
            label={t`复制地址`}
            onError={(error) => toast.error(describeError(error, t))}
          />
        ) : null}
        <Button
          variant="outline"
          size={liquid ? "icon" : "icon-sm"}
          className={actions ? "shrink-0" : undefined}
          aria-label={t`扫码访问`}
          title={t`扫码访问`}
          onClick={(event) => {
            qrFocus.remember(event.currentTarget);
            setQrOpen(true);
          }}
        >
          <QrCode />
        </Button>
      </div>
    ) : null;

  return (
    <section
      data-lan-fixed=""
      data-lan-service=""
      data-material-paint-region=""
      data-tauri-drag-region={actions ? "deep" : undefined}
      data-window-toolbar={actions ? "" : undefined}
      data-liquid-toolbar={actions ? "" : undefined}
      className={cn(
        "border-border/80 bg-canvas/55 shrink-0 border-b px-3 py-2.5 md:px-4",
        actions
          ? "flex flex-wrap items-center gap-2"
          : "flex flex-wrap items-center justify-between gap-x-5 gap-y-2.5",
      )}
    >
      {actions ? (
        <>
          <div
            data-lan-access-row=""
            className="flex min-w-0 flex-1 basis-72 items-center gap-2"
          >
            {serviceDot}
            {accessActions ?? (
              <span
                className="truncate text-sm font-semibold"
                title={deviceName}
              >
                {deviceName}
              </span>
            )}
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            {actions}
          </div>
        </>
      ) : (
        <>
          {serviceIdentity}
          {accessActions}
        </>
      )}

      <Dialog open={qrOpen} onOpenChange={setQrOpen}>
        <DialogContent
          data-lan-qr-dialog=""
          onCloseAutoFocus={qrFocus.restore}
          className="md:max-w-sm"
          showCloseButton={false}
        >
          <DialogLayoutHeader showCloseButton>
            <DialogTitle>
              <Trans>扫码访问</Trans>
            </DialogTitle>
          </DialogLayoutHeader>
          {accessUrl ? (
            <div
              data-lan-qr-content=""
              className="flex flex-col items-center gap-3 py-2"
            >
              {/* 二维码始终置于高对比度纯白静区底板上，保证深色模式下手机也能可靠识别。 */}
              <div className="border-border/80 rounded-xl border bg-[#ffffff] p-3.5 shadow-xs">
                <QRCodeSVG
                  value={accessUrl}
                  size={192}
                  bgColor="#ffffff"
                  fgColor="#111111"
                />
              </div>
              <p className="text-muted-foreground text-center font-mono text-xs break-all select-all">
                {status?.url}
              </p>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}
