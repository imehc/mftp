import { useLingui } from "@lingui/react/macro";
import gsap from "gsap";
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import type { SelectionSource } from "~/bindings";
import { describeError, toIpcError } from "~/lib/errors";
import { selectionAction } from "~/lib/ipc";
import { prefersReducedMotion } from "~/lib/motion";

import { artwork } from "./artwork";
import type { mountBubblePlayer } from "./player";

function watchMotion(update: () => void) {
  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  media.addEventListener("change", update);
  document.addEventListener("visibilitychange", update);
  return () => {
    media.removeEventListener("change", update);
    document.removeEventListener("visibilitychange", update);
  };
}

function motionPreference() {
  if (document.hidden) return "hidden";
  return prefersReducedMotion() ? "reduced" : "full";
}

export function SelectionBubble({
  id,
  source,
  exiting,
  onExited,
}: {
  id: string;
  source: SelectionSource;
  exiting: boolean;
  onExited: (id: string) => void;
}) {
  const { t } = useLingui();
  const preference = useSyncExternalStore(watchMotion, motionPreference);
  const [shownAt, setShownAt] = useState<number | null>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [keyboardSettled, setKeyboardSettled] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const allowMotion = preference === "full" && error === null;
  const animate = allowMotion && source !== "keyboard";
  const playLayers = allowMotion && (source !== "keyboard" || keyboardSettled);
  const expanding = useRef(false);
  const firstReveal = useRef(true);
  const surface = useRef<HTMLSpanElement>(null);
  const host = useRef<HTMLSpanElement>(null);
  const player = useRef<ReturnType<typeof mountBubblePlayer> | null>(null);
  const pose = exiting
    ? "exit"
    : pressed
      ? "press"
      : hovered || focused
        ? "hover"
        : "idle";

  function report(cause: unknown) {
    if (toIpcError(cause).payload.code !== "translation:cancelled")
      setError(cause);
  }

  useLayoutEffect(() => {
    if (exiting) return;
    let current = true;
    void selectionAction({
      kind: "presented",
      id,
      expanded: false,
      height: null,
    })
      .then(() => {
        if (current) setShownAt(performance.now());
      })
      .catch((cause) => {
        if (current) report(cause);
      });
    return () => {
      current = false;
    };
  }, [id, exiting]);

  useEffect(() => {
    // 连续键盘扩选立即显示静帧，停在同一个词上以后才开始常驻动作。
    if (
      !allowMotion ||
      source !== "keyboard" ||
      shownAt === null ||
      exiting ||
      keyboardSettled
    )
      return;
    const timer = window.setTimeout(() => setKeyboardSettled(true), 450);
    return () => window.clearTimeout(timer);
  }, [allowMotion, source, shownAt, exiting, keyboardSettled]);

  const startPlayer = useEffectEvent((mount: typeof mountBubblePlayer) => {
    if (!host.current || exiting) return;
    player.current = mount(host.current);
    player.current.update(shownAt, pose);
  });

  useLayoutEffect(() => {
    if (!playLayers) return;
    let current = true;
    void import("./player")
      .then(({ mountBubblePlayer }) => {
        if (current) startPlayer(mountBubblePlayer);
      })
      .catch(() => {
        // 播放器或资源不可用时，按钮继续显示同一组透明静帧。
      });
    return () => {
      current = false;
      player.current?.destroy();
      player.current = null;
    };
  }, [playLayers]);

  useLayoutEffect(() => {
    player.current?.update(shownAt, pose);
  }, [shownAt, pose]);

  const finishExit = useEffectEvent(() => {
    // 原生按窗口和选区 ID 核验回执，并在 WebView 无响应时自行收尾。
    void selectionAction({ kind: "exited", id }).catch(() => {});
    onExited(id);
  });

  useLayoutEffect(() => {
    const element = surface.current;
    if (exiting && (!element || !animate || shownAt === null)) {
      finishExit();
      return;
    }
    if (!element || shownAt === null) return;
    if (preference === "hidden") {
      gsap.set(element, { opacity: 0, y: 0, scale: 1 });
      return;
    }
    if (!animate) {
      firstReveal.current = false;
      delete element.dataset.enter;
      gsap.set(element, { opacity: 1, y: 0, scale: 1 });
      return;
    }
    if (!exiting && firstReveal.current) {
      firstReveal.current = false;
      element.dataset.enter = "true";
      gsap.set(element, { opacity: 0, y: 3, scale: 0.92 });
    }
    const tween = gsap.to(element, {
      opacity: exiting ? 0 : 1,
      y: exiting ? 2.5 : 0,
      scale: exiting ? 0.9 : 1,
      duration: exiting ? 0.15 : 16 / 60,
      ease: exiting ? "sine.inOut" : "power3.out",
      onComplete: () => {
        delete element.dataset.enter;
        if (exiting) finishExit();
      },
    });
    return () => {
      tween.kill();
    };
  }, [animate, exiting, preference, shownAt]);

  function expand() {
    if (exiting || expanding.current) return;
    expanding.current = true;
    void selectionAction({ kind: "expand", id }).catch((cause) => {
      expanding.current = false;
      report(cause);
    });
  }

  if (error != null && !exiting) {
    return (
      <div
        role="alert"
        className="border-destructive/35 bg-surface text-destructive rounded-lg border px-2 py-1 text-xs shadow-md"
      >
        {describeError(error, t)}
      </div>
    );
  }
  const label = t`翻译选中文字`;
  return (
    <button
      type="button"
      className="selection-bubble"
      data-selection-source={source}
      disabled={exiting}
      aria-hidden={exiting || undefined}
      title={label}
      aria-label={label}
      onMouseDown={(event) => event.preventDefault()}
      onPointerEnter={(event) =>
        setHovered(
          event.pointerType === "mouse" &&
            window.matchMedia("(hover: hover) and (pointer: fine)").matches,
        )
      }
      onPointerLeave={() => {
        setHovered(false);
        setPressed(false);
      }}
      onPointerDown={(event) => {
        if (event.button === 0) setPressed(true);
      }}
      onPointerUp={() => setPressed(false)}
      onPointerCancel={() => setPressed(false)}
      onFocus={(event) =>
        setFocused(event.currentTarget.matches(":focus-visible"))
      }
      onBlur={() => {
        setFocused(false);
        setPressed(false);
      }}
      onClick={expand}
    >
      <span ref={surface} className="selection-art" aria-hidden="true">
        <span className="selection-player" ref={host} />
        <span className="selection-still">
          {Object.values(artwork).map((src) => (
            <img key={src} src={src} alt="" draggable={false} />
          ))}
        </span>
      </span>
    </button>
  );
}
