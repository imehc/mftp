import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { MessagesSquare } from "lucide-react";
import { m } from "motion/react";

import type {
  AgentSessionsSnapshot,
  AgentSessionStorageSource,
  SessionAgent,
} from "~/bindings";
import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { MaterialLayer } from "~/components/liquid-glass/surface/MaterialLayer";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { formatBytes } from "~/lib/format";
import { INDICATOR_SPRING } from "~/lib/motion";

import { AgentIcon, availableSessionAgents } from "./agents";

export function SessionSources({
  snapshot,
  selected,
  onSelect,
  storage,
}: {
  snapshot: AgentSessionsSnapshot;
  selected: SessionAgent | "all";
  onSelect: (agent: SessionAgent | "all") => void;
  storage?: AgentSessionStorageSource[];
}) {
  const { t } = useLingui();
  const liquid = useLiquidMaterialEffects();
  const agents = availableSessionAgents(snapshot.sources, !snapshot.complete);
  const totalBytes =
    snapshot.complete &&
    storage?.every((source) => source.complete) &&
    agents.every((agent) => storage.some((source) => source.agent === agent.id))
      ? storage.reduce((total, source) => total + source.bytes, 0)
      : undefined;
  const count = snapshot.total;
  const storageSize = totalBytes === undefined ? "—" : formatBytes(totalBytes);

  return (
    <aside
      data-agent-sources=""
      className="border-border bg-canvas/55 app-scroll-safe-end hidden min-h-0 flex-col overflow-y-auto border-r p-2 select-none @[56rem]/session:flex"
    >
      <nav aria-label={t`代理来源`} className="flex flex-col gap-0.5">
        <button
          type="button"
          data-agent-source=""
          data-material-navigation-item=""
          data-material-control={liquid && selected === "all" ? "" : undefined}
          onClick={() => onSelect("all")}
          aria-pressed={selected === "all"}
          className={cn(
            "hover:bg-accent/70 focus-visible:ring-ring relative flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] transition-colors outline-none focus-visible:ring-2",
            selected === "all"
              ? "bg-accent text-foreground font-medium"
              : "text-foreground/80",
          )}
        >
          {liquid && selected === "all" ? (
            <MaterialLayer variant="selection" />
          ) : null}
          {selected === "all" ? (
            <m.span
              data-material-navigation-indicator=""
              layoutId="session-source-active-bar"
              transition={INDICATOR_SPRING}
              aria-hidden
              className="bg-primary pointer-events-none absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-full"
            />
          ) : null}
          <MessagesSquare
            aria-hidden
            className={cn(
              "size-4 shrink-0",
              selected === "all" ? "text-primary" : "text-muted-foreground",
            )}
          />
          <span className="min-w-0 flex-1">
            <Trans comment="显示所有 agent 的会话">全部会话</Trans>
          </span>
          {snapshot.complete && (
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="ml-auto flex shrink-0">
                  <span
                    className="bg-muted/80 text-muted-foreground shrink-0 rounded-full px-1.5 py-0.25 font-mono text-[11px] tabular-nums"
                    role="img"
                    aria-label={t({
                      message: `会话数量：${count}；会话存储占用：${storageSize}`,
                      comment:
                        "来源数量徽标的读屏标签，count是会话数量，storageSize是格式化存储大小或未计量占位",
                    })}
                  >
                    {snapshot.total}
                  </span>
                </span>
              </TooltipTrigger>
              <TooltipContent>{storageSize}</TooltipContent>
            </Tooltip>
          )}
        </button>

        {agents.map((agent) => {
          const source = snapshot.sources.find(
            (item) => item.agent === agent.id,
          );
          const bytes = storage?.find((item) => item.agent === agent.id)?.bytes;
          const storageSize = bytes === undefined ? "—" : formatBytes(bytes);
          const count = source?.count ?? 0;
          const active = selected === agent.id;
          return (
            <button
              key={agent.id}
              data-agent-source=""
              data-material-navigation-item=""
              data-material-control={liquid && active ? "" : undefined}
              type="button"
              className={cn(
                "agent-choice hover:bg-accent/70 focus-visible:ring-ring relative flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] transition-colors outline-none focus-visible:ring-2",
                `agent-${agent.id}`,
                !active && "text-foreground/80",
              )}
              data-selected={active}
              onClick={() => onSelect(agent.id)}
              aria-pressed={active}
            >
              {liquid && active ? <MaterialLayer variant="selection" /> : null}
              {active ? (
                <m.span
                  data-material-navigation-indicator=""
                  layoutId="session-source-active-bar"
                  transition={INDICATOR_SPRING}
                  aria-hidden
                  className="bg-primary pointer-events-none absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-full"
                />
              ) : null}
              <AgentIcon agent={agent.id} />
              <span
                data-slot="agent-source-name"
                className="min-w-0 flex-1 text-left [overflow-wrap:anywhere] whitespace-normal"
              >
                {agent.label}
              </span>
              {snapshot.complete && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span className="ml-auto flex shrink-0">
                      <span
                        className="bg-muted/80 text-muted-foreground shrink-0 rounded-full px-1.5 py-0.25 font-mono text-[11px] tabular-nums"
                        role="img"
                        aria-label={t({
                          message: `会话数量：${count}；会话存储占用：${storageSize}`,
                          comment:
                            "来源数量徽标的读屏标签，count是会话数量，storageSize是格式化存储大小或未计量占位",
                        })}
                      >
                        {count}
                      </span>
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>{storageSize}</TooltipContent>
                </Tooltip>
              )}
            </button>
          );
        })}
      </nav>
    </aside>
  );
}
