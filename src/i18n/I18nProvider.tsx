import { i18n } from "@lingui/core";
import { I18nProvider as LinguiProvider } from "@lingui/react";
import type { PropsWithChildren } from "react";
import { useEffect, useState } from "react";

import { resolveLocale } from "~/i18n/locales";
import { type AppLocale, useSettingsStore } from "~/store/settings";

type SupportedLocale = "zh-CN" | "en";

const loaded = new Set<SupportedLocale>();

async function loadLocaleMessages(target: SupportedLocale) {
  if (loaded.has(target)) return;
  const mod =
    target === "en"
      ? await import("~/locales/en/messages")
      : await import("~/locales/zh-CN/messages");
  i18n.load(target, mod.messages);
  loaded.add(target);
}

/** 按当前激活语言按需加载单份翻译词条，避免首屏同时打包解析双语全量词库。 */
export async function activateAppLocale(locale: AppLocale): Promise<void> {
  const target = resolveLocale(locale);
  await loadLocaleMessages(target);
  if (typeof document !== "undefined") {
    document.documentElement.lang = target;
  }
  if (i18n.locale !== target) {
    i18n.activate(target);
  }
}

export function AppI18nProvider({ children }: PropsWithChildren) {
  const locale = useSettingsStore((s) => s.locale);
  const [systemLocaleVersion, setSystemLocaleVersion] = useState(0);
  const activeLocale = (() => {
    void systemLocaleVersion;
    return resolveLocale(locale);
  })();
  const [, setReadyLocale] = useState<string>(i18n.locale);

  useEffect(() => {
    // 语言切换同步文档语义，屏幕阅读器才能使用当前界面的发音规则。
    document.documentElement.lang = activeLocale;
  }, [activeLocale]);

  useEffect(() => {
    if (locale !== "system") return;
    const onLanguageChange = () => setSystemLocaleVersion((value) => value + 1);
    window.addEventListener("languagechange", onLanguageChange);
    return () => window.removeEventListener("languagechange", onLanguageChange);
  }, [locale]);

  useEffect(() => {
    if (loaded.has(activeLocale)) return;
    let cancelled = false;
    void loadLocaleMessages(activeLocale).then(() => {
      if (cancelled) return;
      i18n.activate(activeLocale);
      setReadyLocale(activeLocale);
    });
    return () => {
      cancelled = true;
    };
  }, [activeLocale]);

  if (loaded.has(activeLocale) && i18n.locale !== activeLocale) {
    i18n.activate(activeLocale);
  }
  return <LinguiProvider i18n={i18n}>{children}</LinguiProvider>;
}
