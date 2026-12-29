import "~/App.css";

import { isTauri } from "@tauri-apps/api/core";
import { useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";

import QueryProvider from "~/app/QueryProvider";
import { StaticMaterialProvider } from "~/components/liquid-glass/MaterialEffects";
import { activateAppLocale, AppI18nProvider } from "~/i18n/I18nProvider";
import { ensureCjkFontLoaded } from "~/lib/cjk-font-loader";
import { resolveCjkFont } from "~/lib/color-theme";
import { listenSelectionAppearance } from "~/lib/events";
import {
  type AppearanceMode,
  applyAppearanceMode,
  applyAppearanceSnapshot,
  readStoredAppearanceMode,
  resolveAppearanceMode,
  restoreStoredAppearance,
} from "~/lib/initial-appearance";
import { type AppLocale, useSettingsStore } from "~/store/settings";

import { SelectionPanel } from "./SelectionPanel";

restoreStoredAppearance();

/**
 * 同步主窗口外观偏好（主题、材质、明暗、字体、字号与语言）到独立划词浮窗。
 * 隐藏或置顶的独立 WebView 在 macOS/Windows 下不一定能收到 DOM storage 事件，
 * 因此同时监听 Tauri 跨窗口事件、系统深浅色变化与 storage 事件。
 */
function SelectionAppearanceSync() {
  const modeRef = useRef<AppearanceMode>(readStoredAppearanceMode());

  useEffect(() => {
    void ensureCjkFontLoaded(
      resolveCjkFont(useSettingsStore.getState().cjkFont),
    ).catch(() => undefined);

    const syncFromStorage = () => {
      modeRef.current = readStoredAppearanceMode();
      void useSettingsStore.persist.rehydrate();
      restoreStoredAppearance();
      void ensureCjkFontLoaded(
        resolveCjkFont(useSettingsStore.getState().cjkFont),
      ).catch(() => undefined);
    };

    const onStorage = (event: StorageEvent) => {
      if (
        event.key === "theme" ||
        event.key === "mftp-settings" ||
        event.key === null
      ) {
        syncFromStorage();
      }
    };

    window.addEventListener("storage", onStorage);

    const media = window.matchMedia("(prefers-color-scheme: dark)");

    const onSchemeChange = () => {
      if (modeRef.current === "system") {
        applyAppearanceMode("system");
      }
    };

    media.addEventListener("change", onSchemeChange);

    let disposeEvent: (() => void) | null = null;
    let active = true;
    if (isTauri()) {
      void listenSelectionAppearance((payload) => {
        if (!active) return;
        modeRef.current = resolveAppearanceMode(payload.mode);
        applyAppearanceSnapshot(payload);
        void ensureCjkFontLoaded(resolveCjkFont(payload.cjkFont)).catch(
          () => undefined,
        );
        if (
          payload.locale === "system" ||
          payload.locale === "zh-CN" ||
          payload.locale === "en"
        ) {
          // 仅在辅助窗口内存激活语言，避免经 Zustand persist 反向写回 localStorage 引发跨窗循环。
          void activateAppLocale(payload.locale as AppLocale);
        }
      })
        .then((unlisten) => {
          if (active) disposeEvent = unlisten;
          else unlisten();
        })
        .catch(() => {});
    }

    return () => {
      active = false;
      window.removeEventListener("storage", onStorage);
      media.removeEventListener("change", onSchemeChange);
      disposeEvent?.();
    };
  }, []);

  return null;
}

const root = document.getElementById("root");
if (root) {
  void activateAppLocale(useSettingsStore.getState().locale).finally(() => {
    createRoot(root).render(
      <AppI18nProvider>
        <QueryProvider>
          <SelectionAppearanceSync />
          <StaticMaterialProvider>
            <SelectionPanel />
          </StaticMaterialProvider>
        </QueryProvider>
      </AppI18nProvider>,
    );
  });
}
