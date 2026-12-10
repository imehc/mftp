import lottie from "lottie-web/build/player/lottie_light";

import { artwork } from "./artwork";
import composition from "./selection-bubble.json";

export type BubblePose = "idle" | "hover" | "press" | "exit";

const [enter, breathe, withdraw, rest, crest, hover, hoverCrest, press] =
  composition.markers;
const frameMs = 1000 / composition.fr;
const enterMs = enter.dr * frameMs;
const swingCenter = (rest.tm + crest.tm) / 2;

function frames(draw: (frame: number) => void, shownAt: number) {
  let frame = enter.tm;
  let speed = 0;
  let pose: BubblePose = "idle";
  let request = 0;
  let stopped = false;
  let entering = true;

  function render(value: number, velocity = 0) {
    if (stopped) return;
    frame = value;
    speed = velocity;
    draw(frame);
  }

  function schedule(tick: FrameRequestCallback) {
    if (!stopped) request = requestAnimationFrame(tick);
  }

  function loop() {
    const start = performance.now();
    const hovering = pose === "hover";

    function tick(now: number) {
      const age = Math.max(0, now - start);
      if (hovering) {
        // 悬停时保持就绪姿态，两秒一轮的小幅起伏在两端自然减速。
        const half = (age / 1100) % 2;
        const rate = (hoverCrest.tm - hover.tm) / 1100;
        render(
          hover.tm + (1 - Math.abs(half - 1)) * (hoverCrest.tm - hover.tm),
          half < 1 ? rate : -rate,
        );
      } else {
        render(breathe.tm + ((age / frameMs) % breathe.dr), 1 / frameMs);
      }
      schedule(tick);
    }

    tick(start);
  }

  function settle() {
    const [target, duration] = {
      idle: [swingCenter, 180],
      hover: [hover.tm, 180],
      press: [press.tm, 95],
      exit: [withdraw.tm + withdraw.dr, 145],
    }[pose];
    const start = performance.now();
    const distance = frame - target;
    const damping = 8 / duration;
    const momentum = speed + damping * distance;

    // 临界阻尼保留中断那一帧的速度，连续移入、移出或按压都从眼前的姿态转向。
    function tick(now: number) {
      const t = Math.max(0, now - start);
      if (t >= duration) {
        render(target);
        if (!stopped && (pose === "idle" || pose === "hover")) loop();
        return;
      }
      const decay = Math.exp(-damping * t);
      const offset = distance + momentum * t;
      render(target + offset * decay, (momentum - damping * offset) * decay);
      schedule(tick);
    }

    tick(start);
  }

  function setPose(next: BubblePose) {
    if (stopped || next === pose) return;
    pose = next;
    if (entering && next !== "exit") return;
    cancelAnimationFrame(request);
    if (entering) return;
    if (frame >= breathe.tm && frame <= withdraw.tm) {
      // 周期从中间摆向一侧，再经过另一侧回中。短轨道保存从左到右的同组姿态。
      const progress = ((frame - breathe.tm) / (breathe.dr / 2) + 0.5) % 2;
      const range = crest.tm - rest.tm;
      speed *= (range / (breathe.dr / 2)) * (progress < 1 ? 1 : -1);
      frame = rest.tm + range * (1 - Math.abs(progress - 1));
    }
    settle();
  }

  function entry(now: number) {
    const elapsed = Math.max(0, now - shownAt);
    if (elapsed < enterMs) {
      render(enter.tm + elapsed / frameMs, 1 / frameMs);
      schedule(entry);
      return;
    }
    entering = false;
    if (pose === "idle") loop();
    else {
      frame = swingCenter;
      speed = 0;
      settle();
    }
  }

  entry(performance.now());
  return {
    setPose,
    stop() {
      stopped = true;
      cancelAnimationFrame(request);
    },
  };
}

export function mountBubblePlayer(host: HTMLElement) {
  // Lottie 会就地补全关键帧，每次挂载使用独立数据。
  const data = structuredClone(composition);
  const item = lottie.loadAnimation({
    container: host,
    renderer: "svg",
    autoplay: false,
    loop: false,
    rendererSettings: { focusable: false },
    animationData: {
      ...data,
      assets: data.assets.map((asset) => ({
        ...asset,
        e: 1,
        p: artwork[asset.id as keyof typeof artwork],
      })),
    },
  });
  let shownAt: number | null = null;
  let pose: BubblePose = "idle";
  let motion: ReturnType<typeof frames> | undefined;
  let domReady = false;
  let imagesReady = false;
  let disposed = false;
  let handover: number | undefined;

  function start() {
    if (
      disposed ||
      motion ||
      pose === "exit" ||
      !domReady ||
      !imagesReady ||
      shownAt === null
    )
      return;
    const age = performance.now() - shownAt;
    if (age > 32 && age < enterMs) {
      // 静态图层已经开始进场，在共同的落点交接，避免冷启动时闪回或跳帧。
      if (handover === undefined)
        handover = window.setTimeout(
          () => {
            handover = undefined;
            start();
          },
          Math.ceil(enterMs - age),
        );
      return;
    }
    motion = frames((frame) => item.goToAndStop(frame, true), shownAt);
    if (disposed) {
      motion.stop();
      return;
    }
    motion.setPose(pose);
    if (!disposed) host.dataset.ready = "true";
  }

  function destroy() {
    if (disposed) return;
    disposed = true;
    window.clearTimeout(handover);
    motion?.stop();
    host.removeEventListener("error", destroy, true);
    delete host.dataset.ready;
    item.destroy();
  }

  // SVG 就绪与位图解码是两个事件，都完成后再接替静帧。
  item.addEventListener("DOMLoaded", () => {
    domReady = true;
    start();
  });
  item.addEventListener("loaded_images", () => {
    imagesReady = true;
    start();
  });
  item.addEventListener("data_failed", destroy);
  item.addEventListener("error", destroy);
  host.addEventListener("error", destroy, true);
  return {
    update(time: number | null, next: BubblePose) {
      if (disposed) return;
      shownAt = time;
      pose = next;
      motion?.setPose(next);
      start();
    },
    destroy,
  };
}
