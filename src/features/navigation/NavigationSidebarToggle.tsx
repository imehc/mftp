import { useLingui } from "@lingui/react/macro";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";

import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { MaterialLayer } from "~/components/liquid-glass/surface/MaterialLayer";
import { useSettingsStore } from "~/store/settings";

export function NavigationSidebarToggle() {
  const { t } = useLingui();
  const liquid = useLiquidMaterialEffects();
  const collapsed = useSettingsStore((state) => state.navCollapsed);
  const setCollapsed = useSettingsStore((state) => state.setNavCollapsed);
  return (
    <button
      type="button"
      data-slot="sidebar-toggle"
      data-material-control={liquid ? "" : undefined}
      data-tauri-drag-region="false"
      onClick={() => setCollapsed(!collapsed)}
      aria-expanded={!collapsed}
      aria-label={collapsed ? t`展开侧栏` : t`收起侧栏`}
      title={collapsed ? t`展开侧栏` : t`收起侧栏`}
      className="text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-sidebar-ring flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors outline-none focus-visible:ring-2"
    >
      {liquid ? <MaterialLayer variant="selection" /> : null}
      {collapsed ? (
        <PanelLeftOpen aria-hidden className="size-4" />
      ) : (
        <PanelLeftClose aria-hidden className="size-4" />
      )}
    </button>
  );
}
