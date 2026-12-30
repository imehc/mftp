import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { Monitor, Unplug } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { HairlineList } from "~/components/workbench";
import { useSettingsStore } from "~/store/settings";
import type { LanConnectedDevice } from "~/types";

import { lanPermissionLabel } from "./labels";
import LanConfirmDialog from "./LanConfirmDialog";
import { LanDeviceGroup } from "./LanTransferMaterial";
import { useLanDialogFocus } from "./use-lan-dialog-focus";

export default function LanConnectedDevices({
  devices,
  disconnectDevice,
}: {
  devices: LanConnectedDevice[];
  disconnectDevice: (id: string) => void;
}) {
  const { t } = useLingui();
  const liquid = useSettingsStore((state) => state.material === "liquid");
  const [pending, setPending] = useState<LanConnectedDevice | null>(null);
  const pendingName = pending?.deviceName ?? "";
  const dialogFocus = useLanDialogFocus();

  return (
    <>
      <LanDeviceGroup
        title={<Trans>连接设备</Trans>}
        action={
          <span className="text-muted-foreground font-mono text-[11px] tabular-nums">
            {devices.length}
          </span>
        }
      >
        {devices.length === 0 ? (
          <p className="text-muted-foreground py-4 text-center text-xs">
            <Trans>暂无设备</Trans>
          </p>
        ) : (
          <HairlineList>
            {devices.map((device) => (
              <div
                key={device.id}
                data-lan-record=""
                className={cn(
                  "group/lan-dev flex items-center gap-2.5 py-2",
                  liquid ? "px-3.5" : "first:pt-0.5 last:pb-0.5",
                )}
              >
                <span className="bg-success/12 text-success relative flex size-7 shrink-0 items-center justify-center rounded-md">
                  <Monitor aria-hidden className="size-3.5" />
                  <span className="bg-success ring-card absolute -right-0.5 -bottom-0.5 size-2 rounded-full ring-2" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span
                      data-lan-record-title=""
                      className="truncate text-[13px] font-medium"
                    >
                      {device.deviceName}
                    </span>
                    <span className="bg-muted text-muted-foreground shrink-0 rounded px-1.5 py-0.25 text-[10.5px]">
                      {lanPermissionLabel(device.permission)}
                    </span>
                  </div>
                  <div className="text-muted-foreground mt-0.5 truncate text-[11px]">
                    <span className="font-mono">{device.ip}</span>
                    {device.currentOperation
                      ? ` · ${device.currentOperation}`
                      : ""}
                  </div>
                </div>
                <Button
                  variant={liquid ? "outline" : "ghost"}
                  size={liquid ? "icon" : "icon-xs"}
                  title={t`断开连接`}
                  aria-label={t`断开连接`}
                  className={
                    liquid
                      ? "text-muted-foreground hover:text-destructive shrink-0"
                      : "text-muted-foreground hover:text-destructive shrink-0 transition-opacity motion-reduce:transition-none md:opacity-0 md:group-focus-within/lan-dev:opacity-100 md:group-hover/lan-dev:opacity-100 pointer-coarse:opacity-100"
                  }
                  onClick={(event) => {
                    dialogFocus.remember(event.currentTarget);
                    setPending(device);
                  }}
                >
                  <Unplug />
                </Button>
              </div>
            ))}
          </HairlineList>
        )}
      </LanDeviceGroup>

      <LanConfirmDialog
        open={pending !== null}
        onCloseAutoFocus={dialogFocus.restore}
        onOpenChange={(open) => !open && setPending(null)}
        title={t`断开连接`}
        description={
          <>
            {t`断开与“${pendingName}”的连接？`}
            <span className="mt-2 block">
              <Trans>该设备需要重新连接才能继续访问。</Trans>
            </span>
            {pending?.currentOperation ? (
              <span className="mt-2 block">
                <Trans>正在进行的操作会被中断。</Trans>
              </span>
            ) : null}
          </>
        }
        confirmLabel={t`断开连接`}
        onConfirm={() => {
          if (pending) void disconnectDevice(pending.id);
        }}
      />
    </>
  );
}
