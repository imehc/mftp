import { useLingui } from "@lingui/react/macro";
import { type ReactNode, useEffect, useState } from "react";
import { toast } from "sonner";

import { describeError } from "~/lib/errors";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import { useSettingsStore } from "~/store/settings";

import { NavigationSidebarToggle } from "../NavigationSidebarToggle";
import {
  desktopWindowPlatform,
  observeWindowFullscreen,
} from "./desktop-window";
import { WindowControls } from "./WindowControls";

/** 桌面原生能力独立于侧栏的响应式布局；浏览器与移动端保留普通外壳。 */
export function DesktopWindowFrame({
  children,
  hasNavigation,
}: {
  children: ReactNode;
  hasNavigation: boolean;
}) {
  const { t } = useLingui();
  const platform = desktopWindowPlatform();
  const [fullscreen, setFullscreen] = useState(false);
  const wide = useDesktopLayout();
  const collapsed = useSettingsStore((state) => state.navCollapsed);
  const showToggle = platform && wide && hasNavigation;

  useEffect(() => {
    if (platform !== "macos") return;
    return observeWindowFullscreen(setFullscreen, (error) =>
      toast.error(describeError(error, t)),
    );
  }, [platform, t]);

  return (
    <div
      className="app-shell"
      data-material-shell=""
      data-window-chrome={platform ?? undefined}
      data-window-fullscreen={
        platform === "macos" && fullscreen ? "" : undefined
      }
      data-window-sidebar={
        showToggle ? (collapsed ? "collapsed" : "expanded") : undefined
      }
    >
      {showToggle ? (
        <div data-slot="window-sidebar-toggle">
          <NavigationSidebarToggle />
        </div>
      ) : null}
      {platform && platform !== "macos" ? <WindowControls /> : null}
      {children}
    </div>
  );
}
