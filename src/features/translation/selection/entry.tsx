import "~/App.css";

import { ThemeProvider } from "next-themes";
import { createRoot } from "react-dom/client";

import QueryProvider from "~/app/QueryProvider";
import { AppI18nProvider } from "~/i18n/I18nProvider";
import { restoreStoredAppearance } from "~/lib/initial-appearance";
import { useSettingsStore } from "~/store/settings";

import { SelectionPanel } from "./SelectionPanel";

restoreStoredAppearance();
// 两个 WebView 各有自己的内存状态，主窗口修改偏好后同步浮窗。
window.addEventListener("storage", (event) => {
  if (event.key === "mftp-settings" || event.key === null) {
    void useSettingsStore.persist.rehydrate();
    restoreStoredAppearance();
  }
});
const root = document.getElementById("root");
if (root)
  createRoot(root).render(
    <ThemeProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      scriptProps={{ type: "application/x-next-themes" }}
    >
      <AppI18nProvider>
        <QueryProvider>
          <SelectionPanel />
        </QueryProvider>
      </AppI18nProvider>
    </ThemeProvider>,
  );
