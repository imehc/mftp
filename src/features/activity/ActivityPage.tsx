import { Trans, useLingui } from "@lingui/react/macro";
import {
  useCanGoBack,
  useNavigate,
  useRouter,
  useSearch,
} from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { useEffect, useRef } from "react";
import { toast } from "sonner";

import { ToolPageHeader } from "~/components/ToolPageHeader";
import { Button } from "~/components/ui/button";
import { withLiquidPage } from "~/components/workbench/LiquidPageScope";
import { previousAppLocation } from "~/features/navigation/back-history";
import { runMobileBackTransition } from "~/features/navigation/mobile-back-transition";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import { useSettingsStore } from "~/store/settings";

import { useActivityViewStore } from "./activity-view-store";
import { ActivityCenter } from "./ActivityCenter";
import { ActivityMaterial } from "./ActivityMaterial";
import { useActivityExecutionLogs } from "./ActivityProvider";
import { hasExecutionLogContent } from "./logs/execution-log-content";
import ExecutionLogDetailView from "./logs/ExecutionLogDetailView";
import HistoryLogDetailView from "./logs/HistoryLogDetailView";
import { useActivityLogs } from "./logs/use-activity-logs";

function ActivityPage() {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const liquid = useSettingsStore((state) => state.material === "liquid");
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const search = useSearch({ from: "/activity" });
  const navigate = useNavigate({ from: "/activity" });
  const savedTab = useActivityViewStore((state) => state.tab);
  const setTab = useActivityViewStore((state) => state.setTab);
  const tab = search.tab ?? savedTab;
  const logs = useActivityExecutionLogs();
  const history = useActivityLogs({
    enabled: tab === "logs" || !!search.operation || !!search.history,
  });
  const unavailableOperation = useRef<string | null>(null);
  const summary = history.logs.find((item) =>
    search.history
      ? item.id === search.history
      : !!search.operation && item.operationId === search.operation,
  );
  const operation = logs.operations.find(
    (item) => item.id === (search.operation ?? summary?.operationId),
  );
  const selected =
    operation && (summary || hasExecutionLogContent(operation))
      ? operation
      : null;
  const requested = search.operation ?? search.history;
  // 页签只重绑滚动节点，公共材质保持就绪，新增控件独立等待绘制。
  const generation = `${
    selected
      ? "execution:" + selected.id
      : summary
        ? "history:" + summary.id
        : "center"
  }:${desktop ? "desktop" : "mobile"}`;

  const closeDetail = (event?: { detail: number }) => {
    const back = canGoBack && router.state.location.state.activityLogDetail;
    const href = back
      ? previousAppLocation(router.history)?.href
      : router.buildLocation({ to: "/activity", search: { tab: "logs" } }).href;
    runMobileBackTransition(
      router,
      href ?? "/activity",
      () => {
        if (back) router.history.back();
        else
          return navigate({
            search: { tab: "logs" },
            replace: true,
            state: { activityLogDetail: false },
          });
      },
      (event?.detail ?? 0) > 0,
    );
  };

  useEffect(() => {
    setTab(tab);
  }, [tab, setTab]);
  useEffect(() => {
    if (!requested) {
      unavailableOperation.current = null;
      return;
    }
    if (
      logs.loading ||
      logs.error ||
      history.loading ||
      history.error ||
      selected ||
      summary ||
      unavailableOperation.current === requested
    )
      return;
    unavailableOperation.current = requested;
    toast(
      t({
        comment:
          "日志链接不在当前有界列表或内存记录中，不能断言数据库中也已删除",
        message: "当前列表中未找到这条记录",
      }),
    );
    void navigate({ search: { tab: "logs" }, replace: true });
  }, [
    requested,
    logs.loading,
    logs.error,
    history.loading,
    history.error,
    selected,
    summary,
    navigate,
    t,
  ]);
  return (
    <ActivityMaterial
      generation={generation}
      scrollGeneration={`${generation}:${tab}`}
    >
      {selected ? (
        <ExecutionLogDetailView
          key={selected.id}
          operation={selected}
          onBack={closeDetail}
          history={summary}
          historyError={history.error}
        />
      ) : summary ? (
        <HistoryLogDetailView
          log={summary}
          controller={history}
          execution={logs}
          onBack={closeDetail}
        />
      ) : (
        <>
          <ToolPageHeader
            liquidToolbar
            desktopMode="title-only"
            showHome={false}
            showActivity={false}
            title={<Trans>活动</Trans>}
            leading={
              <Button
                variant={liquid ? "outline" : "ghost"}
                data-material-paint-region=""
                size="icon-sm"
                className="md:hidden"
                aria-label={t`返回`}
                onClick={(event) => {
                  if (requested) {
                    closeDetail(event);
                    return;
                  }
                  runMobileBackTransition(
                    router,
                    previousAppLocation(router.history)?.href ?? "/",
                    () => {
                      if (canGoBack) router.history.back();
                      else return router.navigate({ to: "/" });
                    },
                    event.detail > 0,
                  );
                }}
              >
                <ArrowLeft />
              </Button>
            }
          />
          <div
            data-activity-workspace=""
            data-material-paint-region=""
            className="flex min-h-0 flex-1 flex-col overflow-hidden"
          >
            <ActivityCenter
              tab={tab}
              history={history}
              onTabChange={(next) => {
                setTab(next);
                void navigate({ search: { tab: next }, replace: true });
              }}
            />
          </div>
        </>
      )}
    </ActivityMaterial>
  );
}

export default withLiquidPage(ActivityPage);
