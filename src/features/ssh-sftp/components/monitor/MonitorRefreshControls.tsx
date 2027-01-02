import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { ChevronDown, RefreshCw } from "lucide-react";

import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { Tabs, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import { useSettingsStore } from "~/store/settings";

import type { RefreshIntervalMs } from "./useSystemMonitor";

const INTERVAL_OPTIONS: readonly RefreshIntervalMs[] = [0, 2000, 5000, 10000];

export function MonitorRefreshButton({
  loading,
  refresh,
}: {
  loading: boolean;
  refresh: () => void;
}) {
  const { t } = useLingui();
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      title={t`刷新`}
      aria-label={t`刷新`}
      onClick={() => void refresh()}
      disabled={loading}
    >
      <RefreshCw className={loading ? "motion-safe:animate-spin" : undefined} />
    </Button>
  );
}

export function MonitorRefreshControls({
  lastUpdated,
  loading,
  intervalMs,
  setIntervalMs,
  refresh,
  showManualRefresh = true,
}: {
  lastUpdated: number | null;
  loading: boolean;
  intervalMs: RefreshIntervalMs;
  setIntervalMs: (value: RefreshIntervalMs) => void;
  refresh: () => void;
  showManualRefresh?: boolean;
}) {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const liquid = useSettingsStore((state) => state.material === "liquid");
  const updatedLabel = lastUpdated
    ? new Date(lastUpdated).toLocaleTimeString()
    : "…";
  const formatSeconds = (seconds: number) =>
    t({
      comment: "Refresh interval duration in seconds",
      message: plural({ seconds }, { one: "# 秒", other: "# 秒" }),
    });
  return (
    <div className="flex shrink-0 items-center gap-2 text-xs">
      <span
        aria-live="off"
        title={loading ? t`采集数据…` : updatedLabel}
        className="text-muted-foreground hidden w-16 shrink-0 text-right font-mono text-[11px] whitespace-nowrap tabular-nums md:inline"
      >
        {lastUpdated ? updatedLabel : "—"}
      </span>
      {desktop ? (
        <Tabs
          value={String(intervalMs)}
          onValueChange={(value) => {
            if (!value) return;
            setIntervalMs(Number(value) as RefreshIntervalMs);
          }}
          className="gap-0"
        >
          <TabsList
            size={liquid ? "md" : undefined}
            aria-label={t`刷新间隔`}
            className="h-7.5 p-0.5"
          >
            {INTERVAL_OPTIONS.map((ms) => (
              <TabsTrigger
                key={ms}
                value={String(ms)}
                className="px-2 text-xs whitespace-nowrap tabular-nums"
              >
                {ms === 0
                  ? t({
                      context: "state",
                      comment:
                        "Option that turns automatic monitor refresh off",
                      message: "关闭",
                    })
                  : formatSeconds(ms / 1000)}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      ) : (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="xs"
              aria-label={t`刷新间隔`}
              className="text-muted-foreground gap-1 px-2 font-mono text-xs tabular-nums"
            >
              <span>
                {intervalMs === 0
                  ? t({
                      context: "state",
                      comment:
                        "Option that turns automatic monitor refresh off",
                      message: "关闭",
                    })
                  : formatSeconds(intervalMs / 1000)}
              </span>
              <ChevronDown aria-hidden className="size-3" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuRadioGroup
              value={String(intervalMs)}
              onValueChange={(value) =>
                setIntervalMs(Number(value) as RefreshIntervalMs)
              }
            >
              {INTERVAL_OPTIONS.map((ms) => (
                <DropdownMenuRadioItem key={ms} value={String(ms)}>
                  {ms === 0
                    ? t({
                        context: "state",
                        comment:
                          "Option that turns automatic monitor refresh off",
                        message: "关闭",
                      })
                    : formatSeconds(ms / 1000)}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {showManualRefresh ? (
        <MonitorRefreshButton loading={loading} refresh={refresh} />
      ) : null}
    </div>
  );
}
