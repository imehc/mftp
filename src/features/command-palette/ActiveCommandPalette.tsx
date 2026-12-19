import { lazy, Suspense, useEffect } from "react";

import { isMacosPlatform } from "~/lib/platform";

import { useCommandPaletteStore } from "./store";

const CommandPalette = lazy(() => import("./CommandPalette"));

/** 全局监听 ⌘K / Ctrl+K，仅在首次打开命令面板时按需加载面板分包。 */
export function ActiveCommandPalette() {
  const open = useCommandPaletteStore((state) => state.open);
  const toggle = useCommandPaletteStore((state) => state.toggle);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.shiftKey) return;
      if (event.key.toLowerCase() !== "k") return;
      const macos = isMacosPlatform();
      // macOS 仅响应 ⌘K，避免劫持终端与输入框内的 Ctrl+K（行尾删除）；
      // 非 macOS 平台在聚焦 SSH 终端（.xterm）时同样将 Ctrl+K 留给远端 shell。
      const trigger = macos
        ? event.metaKey && !event.ctrlKey
        : event.ctrlKey && !event.metaKey;
      if (!trigger) return;
      const target = event.target as HTMLElement | null;
      if (!macos && target?.closest(".xterm")) return;
      event.preventDefault();
      toggle();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggle]);

  if (!open) return null;
  return (
    <Suspense fallback={null}>
      <CommandPalette />
    </Suspense>
  );
}
