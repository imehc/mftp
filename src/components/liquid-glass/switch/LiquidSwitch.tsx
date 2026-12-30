import { drawTrack, scaleOptics } from "@mftp/liquid-glass/controls/glass/draw";
import {
  PRESS,
  pressedLens,
  saturate,
  sliderOptics,
  stepSpring,
} from "@mftp/liquid-glass/controls/glass/physics";
import { useGlassCanvas } from "@mftp/liquid-glass/controls/glass/useGlassCanvas";
import { type RefObject, useLayoutEffect, useRef, useState } from "react";

import type { LiquidSwitchInteraction } from "./use-liquid-switch-drag";

const TRACK = { w: 137, h: 60 };
const KNOB = { w: 81, h: 51 };
const PAD = (TRACK.h - KNOB.h) / 2;
const MARGIN = { x: 60, top: 50, bottom: 130 };

/** 使用固定上游的轨道、透镜物理和渲染，原 Radix 节点继续持有开关状态。 */
export default function LiquidSwitch({
  interaction,
  subscribeInvalidate,
}: {
  interaction: RefObject<LiquidSwitchInteraction>;
  subscribeInvalidate: (invalidate: () => void) => () => void;
}) {
  const marker = useRef<HTMLSpanElement>(null);
  const firstFrame = useRef(0);
  const failedFrame = useRef(false);
  const paintedFrame = useRef(false);
  const [painted, setPainted] = useState(false);
  const [size, setSize] = useState({ width: 36, height: 20 });
  const sim = useRef({
    on: false,
    pos: { x: 0, v: 0 },
    press: { x: 0, v: 0 },
    color: "#007aff",
  });
  const unit = size.height / TRACK.h;
  const travel = TRACK.w - KNOB.w - PAD * 2;
  const { canvasRef, failed, invalidate } = useGlassCanvas({
    width: size.width + MARGIN.x * 2 * unit,
    height: (TRACK.h + MARGIN.top + MARGIN.bottom) * unit,
    unit,
    cursorLight: true,
    step(dt, reduced) {
      const s = sim.current;
      const pointer = interaction.current;
      const target = pointer.position ?? (s.on ? 1 : 0);
      if (reduced) {
        s.pos = { x: target, v: 0 };
        s.press = { x: pointer.pressed ? 1 : 0, v: 0 };
        return false;
      }
      const dragging = pointer.position !== null;
      const travelling = !dragging && Math.abs(s.pos.x - target) > 0.08;
      const moving = dragging
        ? stepSpring(s.pos, target, 40, 1, dt)
        : stepSpring(s.pos, target, 15, 0.7, dt);
      const pressing = stepSpring(
        s.press,
        pointer.pressed || travelling ? 1 : 0,
        PRESS.omega,
        PRESS.zeta,
        dt,
      );
      return moving || pressing;
    },
    draw(
      bg,
      _fg,
      tokens,
      _theme,
      paint = (painter, values) => void painter(bg, values),
    ) {
      if (!paintedFrame.current && !firstFrame.current) {
        // draw 返回后上游会在本帧同步 present / copyOut；下一帧再交接 CSS。
        firstFrame.current = requestAnimationFrame(() => {
          firstFrame.current = 0;
          if (failedFrame.current) return;
          paintedFrame.current = true;
          setPainted(true);
        });
      }
      const s = sim.current;
      paint(drawTrack, {
        x: MARGIN.x * unit,
        y: (MARGIN.top + TRACK.h / 2) * unit,
        length: size.width,
        height: size.height,
        fillEnd: MARGIN.x * unit + size.width,
        track: tokens.track,
        accent: s.color,
        fillOpacity: saturate(s.pos.x),
      });
      const optics = {
        ...scaleOptics(sliderOptics, (KNOB.h * 1.55) / 120),
        refraction: 26,
        cornerRadius: 999,
      };
      return {
        ...pressedLens(
          s.press.x,
          KNOB,
          { w: KNOB.w * 1.55, h: KNOB.h * 1.55 },
          1,
          optics,
        ),
        x: MARGIN.x + PAD + KNOB.w / 2 + s.pos.x * travel,
        y: MARGIN.top + TRACK.h / 2,
        stretchX: 1,
        stretchY: 1,
        shiftX: 0,
        frostCenter: "#ffffff",
        frostEdge: "#e9ebef",
      };
    },
  });
  useLayoutEffect(() => {
    failedFrame.current = failed;
  }, [failed]);
  useLayoutEffect(
    () => () => {
      cancelAnimationFrame(firstFrame.current);
      firstFrame.current = 0;
    },
    [],
  );
  useLayoutEffect(() => {
    const root = marker.current?.parentElement;
    if (!root) return;

    const read = () => {
      sim.current.on = root.dataset.state === "checked";
      const color = document.createElement("span");
      color.style.color = "var(--primary)";
      root.append(color);
      sim.current.color = getComputedStyle(color).color;
      color.remove();
      invalidate();
    };

    const resize = () => {
      const rect = root.getBoundingClientRect();
      setSize({ width: rect.width, height: rect.height });
    };

    read();
    sim.current.pos.x = sim.current.on ? 1 : 0;
    resize();
    const state = new MutationObserver(read);
    state.observe(root, {
      attributes: true,
      attributeFilter: ["data-state", "disabled"],
    });
    state.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-theme"],
    });
    const observer = new ResizeObserver(resize);
    observer.observe(root);

    return () => {
      state.disconnect();
      observer.disconnect();
    };
  }, [invalidate]);
  useLayoutEffect(
    () => subscribeInvalidate(invalidate),
    [subscribeInvalidate, invalidate],
  );
  return (
    <span
      ref={marker}
      aria-hidden="true"
      data-material-switch=""
      data-ready={!failed && painted ? "" : undefined}
    >
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute max-w-none"
        style={{
          left: -MARGIN.x * unit,
          top: -MARGIN.top * unit,
          width: size.width + MARGIN.x * 2 * unit,
          height: (TRACK.h + MARGIN.top + MARGIN.bottom) * unit,
          visibility: failed ? "hidden" : undefined,
        }}
      />
    </span>
  );
}
