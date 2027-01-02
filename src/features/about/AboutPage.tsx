import SettingsPage from "~/features/settings/SettingsPage";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import AboutPanel from "./AboutPanel";

export default function AboutPage() {
  const desktop = useDesktopLayout();
  // 桌面端直接复用设置二级侧边栏壳体，保持二级侧栏常驻可见。
  if (desktop) return <SettingsPage returnContext={{ panel: "about" }} />;
  return (
    <main
      data-settings-scroll-shell=""
      data-bottom-inset="scroll"
      className="ui-density-adaptive bg-background text-foreground flex h-full min-h-0 flex-col overflow-hidden"
    >
      <AboutPanel />
    </main>
  );
}
