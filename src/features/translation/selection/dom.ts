const privateSelector =
  '[data-selection-private],input[type="password"],[autocomplete~="current-password"],[autocomplete~="new-password"],[autocomplete~="one-time-code"]';
const objectSelector =
  'img,svg,canvas,video,audio,object,embed,button,select,[role="button"],[role="scrollbar"],[draggable="true"]';

function selectableTarget(target: EventTarget | null): target is Element {
  return (
    target instanceof Element &&
    !target.closest(`${privateSelector},${objectSelector}`)
  );
}

export function selectedPageText(
  target: EventTarget | null,
  pathname: string,
): string {
  if (
    pathname === "/tools/vault" ||
    pathname.startsWith("/tools/vault/") ||
    !selectableTarget(target)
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
      !range.intersectsNode(target) ||
      root.closest(privateSelector) ||
      Array.from(root.querySelectorAll(privateSelector)).some((node) =>
        range.intersectsNode(node),
      )
    )
      return "";
    text = selection.toString();
  }
  return text.length <= 32768 &&
    !text.includes("\0") &&
    /[\p{Alphabetic}\p{Number}]/u.test(text)
    ? text.trim()
    : "";
}

function selectionSnapshot() {
  const field = document.activeElement;
  if (
    field instanceof HTMLInputElement ||
    field instanceof HTMLTextAreaElement
  ) {
    return {
      start: field,
      end: field,
      startOffset: field.selectionStart,
      endOffset: field.selectionEnd,
    };
  }
  const selection = window.getSelection();
  return {
    start: selection?.anchorNode,
    end: selection?.focusNode,
    startOffset: selection?.anchorOffset,
    endOffset: selection?.focusOffset,
  };
}

export function listenPageSelection(offer: (text: string) => void): () => void {
  let down:
    | {
        x: number;
        y: number;
        pathname: string;
        selection: ReturnType<typeof selectionSnapshot>;
      }
    | undefined;

  function begin(event: MouseEvent) {
    down = undefined;
    if (event.button !== 0 || !selectableTarget(event.target)) return;
    down = {
      x: event.clientX,
      y: event.clientY,
      pathname: window.location.pathname,
      selection: selectionSnapshot(),
    };
  }

  function end(event: MouseEvent) {
    const previous = down;
    down = undefined;
    if (
      !previous ||
      event.button !== 0 ||
      previous.pathname !== window.location.pathname ||
      (event.detail < 2 &&
        !event.shiftKey &&
        Math.hypot(event.clientX - previous.x, event.clientY - previous.y) < 3)
    )
      return;
    const current = selectionSnapshot();
    const before = previous.selection;
    // 保留在页面中的旧选区不能因点击或拖动其他控件而重新提交。
    if (
      current.start === before.start &&
      current.end === before.end &&
      current.startOffset === before.startOffset &&
      current.endOffset === before.endOffset
    )
      return;
    const text = selectedPageText(event.target, previous.pathname);
    if (text) offer(text);
  }

  function cancel() {
    down = undefined;
  }

  document.addEventListener("mousedown", begin, true);
  document.addEventListener("mouseup", end);
  document.addEventListener("dragstart", cancel);
  window.addEventListener("blur", cancel);
  return () => {
    document.removeEventListener("mousedown", begin, true);
    document.removeEventListener("mouseup", end);
    document.removeEventListener("dragstart", cancel);
    window.removeEventListener("blur", cancel);
    cancel();
  };
}
