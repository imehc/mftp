import { useMaterialScroll } from "~/components/workbench/use-material-scroll";

/** 设置页保留原滚动结构与样式变量，共用固定栏的测量和清理。 */
export function useSettingsScroll(enabled: boolean) {
  return useMaterialScroll(enabled, {
    namespace: "settings-scroll",
    shellSelector: "[data-settings-scroll-shell]",
    scrollerSelector: "[data-settings-scroll-content] > div",
    topSelector: "[data-settings-scroll-tabs]",
    footerSelector: "[data-settings-scroll-footer]",
  }).ref;
}
