import { useEffect, useRef, useState } from "react";

import type { ReversiScene } from "./scene";
import type { ReversiState } from "./types";

export function useReversiScene(state: ReversiState, animate = true) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<{ instance: ReversiScene; fail(): void } | null>(null);
  const latest = useRef(state);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">(
    "loading",
  );
  const [generation, setGeneration] = useState(0);
  useEffect(() => {
    latest.current = state;
    try {
      scene.current?.instance.sync(state, animate);
    } catch {
      scene.current?.fail();
    }
  }, [state, animate]);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let canceled = false;
    let failed = false;
    let observer: ResizeObserver | undefined;
    let instance: ReversiScene | null = null;

    const fail = (event?: Event) => {
      event?.preventDefault();
      if (canceled || failed) return;
      failed = true;
      observer?.disconnect();
      scene.current = null;
      instance?.dispose();
      instance = null;
      setStatus("failed");
    };

    element.addEventListener("webglcontextlost", fail);
    void import("./scene")
      .then(async ({ createReversiScene }) => {
        if (canceled || failed) return;
        const created = await createReversiScene(element, fail);
        if (canceled || failed) {
          created.dispose();
          return;
        }
        instance = created;
        scene.current = { instance, fail };
        instance.resize(element.clientWidth);
        instance.sync(latest.current);
        observer = new ResizeObserver(() => {
          if (canceled || failed) return;
          try {
            instance?.resize(element.clientWidth);
          } catch {
            fail();
          }
        });
        observer.observe(element);
        setStatus("ready");
      })
      .catch(() => fail());
    return () => {
      canceled = true;
      observer?.disconnect();
      element.removeEventListener("webglcontextlost", fail);
      instance?.dispose();
      scene.current = null;
    };
  }, [generation]);
  return {
    canvas,
    status,
    generation,
    retry: () => {
      setStatus("loading");
      setGeneration((value) => value + 1);
    },
  };
}
