import { useRef } from "react";

/** 无独占 Trigger 的受控弹层显式归还焦点；记录移除后回到页面操作入口。 */
export function useLanDialogFocus() {
  const trigger = useRef<HTMLElement | null>(null);
  const fallback = useRef<HTMLElement | null>(null);

  function remember(element: unknown = document.activeElement) {
    if (!(element instanceof HTMLElement)) return;
    trigger.current = element;
    fallback.current =
      element
        .closest("[data-lan-page]")
        ?.querySelector<HTMLElement>(
          "[data-lan-page-actions] button:not(:disabled)",
        ) ?? null;
  }

  function restore(event: { preventDefault(): void }) {
    const target = trigger.current?.isConnected
      ? trigger.current
      : fallback.current;
    if (!target?.isConnected) return;
    event.preventDefault();
    target.focus({ preventScroll: true });
  }

  return { remember, restore };
}
