const privateSelector =
  '[data-selection-private],input[type="password"],[autocomplete~="current-password"],[autocomplete~="new-password"],[autocomplete~="one-time-code"]';

export function selectedPageText(
  target: EventTarget | null,
  pathname: string,
): string {
  if (
    pathname === "/tools/vault" ||
    pathname.startsWith("/tools/vault/") ||
    !(target instanceof Element) ||
    target.closest(privateSelector)
  )
    return "";
  const field = document.activeElement;
  if (field?.closest(privateSelector)) return "";
  let text: string;
  if (
    (field instanceof HTMLInputElement ||
      field instanceof HTMLTextAreaElement) &&
    field === target
  ) {
    if (
      field.selectionStart == null ||
      field.selectionEnd == null ||
      field.selectionEnd - field.selectionStart > 32768
    )
      return "";
    text = field.value.slice(field.selectionStart, field.selectionEnd);
  } else {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount) return "";
    const range = selection.getRangeAt(0);
    const ancestor = range.commonAncestorContainer;
    const root =
      ancestor instanceof Element ? ancestor : ancestor.parentElement;
    if (
      !root ||
      root.closest(privateSelector) ||
      Array.from(root.querySelectorAll(privateSelector)).some((node) =>
        range.intersectsNode(node),
      )
    )
      return "";
    text = selection.toString();
  }
  return text.length <= 32768 ? text.trim() : "";
}
