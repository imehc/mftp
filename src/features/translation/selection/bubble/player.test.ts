// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { artwork } from "./artwork";
import { mountBubblePlayer } from "./player";
import composition from "./selection-bubble.json";

const lottie = vi.hoisted(() => ({ loadAnimation: vi.fn() }));
vi.mock("lottie-web/build/player/lottie_light", () => ({ default: lottie }));

const breathe = composition.markers.find((marker) => marker.cm === "breathe")!;
let host: HTMLSpanElement;
let player: ReturnType<typeof mountBubblePlayer>;
let events: Map<string, () => void>;
const draw = vi.fn();
const release = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(performance, "now").mockReturnValue(1000);
  vi.stubGlobal(
    "requestAnimationFrame",
    vi.fn(() => 7),
  );
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  host = document.createElement("span");
  events = new Map();
  lottie.loadAnimation.mockReturnValue({
    addEventListener: (name: string, callback: () => void) =>
      events.set(name, callback),
    goToAndStop: draw,
    destroy: release,
  });
  player = mountBubblePlayer(host);
});

afterEach(() => {
  player.destroy();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function renderArtwork(age = 500) {
  player.destroy();
  // 仅为 Lottie 的 1px 备用画布补齐接口，图层的 SVG 变换由正式渲染器计算。
  const canvas: {
    getContext(
      type: "2d",
    ): Pick<CanvasRenderingContext2D, "fillRect" | "fillStyle"> | null;
  } = HTMLCanvasElement.prototype;
  vi.spyOn(canvas, "getContext").mockReturnValue({
    fillStyle: "",
    fillRect: () => {},
  });
  const { default: renderer } = await vi.importActual<
    typeof import("lottie-web/build/player/lottie_light")
  >("lottie-web/build/player/lottie_light");
  lottie.loadAnimation.mockImplementation(renderer.loadAnimation);
  let now = 1000;
  let nextId = 0;
  const scheduled = new Map<number, FrameRequestCallback>();
  vi.mocked(performance.now).mockImplementation(() => now);
  vi.mocked(requestAnimationFrame).mockImplementation((callback) => {
    scheduled.set(++nextId, callback);
    return nextId;
  });
  vi.mocked(cancelAnimationFrame).mockImplementation((id) => {
    scheduled.delete(id);
  });

  function advance(duration: number) {
    const end = now + duration;
    while (now < end) {
      now = Math.min(now + 16, end);
      for (const [id, callback] of [...scheduled]) {
        if (scheduled.delete(id)) callback(now);
      }
    }
  }

  player = mountBubblePlayer(host);
  player.update(now - age, "idle");
  await vi.waitFor(() =>
    expect(host.querySelectorAll("defs image")).toHaveLength(3),
  );
  for (const image of host.querySelectorAll("defs image")) {
    image.dispatchEvent(new Event("load"));
  }
  await vi.waitFor(() => expect(host.dataset.ready).toBe("true"));
  return advance;
}

function layerMatrix(layer: keyof typeof artwork) {
  const image = [...host.querySelectorAll("svg > g image")].find(
    (image) =>
      image.getAttributeNS("http://www.w3.org/1999/xlink", "href") ===
      artwork[layer],
  )!;
  const matrix = image.parentElement!.getAttribute("transform")!;
  return matrix.slice(7, -1).split(",").map(Number);
}

function anchorPosition(layer: keyof typeof artwork, matrix: number[]) {
  const [x, y] = composition.layers.find((entry) => entry.refId === layer)!.ks.a
    .k;
  const [a, b, c, d, e, f] = matrix;
  const scale = 40 / composition.w;
  return { x: (a * x + c * y + e) * scale, y: (b * x + d * y + f) * scale };
}

function rotation(matrix: number[]) {
  return (Math.atan2(matrix[1], matrix[0]) * 180) / Math.PI;
}

function widestMove(first: number[], second: number[]) {
  // 比较实际 40px 图标上的三个不共线点，位移、旋转和缩放都会反映到距离里。
  const [a, b, c, d, e, f] = first.map((value, i) => value - second[i]);
  return (
    (Math.max(
      ...[
        [64, 64],
        [192, 64],
        [128, 192],
      ].map(([x, y]) => Math.hypot(a * x + c * y + e, b * x + d * y + f)),
    ) *
      40) /
    composition.w
  );
}

describe("划词图标 Lottie 播放器", () => {
  it("图层和 SVG 全部就绪以后仍须等原生显示确认", () => {
    player.update(null, "idle");
    events.get("loaded_images")!();
    events.get("DOMLoaded")!();
    expect(draw).not.toHaveBeenCalled();
    expect(host.dataset.ready).toBeUndefined();

    player.update(1000, "idle");
    expect(draw.mock.calls[0][0]).toBeLessThan(breathe.tm);
    expect(host.dataset.ready).toBe("true");
    player.destroy();
    expect(cancelAnimationFrame).toHaveBeenCalledWith(7);
    expect(host.dataset.ready).toBeUndefined();
  });

  it("图片晚于显示确认时保留静帧，完成解码后直接从呼吸开始", () => {
    player.update(500, "idle");
    events.get("DOMLoaded")!();
    expect(draw).not.toHaveBeenCalled();
    expect(host.dataset.ready).toBeUndefined();

    events.get("loaded_images")!();
    expect(draw.mock.calls[0][0]).toBe(breathe.tm);
    expect(host.dataset.ready).toBe("true");
  });

  it("运行中位图失败会退回静帧，后续悬停或迟到的加载事件无法重启动画", () => {
    player.update(500, "idle");
    events.get("DOMLoaded")!();
    events.get("loaded_images")!();
    expect(host.dataset.ready).toBe("true");

    host.dispatchEvent(new Event("error"));
    expect(host.dataset.ready).toBeUndefined();
    expect(cancelAnimationFrame).toHaveBeenCalledWith(7);
    expect(release).toHaveBeenCalledOnce();
    draw.mockClear();
    vi.mocked(requestAnimationFrame).mockClear();
    player.update(500, "hover");
    events.get("DOMLoaded")!();
    events.get("loaded_images")!();
    expect(draw).not.toHaveBeenCalled();
    expect(requestAnimationFrame).not.toHaveBeenCalled();
  });

  it("首次切换到悬停姿态时若绘制失败，静帧仍保持可见", () => {
    player.update(500, "hover");
    // 第一帧接管静帧，随后应用素材加载期间已发生的悬停。
    draw
      .mockImplementationOnce(() => {})
      .mockImplementationOnce(() => events.get("error")!());
    events.get("DOMLoaded")!();
    events.get("loaded_images")!();
    expect(release).toHaveBeenCalledOnce();
    expect(host.dataset.ready).toBeUndefined();
  });

  it("无需交互时鼠标先靠近，气泡随后浮起，三秒后两层都回到原位", async () => {
    const advance = await renderArtwork();
    const first = {
      pointer: layerMatrix("pointer"),
      balloon: layerMatrix("balloon"),
    };
    const samples = Array.from({ length: 60 }, () => {
      advance(50);
      return {
        pointer: widestMove(first.pointer, layerMatrix("pointer")),
        balloon: widestMove(first.balloon, layerMatrix("balloon")),
      };
    });
    const firstHalf = samples.slice(0, 30);
    const pointerRange = Math.max(...firstHalf.map((sample) => sample.pointer));
    const balloonRange = Math.max(...firstHalf.map((sample) => sample.balloon));
    expect(pointerRange).toBeGreaterThan(0.3);
    expect(balloonRange).toBeGreaterThan(0.3);
    expect(
      firstHalf.findIndex((sample) => sample.pointer > pointerRange / 2),
    ).toBeLessThan(
      firstHalf.findIndex((sample) => sample.balloon > balloonRange / 2),
    );
    expect(samples.at(-1)!.pointer).toBeLessThan(0.08);
    expect(samples.at(-1)!.balloon).toBeLessThan(0.08);
  });

  it("进场和退出时鼠标与气泡均在实际尺寸下明显收放", async () => {
    const advance = await renderArtwork(0);
    const layers = ["pointer", "balloon"] as const;
    advance(60);
    const entering = layers.map(layerMatrix);
    advance(220);
    const settled = layers.map(layerMatrix);
    player.update(1000, "exit");
    advance(150);
    for (const [i, layer] of layers.entries()) {
      expect(widestMove(entering[i], settled[i])).toBeGreaterThan(0.5);
      expect(widestMove(settled[i], layerMatrix(layer))).toBeGreaterThan(0.5);
    }
  });

  it("空闲时气泡向两侧摆动，鼠标走弧线，底板反向轻倾后回位", async () => {
    const advance = await renderArtwork();
    const origin = anchorPosition("pointer", layerMatrix("pointer"));
    const plate = layerMatrix("plate");
    const plateY = anchorPosition("plate", plate).y;
    const scaleY = Math.hypot(plate[2], plate[3]);
    const baseAngle = rotation(plate);
    const balloonAngle = rotation(layerMatrix("balloon"));
    const samples = Array.from({ length: 60 }, () => {
      advance(50);
      const point = anchorPosition("pointer", layerMatrix("pointer"));
      const supporting = layerMatrix("plate");
      return {
        x: point.x - origin.x,
        y: point.y - origin.y,
        swing: rotation(layerMatrix("balloon")) - balloonAngle,
        tilt: rotation(supporting) - baseAngle,
        sink: anchorPosition("plate", supporting).y - plateY,
        squeeze: scaleY - Math.hypot(supporting[2], supporting[3]),
      };
    });
    const swing = samples.map((sample) => sample.swing);
    expect(Math.min(...swing)).toBeLessThan(-5);
    expect(Math.max(...swing)).toBeGreaterThan(5);

    // 分别测从中间到两侧的单程锚点轨迹，避免把两条不同方向的直线算作弧线。
    const approach = samples.slice(0, 15);
    for (const arc of [approach, samples.slice(30, 45)]) {
      const tip = arc.at(-1)!;
      const chord = Math.hypot(tip.x, tip.y);
      expect(chord).toBeGreaterThan(1);
      const bend = Math.max(
        ...arc.map(
          (point) => Math.abs(tip.x * point.y - tip.y * point.x) / chord,
        ),
      );
      expect(bend).toBeGreaterThan(0.12);
    }

    const response = Math.max(
      ...samples.map((sample) => Math.abs(sample.tilt)),
    );
    expect(response).toBeGreaterThan(1);
    expect(response).toBeLessThan(3.5);
    expect(samples.some(({ swing, tilt }) => swing > 1 && tilt < -0.15)).toBe(
      true,
    );
    expect(samples.some(({ swing, tilt }) => swing < -1 && tilt > 0.15)).toBe(
      true,
    );
    expect(
      approach.some(
        (sample) =>
          Math.hypot(sample.x, sample.y) > 1 &&
          sample.sink > 0.15 &&
          sample.squeeze > 0.005,
      ),
    ).toBe(true);
    expect(widestMove(plate, layerMatrix("plate"))).toBeLessThan(0.08);

    // 左摆途中进入悬停不能跳回右摆的镜像。三层都要从各自的当前位置接续。
    advance(2330);
    const moving = ["plate", "pointer", "balloon"] as const;
    const before = moving.map(layerMatrix);
    player.update(500, "hover");
    for (const [i, layer] of moving.entries()) {
      expect(widestMove(before[i], layerMatrix(layer))).toBeLessThan(0.08);
    }
  });

  it("中途悬停、移出和退出都衔接当前位姿，悬停到位后继续轻动", async () => {
    const advance = await renderArtwork();
    const layers = ["pointer", "balloon"] as const;

    function change(pose: "idle" | "hover" | "exit") {
      const moving = [...layers, "plate"] as const;
      const before = moving.map(layerMatrix);
      player.update(500, pose);
      for (const [i, layer] of moving.entries()) {
        expect(widestMove(before[i], layerMatrix(layer))).toBeLessThan(0.08);
      }
    }

    advance(680);
    change("hover");
    advance(55);
    change("idle");
    advance(45);
    change("hover");
    advance(700);
    const ready = layers.map(layerMatrix);
    const excursion = [0, 0];
    for (let i = 0; i < 16; i++) {
      advance(100);
      for (const [j, layer] of layers.entries()) {
        excursion[j] = Math.max(
          excursion[j],
          widestMove(ready[j], layerMatrix(layer)),
        );
      }
    }
    for (const distance of excursion) expect(distance).toBeGreaterThan(0.08);
    change("exit");
  });
});
