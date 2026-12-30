import { Link, useRouter } from "@tanstack/react-router";
import { cn } from "cn";
import { m } from "motion/react";

import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { warmLiquidMaterial } from "~/components/liquid-glass/preload";
import { MaterialLayer } from "~/components/liquid-glass/surface/MaterialLayer";
import { mobilePoetryEntry } from "~/features/poetry/back-navigation";
import { INDICATOR_SPRING } from "~/lib/motion";
import { isMobilePlatform } from "~/lib/platform";

import type { NavigationItem, NavigationSection } from "./NavigationItems";

export default function NavigationLinks({
  items,
  active,
}: {
  items: NavigationItem[];
  active: NavigationSection;
}) {
  const router = useRouter();
  const liquid = useLiquidMaterialEffects();
  return items.map((item) => {
    const Icon = item.icon;
    const isActive = item.id === active;
    return (
      <Link
        key={item.id}
        {...item.link}
        replace={isMobilePlatform()}
        onPointerEnter={
          liquid && item.id === "settings" ? warmLiquidMaterial : undefined
        }
        onFocus={
          liquid && item.id === "settings" ? warmLiquidMaterial : undefined
        }
        onPointerDown={
          liquid && item.id === "settings" ? warmLiquidMaterial : undefined
        }
        onClick={(event) => {
          if (liquid && item.id === "settings" && !event.defaultPrevented)
            warmLiquidMaterial();
          if (
            !isMobilePlatform() ||
            item.id !== "library" ||
            event.defaultPrevented ||
            event.button !== 0 ||
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.altKey
          )
            return;
          const entry = mobilePoetryEntry();
          if (!entry) return;
          event.preventDefault();
          const parentHref = router.buildLocation(entry.parent).href;
          void router
            .navigate({ ...entry.parent, replace: true })
            .then(() => {
              // 用户在父级加载期间改去了其他页，不能再被旧恢复请求拉回。
              if (router.state.location.href === parentHref)
                return router.navigate(entry.destination);
            })
            .catch(console.error);
        }}
        aria-current={isActive ? "page" : undefined}
        className="group/tab focus-visible:ring-ring/60 relative flex min-h-12 min-w-11 flex-1 items-center justify-center rounded-lg px-0.5 py-1.5 transition-colors duration-150 outline-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 focus-visible:ring-inset motion-reduce:transition-none"
      >
        <span
          className={cn(
            "relative isolate flex h-8 w-12 items-center justify-center rounded-full transition-[color,transform] duration-150 group-active/tab:scale-[0.94] motion-reduce:transform-none motion-reduce:transition-none",
            isActive
              ? "text-primary"
              : "text-muted-foreground [@media(hover:hover)]:group-hover/tab:text-foreground",
          )}
        >
          {isActive ? (
            <m.span
              data-material-control=""
              layoutId="mobile-nav-active-pill"
              transition={INDICATOR_SPRING}
              aria-hidden
              className="bg-accent-soft text-primary pointer-events-none absolute inset-0 -z-10 rounded-full"
            >
              <MaterialLayer />
            </m.span>
          ) : null}
          <Icon
            aria-hidden
            className="size-5 shrink-0"
            strokeWidth={isActive ? 2.15 : 1.75}
          />
        </span>
        <span className="sr-only">{item.title}</span>
      </Link>
    );
  });
}
