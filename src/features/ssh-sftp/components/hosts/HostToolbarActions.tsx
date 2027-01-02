import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { Ellipsis, KeyRound, Plus } from "lucide-react";

import { ActionGroup, ActionGroupItem } from "~/components/ui/action-group";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";

/** 桌面液态主机栏固定保留新建入口，次要动作和状态筛选共用更多菜单。 */
export function HostToolbarActions({
  scope,
  hostCount,
  connectedCount,
  onScopeChange,
  onCreateHost,
  onOpenKeys,
}: {
  scope: "all" | "connected";
  hostCount: number;
  connectedCount: number;
  onScopeChange: (scope: "all" | "connected") => void;
  onCreateHost: () => void;
  onOpenKeys: () => void;
}) {
  const { t } = useLingui();
  const filtered = scope === "connected";
  const moreLabel = filtered
    ? t`更多主机操作，当前仅显示已连接主机`
    : t`更多主机操作`;

  return (
    <DropdownMenu>
      <ActionGroup aria-label={t`主机操作`}>
        <Tooltip liquidMode="essential">
          <TooltipTrigger asChild>
            <ActionGroupItem
              size="icon-sm"
              aria-label={t`新建主机`}
              onClick={onCreateHost}
            >
              <Plus aria-hidden />
            </ActionGroupItem>
          </TooltipTrigger>
          <TooltipContent side="bottom">
            <Trans>新建主机</Trans>
          </TooltipContent>
        </Tooltip>
        <Tooltip liquidMode="essential">
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              <ActionGroupItem
                size="icon-sm"
                aria-label={moreLabel}
                className={cn("relative", filtered && "text-primary")}
              >
                <Ellipsis aria-hidden />
                {filtered ? (
                  <span
                    aria-hidden
                    data-ssh-host-filter-active=""
                    className="bg-primary absolute top-1 right-1 size-1 rounded-full"
                  />
                ) : null}
              </ActionGroupItem>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent side="bottom">{moreLabel}</TooltipContent>
        </Tooltip>
      </ActionGroup>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={onOpenKeys}>
          <KeyRound aria-hidden />
          <Trans>密钥管理</Trans>
        </DropdownMenuItem>
        {connectedCount > 0 ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>
              <Trans>主机筛选</Trans>
            </DropdownMenuLabel>
            <DropdownMenuRadioGroup
              aria-label={t`主机筛选`}
              value={scope}
              onValueChange={(value) => {
                if (value === "all" || value === "connected") {
                  onScopeChange(value);
                }
              }}
            >
              <DropdownMenuRadioItem value="all">
                <Trans>全部</Trans>
                <span className="ml-auto tabular-nums">{hostCount}</span>
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="connected">
                <Trans>已连接</Trans>
                <span className="ml-auto tabular-nums">{connectedCount}</span>
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
