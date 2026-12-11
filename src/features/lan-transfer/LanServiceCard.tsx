import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { QrCode } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useState } from "react";
import { toast } from "sonner";

import { CopyButton } from "~/components/CopyButton";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "~/components/ui/dialog";
import { DialogLayoutHeader } from "~/components/ui/dialog-layout";
import { describeError } from "~/lib/errors";
import type { LanTransferSettings, LanTransferStatus } from "~/types";

/** 局域网传输顶部一体化状态横幅：单行呈现运行态、本机地址、确认码、在线数与扫码。 */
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

  return (
    <section className="border-border/80 bg-canvas/55 flex shrink-0 flex-wrap items-center justify-between gap-x-6 gap-y-2.5 border-b px-3 py-3 md:px-5">
      <div className="flex min-w-0 items-center gap-3">
        <span
          aria-hidden
          className={cn(
            "size-2.5 shrink-0 rounded-full",
            running ? "bg-success" : "bg-muted-foreground/40",
          )}
        />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-sm font-semibold">
              {settings.deviceName || t`局域网传输`}
            </span>
            <span
              className={cn(
                "rounded px-1.5 py-0.5 text-[11px] font-medium",
                running
                  ? "bg-success/15 text-success"
                  : "bg-muted text-muted-foreground",
              )}
            >
              {running ? t`运行中` : t`已停止`}
            </span>
            <span className="text-muted-foreground text-xs tabular-nums">
              <Trans>{onlineConnections} 个在线连接</Trans>
            </span>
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

      <div className="flex flex-wrap items-center gap-2">
        {running && status?.confirmationCode ? (
          <div className="border-border/80 bg-background flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs">
            <span className="text-muted-foreground">
              <Trans>确认码</Trans>
            </span>
            <span className="font-mono font-semibold tabular-nums">
              {status.confirmationCode}
            </span>
          </div>
        ) : null}
        <CopyButton
          variant="outline"
          size="sm"
          value={status?.url ?? ""}
          disabled={!status?.url}
          showLabel
          label={t`复制地址`}
          onError={(error) => toast.error(describeError(error))}
        />
        <Button
          variant="outline"
          size="icon-sm"
          aria-label={t`扫码访问`}
          title={t`扫码访问`}
          disabled={!status?.url}
          onClick={() => setQrOpen(true)}
        >
          <QrCode />
        </Button>
      </div>

      <Dialog open={qrOpen} onOpenChange={setQrOpen}>
        <DialogContent className="md:max-w-sm" showCloseButton={false}>
          <DialogLayoutHeader showCloseButton>
            <DialogTitle>
              <Trans>扫码访问</Trans>
            </DialogTitle>
          </DialogLayoutHeader>
          {status?.url ? (
            <div className="flex flex-col items-center gap-3 py-2">
              <QRCodeSVG value={status.url} className="size-48" />
              <p className="text-muted-foreground font-mono text-xs break-all">
                {status.url}
              </p>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}
