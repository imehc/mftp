import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { ExternalLink, MonitorSmartphone, RefreshCw } from "lucide-react";

import { Button } from "~/components/ui/button";
import { HairlineList, InlineErrorBanner } from "~/components/workbench";
import { formatRelativeTime } from "~/features/lan-transfer/relative-time";
import { describeError } from "~/lib/errors";
import { useSettingsStore } from "~/store/settings";
import type { AppError, LanDiscoveredDevice } from "~/types";

import { LanDeviceGroup } from "./LanTransferMaterial";

interface Props {
  error: AppError | null;
  devices: LanDiscoveredDevice[];
  discovering: boolean;
  refresh: () => void;
  openDevice: (device: LanDiscoveredDevice) => void;
}

export default function LanDiscoveredDevicesPanel({
  error,
  devices,
  discovering,
  refresh,
  openDevice,
}: Props) {
  const { t } = useLingui();
  const liquid = useSettingsStore((state) => state.material === "liquid");

  return (
    <LanDeviceGroup
      title={<Trans>附近设备</Trans>}
      action={
        <Button
          variant={liquid ? "outline" : "ghost"}
          size={liquid ? "icon" : "icon-xs"}
          title={t`刷新`}
          aria-label={t`刷新`}
          onClick={refresh}
          disabled={discovering}
        >
          <RefreshCw
            className={discovering ? "motion-safe:animate-spin" : undefined}
            aria-hidden
          />
        </Button>
      }
    >
      {error ? (
        <InlineErrorBanner className="mb-2">
          {describeError(error, t)}
        </InlineErrorBanner>
      ) : null}

      {devices.length === 0 && !error ? (
        <p className="text-muted-foreground py-4 text-center text-xs">
          <Trans>暂无发现设备</Trans>
        </p>
      ) : (
        <HairlineList>
          {devices.map((device) => (
            <button
              key={device.id}
              data-lan-record=""
              data-lan-discovered=""
              type="button"
              disabled={!device.online}
              onClick={() => openDevice(device)}
              className={cn(
                "group/discovered flex items-center gap-2.5 py-2 text-left transition-colors outline-none",
                liquid
                  ? "w-full px-3.5"
                  : "-mx-1.5 rounded-lg px-1.5 first:mt-0.5",
                device.online
                  ? "hover:bg-accent/60 cursor-pointer"
                  : "cursor-not-allowed opacity-55",
              )}
            >
              <span
                className={cn(
                  "relative flex size-7 shrink-0 items-center justify-center rounded-md",
                  device.online
                    ? "bg-primary/10 text-primary"
                    : "bg-muted text-muted-foreground",
                )}
              >
                <MonitorSmartphone aria-hidden className="size-3.5" />
                {device.online ? (
                  <span className="bg-success ring-card absolute -right-0.5 -bottom-0.5 size-2 rounded-full ring-2" />
                ) : null}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span
                    data-lan-record-title=""
                    className="truncate text-[13px] font-medium"
                  >
                    {device.deviceName}
                  </span>
                  <span
                    className={cn(
                      "shrink-0 rounded px-1.5 py-0.25 text-[10.5px]",
                      device.online
                        ? "bg-success/12 text-success"
                        : "bg-muted text-muted-foreground",
                    )}
                  >
                    {device.online ? t`在线` : t`离线`}
                  </span>
                </div>
                <div className="text-muted-foreground mt-0.5 truncate text-[11px]">
                  <span className="font-mono">
                    {device.ip}:{device.port}
                  </span>
                  {" · "}
                  {formatRelativeTime(device.lastSeen, {
                    justNowThresholdMs: 10_000,
                  })}
                </div>
              </div>
              {device.online ? (
                liquid ? (
                  <Button asChild variant="outline" size="icon">
                    <span aria-hidden className="pointer-events-none">
                      <ExternalLink />
                    </span>
                  </Button>
                ) : (
                  <ExternalLink
                    aria-hidden
                    className="text-muted-foreground group-hover/discovered:text-foreground size-3.5 shrink-0 transition-colors"
                  />
                )
              ) : null}
            </button>
          ))}
        </HairlineList>
      )}
    </LanDeviceGroup>
  );
}
