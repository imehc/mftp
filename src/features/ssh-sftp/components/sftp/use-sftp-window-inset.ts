import { useLayoutEffect, useState } from "react";

/** 只向上延展文件正文与共享边缘，会话栏及各固定控件保持原位。 */
export function useSftpWindowInset(
  scroller: HTMLDivElement | null,
  enabled: boolean,
) {
  const [windowInset, setWindowInset] = useState(0);
  const [bottomInset, setBottomInset] = useState(0);

  useLayoutEffect(() => {
    if (!enabled || !scroller) return;
    const pane = scroller.closest<HTMLElement>("[data-ssh-sftp]");
    const workspace = pane?.closest<HTMLElement>("[data-ssh-workspace]");
    if (!pane || !workspace) return;
    const footer = pane.querySelector(":scope > [data-ssh-pane-footer]");

    function measure() {
      if (!pane || !workspace) return;
      const bounds = pane.getBoundingClientRect();
      const visible = bounds.height > 0;
      pane.toggleAttribute("data-ssh-sftp-window-scroll-active", visible);
      // 保活会话隐藏时保留有效几何，不让滚动位置被临时零尺寸裁短。
      if (!visible) return;
      const next = Math.max(
        0,
        bounds.top - workspace.getBoundingClientRect().top,
      );
      pane.style.setProperty("--ssh-sftp-window-inset", next + "px");
      setWindowInset(next);
      setBottomInset(footer?.getBoundingClientRect().height ?? 0);
    }

    const observer = new ResizeObserver(measure);
    for (const element of [
      pane,
      workspace,
      footer,
      workspace.querySelector("[data-ssh-session-bar]"),
    ]) {
      if (element) observer.observe(element);
    }
    measure();
    return () => {
      observer.disconnect();
      pane.removeAttribute("data-ssh-sftp-window-scroll-active");
      pane.style.removeProperty("--ssh-sftp-window-inset");
    };
  }, [scroller, enabled]);

  return { windowInset, bottomInset };
}
