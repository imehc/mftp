import { Trans, useLingui } from "@lingui/react/macro";
import { Plus } from "lucide-react";
import { useState } from "react";

import { ToolPageHeader } from "~/components/ToolPageHeader";
import { Button } from "~/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "~/components/ui/tabs";
import {
  InlineErrorBanner,
  SplitWorkbench,
  StateView,
} from "~/components/workbench";
import { withLiquidPage } from "~/components/workbench/LiquidPageScope";
import { describeError } from "~/lib/errors";
import { isDesktopPlatform } from "~/lib/platform";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import { useSettingsStore } from "~/store/settings";

import LanConfirmDialog from "./LanConfirmDialog";
import LanConnectedDevices from "./LanConnectedDevices";
import LanDiscoveredDevicesPanel from "./LanDiscoveredDevicesPanel";
import { LanHeaderActions } from "./LanHeaderActions";
import LanPendingAuthRequestsPanel from "./LanPendingAuthRequestsPanel";
import LanServiceCard from "./LanServiceCard";
import LanSharedDirsSection from "./LanSharedDirsSection";
import LanShareDialog from "./LanShareDialog";
import LanTransferActivity from "./LanTransferActivity";
import {
  LanMasterScrollEdges,
  LanScrollPane,
  LanTransferMaterial,
} from "./LanTransferMaterial";
import LanTransferSettingsDialog from "./LanTransferSettingsDialog";
import { useLanDialogFocus } from "./use-lan-dialog-focus";
import { useLanTransfer } from "./use-lan-transfer";

/**
 * 局域网传输（一体化控制台布局）：
 * 顶部单行实时状态横幅 + 下方主从工作区（左：待授权与设备雷达，右：共享目录 / 传输活动）。
 */
function LanTransferTool() {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const liquid = useSettingsStore((state) => state.material === "liquid");
  const compactHeader = liquid && isDesktopPlatform();
  const lan = useLanTransfer();
  const [stopOpen, setStopOpen] = useState(false);
  const [rightTab, setRightTab] = useState<"shares" | "activity">("shares");
  const [mobileTab, setMobileTab] = useState<"devices" | "shares" | "activity">(
    "devices",
  );
  const bindHost = lan.settings.bindHost;
  const pageError = lan.coreError ?? lan.secondaryError ?? lan.runtimeError;
  const hasPendingAuth = lan.authRequests.length > 0;
  const dialogFocus = useLanDialogFocus();
  const pageActions = (
    <span
      className="contents"
      data-lan-page-actions=""
      data-material-paint-region=""
    >
      <LanHeaderActions
        controller={lan}
        onOpenDialog={dialogFocus.remember}
        onStop={() => setStopOpen(true)}
      />
    </span>
  );

  function openShare(event?: { currentTarget: EventTarget | null }) {
    dialogFocus.remember(event?.currentTarget ?? document.activeElement);
    lan.setShareOpen(true);
  }

  return (
    <LanTransferMaterial>
      {compactHeader ? (
        <>
          <h1 className="sr-only">
            <Trans>局域网传输</Trans>
          </h1>
          {!lan.status ? (
            <div
              data-lan-fixed=""
              data-window-toolbar=""
              data-liquid-toolbar=""
              className="flex shrink-0 items-center justify-end gap-2 px-4 py-2.5"
            >
              {pageActions}
            </div>
          ) : null}
        </>
      ) : (
        <ToolPageHeader
          liquidToolbar
          title={<Trans>局域网传输</Trans>}
          trailing={pageActions}
        />
      )}

      {pageError ? (
        <div
          data-lan-fixed=""
          className="border-border/70 shrink-0 border-b px-3 py-2 md:px-4"
        >
          <InlineErrorBanner
            action={
              <Button
                variant="outline"
                size="xs"
                onClick={lan.refresh}
                disabled={lan.busy || lan.loading}
              >
                <Trans>重试</Trans>
              </Button>
            }
          >
            {describeError(pageError, t)}
          </InlineErrorBanner>
        </div>
      ) : null}

      {lan.status ? (
        <>
          <LanServiceCard
            settings={lan.settings}
            status={lan.status}
            actions={compactHeader ? pageActions : undefined}
          />

          {lan.bindHostUnavailable ? (
            <div
              data-lan-fixed=""
              className="border-border/70 shrink-0 border-b px-3 py-2 md:px-4"
            >
              <InlineErrorBanner
                action={
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={lan.switchBindAuto}
                    disabled={lan.busy || lan.loading || !!lan.coreError}
                  >
                    <Trans>改为自动选择</Trans>
                  </Button>
                }
              >
                <Trans>
                  当前配置的 {bindHost} 不在可用网卡列表中，访问地址可能失效。
                </Trans>
              </InlineErrorBanner>
            </div>
          ) : null}

          {desktop ? (
            <SplitWorkbench
              className="lan-workspace"
              masterWidth="lg"
              masterClassName="md:w-[44%] lg:w-[42%]"
              master={
                <>
                  <div
                    data-lan-master-scroller=""
                    data-material-paint-region=""
                    className="app-scroll-safe-end flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3 md:p-4"
                  >
                    {hasPendingAuth ? (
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
                  <LanMasterScrollEdges />
                </>
              }
              detail={
                <LanScrollPane
                  generation={rightTab}
                  className="flex min-h-0 flex-1 flex-col overflow-hidden"
                >
                  <div
                    data-lan-pane-fixed=""
                    data-material-paint-region=""
                    className="border-border/80 flex h-11 shrink-0 items-center justify-between gap-2 border-b px-3 md:px-4"
                  >
                    <Tabs
                      value={rightTab}
                      onValueChange={(value) =>
                        setRightTab(value as "shares" | "activity")
                      }
                      className="gap-0"
                    >
                      <TabsList
                        variant={liquid ? "default" : "line"}
                        size={liquid ? "sm" : undefined}
                        className={liquid ? undefined : "h-11"}
                      >
                        <TabsTrigger value="shares" className="gap-1.5 text-xs">
                          <Trans>共享目录</Trans>
                          <span className="text-muted-foreground font-mono text-[11px] tabular-nums">
                            {lan.shares.length}
                          </span>
                        </TabsTrigger>
                        <TabsTrigger
                          value="activity"
                          className="gap-1.5 text-xs"
                        >
                          <Trans>传输活动</Trans>
                          <span className="text-muted-foreground font-mono text-[11px] tabular-nums">
                            {lan.tasks.length}
                          </span>
                        </TabsTrigger>
                      </TabsList>
                    </Tabs>
                    {rightTab === "shares" ? (
                      <Button variant="soft" size="xs" onClick={openShare}>
                        <Plus data-icon="inline-start" />
                        <Trans>添加</Trans>
                      </Button>
                    ) : null}
                  </div>
                  <div
                    data-lan-pane-scroller=""
                    data-material-paint-region=""
                    className="app-scroll-safe-end min-h-0 flex-1 overflow-y-auto p-3 md:p-4"
                  >
                    {rightTab === "shares" ? (
                      <LanSharedDirsSection
                        shares={lan.shares}
                        running={lan.running}
                        openShare={openShare}
                        deleteShare={lan.deleteShare}
                      />
                    ) : (
                      <LanTransferActivity
                        tasks={lan.tasks}
                        cancelTask={lan.cancelTask}
                      />
                    )}
                  </div>
                </LanScrollPane>
              }
            />
          ) : (
            <LanScrollPane
              generation={mobileTab}
              className="lan-workspace flex min-h-0 flex-1 flex-col overflow-hidden"
            >
              <div
                data-lan-pane-fixed=""
                data-material-paint-region=""
                className="border-border/80 flex shrink-0 items-center justify-between gap-2 border-b px-3"
              >
                <Tabs
                  value={mobileTab}
                  onValueChange={(value) =>
                    setMobileTab(value as "devices" | "shares" | "activity")
                  }
                  className="min-w-0 flex-1 gap-0"
                >
                  <TabsList
                    variant={liquid ? "default" : "line"}
                    size={liquid ? "md" : undefined}
                    className={liquid ? "w-full" : "h-10 w-full"}
                  >
                    <TabsTrigger value="devices" className="gap-1 text-xs">
                      {hasPendingAuth ? (
                        <span className="bg-warning size-1.5 rounded-full" />
                      ) : null}
                      <Trans>设备</Trans>
                      <span className="text-muted-foreground font-mono text-[11px] tabular-nums">
                        {lan.devices.length + lan.discoveredDevices.length}
                      </span>
                    </TabsTrigger>
                    <TabsTrigger value="shares" className="gap-1 text-xs">
                      <Trans>共享目录</Trans>
                      <span className="text-muted-foreground font-mono text-[11px] tabular-nums">
                        {lan.shares.length}
                      </span>
                    </TabsTrigger>
                    <TabsTrigger value="activity" className="gap-1 text-xs">
                      <Trans>传输活动</Trans>
                      <span className="text-muted-foreground font-mono text-[11px] tabular-nums">
                        {lan.tasks.length}
                      </span>
                    </TabsTrigger>
                  </TabsList>
                </Tabs>
                {mobileTab === "shares" ? (
                  <Button variant="soft" size="xs" onClick={openShare}>
                    <Plus data-icon="inline-start" />
                    <Trans>添加</Trans>
                  </Button>
                ) : null}
              </div>
              <div
                data-lan-pane-scroller=""
                data-material-paint-region=""
                className="app-scroll-safe-end flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3"
              >
                {mobileTab === "devices" ? (
                  <>
                    {hasPendingAuth ? (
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
                    openShare={openShare}
                    deleteShare={lan.deleteShare}
                  />
                ) : (
                  <LanTransferActivity
                    tasks={lan.tasks}
                    cancelTask={lan.cancelTask}
                  />
                )}
              </div>
            </LanScrollPane>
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
        onCloseAutoFocus={dialogFocus.restore}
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
        onCloseAutoFocus={dialogFocus.restore}
        open={lan.shareOpen}
        onOpenChange={lan.setShareOpen}
        busy={lan.busy}
        onAdd={lan.addShare}
      />
      <LanConfirmDialog
        onCloseAutoFocus={dialogFocus.restore}
        open={stopOpen}
        onOpenChange={setStopOpen}
        title={t`停止服务`}
        description={
          <Trans>停止后，进行中的传输会被中断，已连接设备会断开。</Trans>
        }
        confirmLabel={t`停止服务`}
        onConfirm={() => void lan.stop()}
      />
    </LanTransferMaterial>
  );
}

export default withLiquidPage(LanTransferTool);
