import { Trans, useLingui } from "@lingui/react/macro";
import { ShieldAlert } from "lucide-react";
import { useState } from "react";

import { ToolPageHeader } from "~/components/ToolPageHeader";
import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { SplitWorkbench, StateView } from "~/components/workbench";
import { describeError } from "~/lib/errors";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import LanConfirmDialog from "./LanConfirmDialog";
import LanConnectedDevices from "./LanConnectedDevices";
import LanDiscoveredDevicesPanel from "./LanDiscoveredDevicesPanel";
import { LanHeaderActions } from "./LanHeaderActions";
import LanPendingAuthRequestsPanel from "./LanPendingAuthRequestsPanel";
import LanServiceCard from "./LanServiceCard";
import LanSharedDirsSection from "./LanSharedDirsSection";
import LanShareDialog from "./LanShareDialog";
import LanTransferActivity from "./LanTransferActivity";
import LanTransferSettingsDialog from "./LanTransferSettingsDialog";
import { useLanTransfer } from "./use-lan-transfer";

/**
 * 局域网传输（一体化控制台布局）：
 * 顶部单行实时状态横幅 + 下方双栏工作区（左：设备雷达与授权，右：共享目录 / 实时传输）。
 */
export default function LanTransferTool() {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const lan = useLanTransfer();
  const [stopOpen, setStopOpen] = useState(false);
  const [rightTab, setRightTab] = useState<"shares" | "activity">("shares");
  const [mobileTab, setMobileTab] = useState<"devices" | "shares" | "activity">(
    "devices",
  );
  const bindHost = lan.settings.bindHost;

  return (
    <main
      data-bottom-inset="scroll"
      className="ui-density-adaptive bg-background text-foreground flex h-full min-h-0 flex-col overflow-hidden"
    >
      <ToolPageHeader
        title={<Trans>局域网传输</Trans>}
        trailing={
          <LanHeaderActions controller={lan} onStop={() => setStopOpen(true)} />
        }
      />

      {lan.coreError || lan.secondaryError || lan.runtimeError ? (
        <div className="border-border shrink-0 border-b px-3 py-2 md:px-5">
          <Alert variant="destructive">
            <AlertTitle>
              <Trans>读取失败</Trans>
            </AlertTitle>
            <AlertDescription className="flex items-center justify-between gap-2">
              <span>
                {describeError(
                  lan.coreError ?? lan.secondaryError ?? lan.runtimeError,
                  t,
                )}
              </span>
              <Button
                variant="outline"
                size="xs"
                onClick={lan.refresh}
                disabled={lan.busy || lan.loading}
              >
                <Trans>重试</Trans>
              </Button>
            </AlertDescription>
          </Alert>
        </div>
      ) : null}

      {lan.status ? (
        <>
          <LanServiceCard settings={lan.settings} status={lan.status} />

          {lan.bindHostUnavailable ? (
            <div className="border-border shrink-0 border-b px-3 py-2 md:px-5">
              <Alert variant="destructive">
                <ShieldAlert />
                <AlertTitle>
                  <Trans>绑定 IP 不可用</Trans>
                </AlertTitle>
                <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <Trans>
                      当前配置的 {bindHost}{" "}
                      不在可用网卡列表中，访问地址可能失效。
                    </Trans>
                  </span>
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={lan.switchBindAuto}
                    disabled={lan.busy || lan.loading || !!lan.coreError}
                  >
                    <Trans>改为自动选择</Trans>
                  </Button>
                </AlertDescription>
              </Alert>
            </div>
          ) : null}

          {desktop ? (
            <SplitWorkbench
              masterWidth="lg"
              masterClassName="md:w-1/2 lg:w-[46%]"
              master={
                <div className="app-scroll-safe-end flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3 md:p-4">
                  {lan.authRequests.length > 0 ? (
                    <LanPendingAuthRequestsPanel
                      requests={lan.authRequests}
                      refreshing={lan.busy}
                      refresh={lan.refreshAuthRequests}
                      approve={lan.approveAuthRequest}
                      reject={lan.rejectAuthRequest}
                    />
                  ) : null}
                  <LanConnectedDevices
                    devices={lan.devices}
                    disconnectDevice={lan.disconnectDevice}
                  />
                  <LanDiscoveredDevicesPanel
                    error={lan.discoveryError}
                    devices={lan.discoveredDevices}
                    discovering={lan.discovering}
                    refresh={lan.refreshDiscovery}
                    openDevice={lan.openDiscoveredDevice}
                  />
                </div>
              }
              detail={
                <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                  <div className="border-border/80 flex shrink-0 items-center justify-between border-b px-3 md:px-4">
                    <Tabs
                      value={rightTab}
                      onValueChange={(value) =>
                        setRightTab(value as "shares" | "activity")
                      }
                      className="gap-0"
                    >
                      <TabsList variant="line" className="h-10">
                        <TabsTrigger value="shares" className="gap-1.5 text-xs">
                          <Trans>共享目录</Trans>
                          <span className="text-muted-foreground tabular-nums">
                            {lan.shares.length}
                          </span>
                        </TabsTrigger>
                        <TabsTrigger
                          value="activity"
                          className="gap-1.5 text-xs"
                        >
                          <Trans>传输活动</Trans>
                          <span className="text-muted-foreground tabular-nums">
                            {lan.tasks.length}
                          </span>
                        </TabsTrigger>
                      </TabsList>
                    </Tabs>
                  </div>
                  <div className="app-scroll-safe-end min-h-0 flex-1 overflow-y-auto p-3 md:p-4">
                    {rightTab === "shares" ? (
                      <LanSharedDirsSection
                        shares={lan.shares}
                        running={lan.running}
                        openShare={() => lan.setShareOpen(true)}
                        deleteShare={lan.deleteShare}
                      />
                    ) : (
                      <LanTransferActivity
                        tasks={lan.tasks}
                        cancelTask={lan.cancelTask}
                      />
                    )}
                  </div>
                </div>
              }
            />
          ) : (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <div className="border-border/80 shrink-0 border-b px-3">
                <Tabs
                  value={mobileTab}
                  onValueChange={(value) =>
                    setMobileTab(value as "devices" | "shares" | "activity")
                  }
                  className="gap-0"
                >
                  <TabsList variant="line" className="h-10 w-full">
                    <TabsTrigger value="devices" className="gap-1 text-xs">
                      <Trans>设备</Trans>
                      <span className="text-muted-foreground tabular-nums">
                        {lan.devices.length + lan.discoveredDevices.length}
                      </span>
                    </TabsTrigger>
                    <TabsTrigger value="shares" className="gap-1 text-xs">
                      <Trans>共享目录</Trans>
                      <span className="text-muted-foreground tabular-nums">
                        {lan.shares.length}
                      </span>
                    </TabsTrigger>
                    <TabsTrigger value="activity" className="gap-1 text-xs">
                      <Trans>传输活动</Trans>
                      <span className="text-muted-foreground tabular-nums">
                        {lan.tasks.length}
                      </span>
                    </TabsTrigger>
                  </TabsList>
                </Tabs>
              </div>
              <div className="app-scroll-safe-end flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
                {mobileTab === "devices" ? (
                  <>
                    {lan.authRequests.length > 0 ? (
                      <LanPendingAuthRequestsPanel
                        requests={lan.authRequests}
                        refreshing={lan.busy}
                        refresh={lan.refreshAuthRequests}
                        approve={lan.approveAuthRequest}
                        reject={lan.rejectAuthRequest}
                      />
                    ) : null}
                    <LanConnectedDevices
                      devices={lan.devices}
                      disconnectDevice={lan.disconnectDevice}
                    />
                    <LanDiscoveredDevicesPanel
                      error={lan.discoveryError}
                      devices={lan.discoveredDevices}
                      discovering={lan.discovering}
                      refresh={lan.refreshDiscovery}
                      openDevice={lan.openDiscoveredDevice}
                    />
                  </>
                ) : mobileTab === "shares" ? (
                  <LanSharedDirsSection
                    shares={lan.shares}
                    running={lan.running}
                    openShare={() => lan.setShareOpen(true)}
                    deleteShare={lan.deleteShare}
                  />
                ) : (
                  <LanTransferActivity
                    tasks={lan.tasks}
                    cancelTask={lan.cancelTask}
                  />
                )}
              </div>
            </div>
          )}
        </>
      ) : lan.loading ? (
        <StateView
          kind="loading"
          className="flex-1"
          title={<Trans>加载中</Trans>}
        />
      ) : null}

      <LanTransferSettingsDialog
        open={lan.settingsOpen}
        onOpenChange={lan.setSettingsOpen}
        settings={lan.settings}
        addresses={lan.addresses}
        trustedDevices={lan.trustedDevices}
        running={lan.running}
        busy={lan.busy}
        chooseDownloadDir={lan.chooseDownloadDir}
        addTrustedDevice={lan.addTrustedDevice}
        deleteTrustedDevice={lan.deleteTrustedDevice}
        saveSettings={lan.saveSettings}
      />
      <LanShareDialog
        open={lan.shareOpen}
        onOpenChange={lan.setShareOpen}
        busy={lan.busy}
        onAdd={lan.addShare}
      />
      <LanConfirmDialog
        open={stopOpen}
        onOpenChange={setStopOpen}
        title={t`停止服务`}
        description={
          <Trans>停止后，进行中的传输会被中断，已连接设备会断开。</Trans>
        }
        confirmLabel={t`停止服务`}
        onConfirm={() => void lan.stop()}
      />
    </main>
  );
}
