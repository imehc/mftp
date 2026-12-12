import { useLingui } from "@lingui/react/macro";
import { useEffect, useRef } from "react";

import { useDockOffsetStore } from "~/features/transfers/dock-offset";

import type { NavigationItem, NavigationSection } from "./NavigationItems";
import NavigationLinks from "./NavigationLinks";

export default function BottomNavigationMobile({
  items,
  active,
}: {
  items: NavigationItem[];
  active: NavigationSection;
}) {
  const { t } = useLingui();
  const navRef = useRef<HTMLElement>(null);
  const setBottomNavHeight = useDockOffsetStore(
    (state) => state.setBottomNavHeight,
  );

  useEffect(() => {
    const element = navRef.current;
    if (!element) {
      setBottomNavHeight(0);
      return;
    }

    const report = () => {
      setBottomNavHeight(Math.round(element.getBoundingClientRect().height));
    };

    report();
    const observer = new ResizeObserver(report);
    observer.observe(element);
    return () => {
      observer.disconnect();
      setBottomNavHeight(0);
    };
  }, [setBottomNavHeight]);

  return (
    <nav
      ref={navRef}
      data-slot="bottom-navigation"
      aria-label={t`应用主导航`}
      className="border-sidebar-border bg-sidebar/95 text-sidebar-foreground shrink-0 border-t pt-1 pb-[max(0.25rem,var(--safe-bottom,0px))] backdrop-blur-md select-none"
    >
      <div className="mx-auto flex w-full max-w-lg items-stretch px-1.5">
        <NavigationLinks items={items} active={active} />
      </div>
    </nav>
  );
}
