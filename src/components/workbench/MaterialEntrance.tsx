import {
  m,
  type TargetAndTransition,
  useAnimationControls,
  useIsPresent,
} from "motion/react";
import { type ComponentProps, useLayoutEffect, useRef } from "react";

import { useMaterialPaintStatus } from "./MaterialPaintBoundary";

/** 在最终位置准备取样，首帧完成后再从原有入场位置播放，业务节点始终不重挂。 */
export function MaterialEntrance({
  initial,
  animate,
  ...props
}: Omit<ComponentProps<typeof m.div>, "initial" | "animate"> & {
  initial: TargetAndTransition | false;
  animate: TargetAndTransition;
}) {
  const status = useMaterialPaintStatus();
  const present = useIsPresent();
  const controls = useAnimationControls();
  const entered = useRef(false);
  useLayoutEffect(() => {
    if (status === null || !present) return;
    if (status === "pending") {
      controls.set({ ...animate, opacity: 0, x: 0, y: 0, scale: 1 });
      entered.current = false;
    } else {
      if (!entered.current) {
        controls.set(initial === false ? animate : initial);
        entered.current = true;
      }
      void controls.start(animate);
    }
  }, [status, initial, animate, controls, present]);
  return (
    <m.div
      {...props}
      initial={status === null ? initial : false}
      animate={status === null ? animate : controls}
    />
  );
}
