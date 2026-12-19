import { isTauri } from "@tauri-apps/api/core";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";

/** 跨端纯文本复制：Tauri 环境走原生剪贴板插件，浏览器环境走 Web Clipboard API。 */
export async function copyPlainText(text: string): Promise<void> {
  if (isTauri()) {
    await writeText(text);
  } else {
    await navigator.clipboard.writeText(text);
  }
}
