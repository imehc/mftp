import { useLingui } from "@lingui/react/macro";
import {
  Ellipsis,
  LoaderCircle,
  Power,
  RefreshCw,
  Settings,
} from "lucide-react";
import { useRef } from "react";

import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import type { useLanTransfer } from "./use-lan-transfer";

export function LanHeaderActions({
  controller: lan,
  onStop,
}: {
  controller: ReturnType<typeof useLanTransfer>;
  onStop(): void;
}) {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const pendingAction = useRef<(() => void) | null>(null);
  const actions = [
    {
      label: lan.running ? t`停止服务` : t`启动服务`,
      icon: lan.busy ? <LoaderCircle className="animate-spin" /> : <Power />,
      disabled: lan.busy || lan.loading || !!lan.coreError,
      onClick: lan.running ? onStop : lan.start,
    },
    {
      label: t`刷新`,
      icon: <RefreshCw />,
      disabled: lan.busy || lan.loading,
      onClick: lan.refresh,
    },
    {
      label: t`局域网传输设置`,
      icon: <Settings />,
      disabled: lan.loading || !!lan.coreError,
      onClick: lan.openSettings,
    },
  ];
  if (desktop) {
    return actions.map((action, index) => (
      <Button
        key={action.label}
        density="adaptive"
        variant={
          index === 0 ? (lan.running ? "destructive" : "default") : "ghost"
        }
        size={index === 0 ? "sm" : "icon-sm"}
        aria-label={action.label}
        disabled={action.disabled}
        onClick={action.onClick}
      >
        {action.icon}
        {index === 0 && action.label}
      </Button>
    ));
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={t`更多操作`}>
          <Ellipsis />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="ui-density-adaptive"
        onCloseAutoFocus={(event) => {
          const action = pendingAction.current;
          pendingAction.current = null;
          if (!action) return;
          // 先关闭菜单再打开设置或停止确认，避免两个浮层互相抢焦点。
          event.preventDefault();
          action();
        }}
      >
        <DropdownMenuGroup>
          {actions.map((action, index) => (
            <DropdownMenuItem
              key={action.label}
              disabled={action.disabled}
              variant={index === 0 && lan.running ? "destructive" : "default"}
              onSelect={() => {
                if (index === 2 || (index === 0 && lan.running)) {
                  pendingAction.current = action.onClick;
                } else {
                  void action.onClick();
                }
              }}
            >
              {action.icon}
              {action.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
