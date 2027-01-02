import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";

import { Tabs, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { useSettingsStore } from "~/store/settings";

export type ChartFocus = "all" | "compute" | "io";

export function MonitorChartFocus({
  value: chartFocus,
  onChange: setChartFocus,
}: {
  value: ChartFocus;
  onChange: (value: ChartFocus) => void;
}) {
  const { t } = useLingui();
  const liquid = useSettingsStore((state) => state.material === "liquid");
  return liquid ? (
    <Tabs
      value={chartFocus}
      onValueChange={(value) => {
        if (value) setChartFocus(value as ChartFocus);
      }}
    >
      <TabsList size="md" aria-label={t`趋势筛选`}>
        {(
          [
            { id: "all", label: <Trans>全部</Trans> },
            { id: "compute", label: <Trans>计算</Trans> },
            { id: "io", label: <Trans>吞吐</Trans> },
          ] as const
        ).map((item) => (
          <TabsTrigger key={item.id} value={item.id}>
            {item.label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  ) : (
    <div className="flex items-center gap-1">
      {(
        [
          { id: "all", label: <Trans>全部</Trans> },
          { id: "compute", label: <Trans>计算</Trans> },
          { id: "io", label: <Trans>吞吐</Trans> },
        ] as const
      ).map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => setChartFocus(item.id)}
          className={cn(
            "min-h-9 cursor-pointer rounded-md px-3 py-1 text-xs transition-colors [-webkit-tap-highlight-color:transparent] md:min-h-0 md:px-2 md:py-0.5",
            chartFocus === item.id
              ? "bg-accent-soft text-primary font-medium"
              : "text-muted-foreground hover:bg-accent hover:text-foreground",
          )}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
