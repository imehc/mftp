/** 标记在懒加载之前存在；隐藏标记的父节点才是真实控件。 */
export function materialPaintHost(marker: HTMLElement): HTMLElement {
  switch (marker.dataset.materialPaint) {
    case "field":
      return (
        marker.closest<HTMLElement>("[data-ui-control=input-group]") ?? marker
      );
    case "popup":
    case "switch":
    case "lens":
    case "lens-track":
      return marker.parentElement ?? marker;
    default:
      return marker;
  }
}

/** 装饰宿主可以是内层 face，交接时需要隐藏完整控件而非只隐藏画布。 */
export function materialPaintControl(marker: HTMLElement) {
  const host = materialPaintHost(marker);
  return (
    host.closest<HTMLElement>("[data-material-backdrop]")?.parentElement ?? host
  );
}

/** 隐藏的预览等装饰不参与交接；屏幕外但仍有布局的控件继续准备。 */
export function isMaterialPaintDisplayed(host: HTMLElement) {
  const rect = host.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  for (let node: HTMLElement | null = host; node; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (
      style.display === "none" ||
      style.visibility === "hidden" ||
      style.visibility === "collapse"
    )
      return false;
  }
  return true;
}

/** 准备态只改 opacity；测量时仍排除未展开内容和滚动裁切外的控件。 */
export function isMaterialPaintVisible(host: HTMLElement) {
  const rect = host.getBoundingClientRect();
  let left = Math.max(0, rect.left);
  let top = Math.max(0, rect.top);
  let right = Math.min(window.innerWidth, rect.right);
  let bottom = Math.min(window.innerHeight, rect.bottom);
  for (let node: HTMLElement | null = host; node; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (style.display === "none" || style.visibility === "hidden") return false;
    if (node === host) continue;
    const clipX = /auto|scroll|hidden|clip/.test(style.overflowX);
    const clipY = /auto|scroll|hidden|clip/.test(style.overflowY);
    if (!clipX && !clipY) continue;
    const clip = node.getBoundingClientRect();
    if (clipX) {
      left = Math.max(left, clip.left);
      right = Math.min(right, clip.right);
    }
    if (clipY) {
      top = Math.max(top, clip.top);
      bottom = Math.min(bottom, clip.bottom);
    }
  }
  return right > left && bottom > top;
}

export function isMaterialPaintReady(marker: HTMLElement) {
  const host = materialPaintHost(marker);
  switch (marker.dataset.materialPaint) {
    case "dialog":
      return !!host.querySelector(
        ":scope > [data-glass-host][data-glass-ready]",
      );
    case "switch":
      return !!host.querySelector(
        ":scope > [data-material-switch][data-ready]",
      );
    case "lens":
    case "lens-track":
      return (
        !!host.querySelector(":scope > [data-material-lens][data-ready]") &&
        (marker.dataset.materialPaint === "lens" ||
          host.hasAttribute("data-glass-ready"))
      );
    default:
      return host.hasAttribute("data-glass-ready");
  }
}
