let readers = 0;
let owned = false;
let scene: HTMLDivElement | null = null;
let observer: MutationObserver | null = null;
const excluded = new Map<Element, string | null>();

/** 只开放纯装饰色场；正文、输入和后来挂载的门户均在取样前排除。 */
export function excludePageFromGlassSnapshot() {
  if (readers++ === 0) {
    owned = !document.body.hasAttribute("data-glass-skip");
    if (owned) {
      scene = document.createElement("div");
      scene.setAttribute("data-material-scene", "");
      scene.setAttribute("aria-hidden", "true");
      document.body.prepend(scene);

      const isolate = () => {
        for (const child of document.body.children) {
          if (child === scene || excluded.has(child)) continue;
          excluded.set(child, child.getAttribute("data-glass-skip"));
          child.setAttribute("data-glass-skip", "");
        }
      };

      isolate();
      observer = new MutationObserver(isolate);
      observer.observe(document.body, { childList: true });
    }
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--readers === 0 && owned) {
      observer?.disconnect();
      observer = null;
      scene?.remove();
      scene = null;
      for (const [element, original] of excluded) {
        if (original === null) element.removeAttribute("data-glass-skip");
        else element.setAttribute("data-glass-skip", original);
      }
      excluded.clear();
      owned = false;
    }
  };
}
