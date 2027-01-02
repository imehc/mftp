const HOLD = "material-popup-presence";
const PANEL_VARIABLES = [
  "--glass-items",
  "--glass-out",
  "--glass-gap",
  "--glass-fade",
];

/** 只结束装饰动画；选择、关闭、焦点归还仍由 Radix 负责。 */
function finishExit(panel: HTMLElement, immediate = false) {
  if (panel.dataset.state !== "closed") return;
  for (const animation of panel.getAnimations()) {
    if (animation instanceof CSSAnimation && animation.animationName === HOLD) {
      animation.finish();
      // 切材质会同步移除 hold CSS，先把完成事件交给仍持有旧样式的 Presence。
      if (immediate) {
        panel.dispatchEvent(
          new AnimationEvent("animationend", { animationName: HOLD }),
        );
      }
    }
  }
}

/** 将现有 data-state 映射为官方 Popup 的公开生命周期，保留原有属性和值。 */
export function bindPopupPresence(anchor: HTMLElement, panel: HTMLElement) {
  const attributes = [
    "data-open",
    "data-ending-style",
    "data-glass-popup",
    "data-glass-skip",
    "data-material-popup-active",
    "data-glass-off",
    "data-glass-arriving",
  ];
  const saved = attributes.map(
    (name) => [name, panel.getAttribute(name)] as const,
  );
  const styles = new Map<HTMLElement, Map<string, [string, string]>>();
  const indices = new Set<HTMLElement>();

  function preserve(element: HTMLElement, names: string[]) {
    let properties = styles.get(element);
    if (!properties) styles.set(element, (properties = new Map()));
    for (const name of names) {
      if (!properties.has(name))
        properties.set(name, [
          element.style.getPropertyValue(name),
          element.style.getPropertyPriority(name),
        ]);
    }
  }

  preserve(panel, PANEL_VARIABLES);
  let active = false;

  function sync() {
    const list = panel.querySelector<HTMLElement>(
      "[role=listbox],[role=menu],[data-glass-list]",
    );
    if (list)
      preserve(list, [
        "--glass-ride-x",
        "--glass-ride-y",
        "--glass-zoom",
        "--glass-clip",
        "--glass-soft",
        "--glass-list-lit",
      ]);
    panel
      .querySelectorAll<HTMLElement>(
        "[role=option],[role=menuitem],[data-glass-item]",
      )
      .forEach((item, index) => {
        if (!item.style.getPropertyValue("--glass-i") || indices.has(item)) {
          preserve(item, ["--glass-i"]);
          indices.add(item);
          item.style.setProperty("--glass-i", String(index));
        }
      });
    const available =
      anchor.hasAttribute("data-glass-ready") &&
      !panel.hasAttribute("data-glass-off");
    if (active && !available) finishExit(panel, true);
    active = available;
    const open = panel.dataset.state === "open";
    panel.toggleAttribute("data-open", open);
    panel.toggleAttribute("data-ending-style", active && !open);
    panel.toggleAttribute("data-glass-popup", active);
    panel.toggleAttribute("data-material-popup-active", active);
    panel.setAttribute("data-glass-skip", "");
  }

  function onAnimationEnd(event: AnimationEvent) {
    if (
      event.target instanceof HTMLElement &&
      event.target.hasAttribute("data-glass-hold") &&
      event.animationName === "glass-hold"
    ) {
      finishExit(panel);
    }
  }

  const observer = new MutationObserver(sync);
  observer.observe(panel, {
    attributes: true,
    attributeFilter: ["data-state", "data-glass-off"],
    childList: true,
    subtree: true,
  });
  observer.observe(anchor, {
    attributes: true,
    attributeFilter: ["data-glass-ready"],
  });
  panel.addEventListener("animationend", onAnimationEnd);
  sync();
  return () => {
    observer.disconnect();
    panel.removeEventListener("animationend", onAnimationEnd);
    finishExit(panel, true);
    for (const [name, value] of saved) {
      if (value === null) panel.removeAttribute(name);
      else panel.setAttribute(name, value);
    }
    for (const [element, properties] of styles) {
      for (const [name, [value, priority]] of properties) {
        if (value) element.style.setProperty(name, value, priority);
        else element.style.removeProperty(name);
      }
    }
  };
}
