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
  const toggleAction = {
    label: lan.running ? t`停止服务` : t`启动服务`,
    icon: lan.busy ? (
      <LoaderCircle className="motion-safe:animate-spin" />
    ) : (
      <Power />
    ),
    disabled: lan.busy || lan.loading || !!lan.coreError,
    onClick: lan.running ? onStop : lan.start,
  };
  const secondaryActions = [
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
  const toggleButton = (
    <Button
      variant={lan.running ? "destructive" : "soft"}
      size="sm"
      aria-label={toggleAction.label}
      disabled={toggleAction.disabled}
      onClick={toggleAction.onClick}
    >
      {toggleAction.icon}
      {toggleAction.label}
    </Button>
  );

  if (desktop) {
    return (
      <>
        {toggleButton}
        {secondaryActions.map((action) => (
          <Button
            key={action.label}
            variant="ghost"
            size="icon-sm"
            aria-label={action.label}
            title={action.label}
            disabled={action.disabled}
            onClick={action.onClick}
          >
            {action.icon}
          </Button>
        ))}
      </>
    );
  }

  return (
    <div className="flex items-center gap-1">
      {toggleButton}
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
            // 先关闭菜单再打开设置弹窗，避免两个浮层互相抢焦点。
            event.preventDefault();
            action();
          }}
        >
          <DropdownMenuGroup>
            {secondaryActions.map((action, index) => (
              <DropdownMenuItem
                key={action.label}
                disabled={action.disabled}
                onSelect={() => {
                  if (index === 1) {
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
    </div>
  );
}
