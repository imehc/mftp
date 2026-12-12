import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { Check, Copy, QrCode, Shield } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { CopyButton } from "~/components/CopyButton";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "~/components/ui/dialog";
import { DialogLayoutHeader } from "~/components/ui/dialog-layout";
import { copyPlainText } from "~/lib/clipboard";
import { describeError } from "~/lib/errors";
import type { LanTransferSettings, LanTransferStatus } from "~/types";

import { lanPermissionLabel, lanSecurityModeLabel } from "./labels";

/**
 * 局域网传输顶部一体化状态横幅：
 * 紧凑呈现运行态、安全策略、本机访问地址、一键复制确认码与深浅色均可清晰扫描的二维码。
 */
export default function LanServiceCard({
  settings,
  status,
}: {
  settings: LanTransferSettings;
  status: LanTransferStatus | null;
}) {
  const { t } = useLingui();
  const running = !!status?.running;
  const onlineConnections = running ? (status?.onlineConnections ?? 0) : 0;
  const [qrOpen, setQrOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const timerRef = useRef<number | null>(null);
  const hasCodeMode =
    running && settings.securityMode === "code" && !!status?.confirmationCode;
  // 确认码模式下通过 URL fragment 附带确认码；主题与日夜间模式已由后端实时推送，不污染访问地址。
  const accessUrl = status?.url
    ? hasCodeMode && status.confirmationCode
      ? `${status.url}#code=${encodeURIComponent(status.confirmationCode)}`
      : status.url
    : "";

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  async function copyCode() {
    if (!status?.confirmationCode) return;
    try {
      await copyPlainText(status.confirmationCode);
      setCopiedCode(true);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopiedCode(false), 1500);
    } catch (error) {
      toast.error(describeError(error, t));
    }
  }

  return (
    <section className="border-border/80 bg-canvas/55 flex shrink-0 flex-wrap items-center justify-between gap-x-5 gap-y-2.5 border-b px-3 py-2.5 md:px-4">
      <div className="flex min-w-0 items-center gap-3">
        <span
          aria-hidden
          className={cn(
            "size-2.5 shrink-0 rounded-full",
            running ? "bg-success" : "bg-muted-foreground/40",
          )}
        />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="truncate text-sm font-semibold">
              {settings.deviceName || t`局域网传输`}
            </span>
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
          {status?.url ? (
            <p className="text-muted-foreground mt-0.5 font-mono text-xs break-all select-all">
              {status.url}
            </p>
          ) : (
            <p className="text-muted-foreground mt-0.5 text-xs">
              <Trans>启动服务后自动生成局域网访问地址与二维码</Trans>
            </p>
          )}
        </div>
      </div>

      {running && status?.url ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {status.confirmationCode ? (
            <button
              type="button"
              onClick={() => void copyCode()}
              title={t`点击复制确认码`}
              aria-label={t`复制确认码`}
              className="border-border/80 bg-background hover:bg-accent/70 focus-visible:ring-ring/50 inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs transition-colors outline-none focus-visible:ring-2"
            >
              <span className="text-muted-foreground">
                <Trans>确认码</Trans>
              </span>
              <span className="text-foreground font-mono font-semibold tracking-wider tabular-nums">
                {status.confirmationCode}
              </span>
              {copiedCode ? (
                <Check className="text-success size-3 shrink-0" />
              ) : (
                <Copy className="text-muted-foreground size-3 shrink-0" />
              )}
            </button>
          ) : null}
          <CopyButton
            variant="outline"
            size="sm"
            value={accessUrl}
            showLabel
            label={t`复制地址`}
            onError={(error) => toast.error(describeError(error, t))}
          />
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={t`扫码访问`}
            title={t`扫码访问`}
            onClick={() => setQrOpen(true)}
          >
            <QrCode />
          </Button>
        </div>
      ) : null}

      <Dialog open={qrOpen} onOpenChange={setQrOpen}>
        <DialogContent className="md:max-w-sm" showCloseButton={false}>
          <DialogLayoutHeader showCloseButton>
            <DialogTitle>
              <Trans>扫码访问</Trans>
            </DialogTitle>
          </DialogLayoutHeader>
          {accessUrl ? (
            <div className="flex flex-col items-center gap-3 py-2">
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
              {hasCodeMode && status?.confirmationCode ? (
                <div className="flex flex-col items-center gap-1.5">
                  <div className="border-border/80 bg-muted/40 flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs">
                    <span className="text-muted-foreground">
                      <Trans>确认码</Trans>
                    </span>
                    <span className="font-mono text-sm font-semibold tracking-wider tabular-nums">
                      {status.confirmationCode}
                    </span>
                  </div>
                  <p className="app-description text-center">
                    <Trans>二维码已附带确认码，扫码后自动授权</Trans>
                  </p>
                </div>
              ) : null}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}
