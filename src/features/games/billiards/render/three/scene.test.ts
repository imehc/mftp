import { Group, type WebGLRenderer } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  CHINESE_EIGHT,
  SNOOKER,
  type TableEquipment,
} from "../../physics/equipment";
import { createInitialState } from "../../rules/rules";
import { createSnookerState } from "../../rules/snooker";
import { createCue } from "./cue";
import { createTableInput } from "./input";
import { createIntro } from "./intro";
import { createScene } from "./scene";

const mocks = vi.hoisted(() => ({
  disposeIntro: vi.fn(),
  disposeInput: vi.fn(),
  disposeResources: vi.fn(),
  syncBalls: vi.fn(),
  prepareRack: vi.fn((_state: unknown) => true),
  updateRack: vi.fn(),
  finishRack: vi.fn(),
  preview: vi.fn(() => null),
}));

vi.mock("../audio", () => ({
  playCueImpact: vi.fn(),
  stopBilliardsAudio: vi.fn(),
}));
vi.mock("../aim-preview", () => ({
  createAimPreview: () => ({
    invalidate: vi.fn(),
    get: mocks.preview,
    dispose: vi.fn(),
  }),
}));
vi.mock("./balls", () => ({
  createBallLayer: () => ({
    layer: new Group(),
    meshes: new Map(),
    sync: mocks.syncBalls,
  }),
}));
vi.mock("./ball-selection", () => ({
  createBallSelection: () => ({
    layer: new Group(),
    active: false,
    set: vi.fn(),
    preview: vi.fn(),
    select: vi.fn(),
    resize: vi.fn(),
    reconcile: vi.fn(),
    cancel: vi.fn(),
    dispose: vi.fn(),
  }),
}));
vi.mock("./table", () => ({ buildTable: () => new Group() }));
vi.mock("./cue", () => ({
  createCue: vi.fn(() => ({ layer: new Group(), pose: vi.fn() })),
}));
vi.mock("./hud", () => ({
  createHud: () => ({
    layer: new Group(),
    clear: vi.fn(),
    guide: vi.fn(),
    opacity: vi.fn(),
    resize: vi.fn(),
  }),
}));
vi.mock("./lighting", () => ({
  createLighting: () => ({ entrance: vi.fn(), dispose: vi.fn() }),
}));
vi.mock("./resources", () => ({
  createResources: () => ({ dispose: mocks.disposeResources }),
}));
vi.mock("./clock", () => ({
  createRenderClock: () => ({ invalidate: vi.fn(), dispose: vi.fn() }),
}));
vi.mock("./input", () => ({
  createTableInput: vi.fn(() => ({
    cancel: vi.fn(),
    dispose: mocks.disposeInput,
  })),
}));
vi.mock("./intro", () => ({
  createIntro: vi.fn(() => ({ dispose: mocks.disposeIntro })),
}));
vi.mock("./rack-intro", () => ({
  createRackIntro: () => {
    let active = false;
    return {
      layer: new Group(),
      get active() {
        return active;
      },
      prepare(state: unknown) {
        active = mocks.prepareRack(state);
        return active;
      },
      update: mocks.updateRack,
      finish() {
        active = false;
        mocks.finishRack();
      },
    };
  },
}));

function setup(
  compile: Promise<void> = Promise.resolve(),
  resume = false,
  reduced = false,
  equipment: TableEquipment = CHINESE_EIGHT,
) {
  vi.stubGlobal("window", { matchMedia: () => ({ matches: reduced }) });
  const renderer = {
    domElement: {
      style: { opacity: "1" },
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    },
    compileAsync: vi.fn(() => compile),
  } as unknown as WebGLRenderer;
  const surface = {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  } as unknown as HTMLElement;
  const callbacks = {
    onPowerPreview: vi.fn(),
    onShot: vi.fn(() => true),
    onPlaceCue: vi.fn(),
    onReady: vi.fn(),
    onError: vi.fn(),
  };
  const state =
    equipment.id === "snooker"
      ? createSnookerState(15)
      : createInitialState("practice");
  const scene = createScene(
    renderer,
    surface,
    callbacks,
    equipment,
    state.balls.map((ball) => ball.id),
    false,
    false,
    resume,
  );
  scene.resize({
    width: 1024,
    height: 600,
    table: { x: 0, y: 0, width: 1024, height: 600 },
    portrait: false,
  });
  scene.setPosition(state, true);
  const input = vi.mocked(createTableInput).mock.lastCall![2];
  return { scene, state, callbacks, input, renderer, surface };
}

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("台球入场场景生命周期", () => {
  it("手势和关闭选球只监听原输入面，绘制画布不接收指针事件", () => {
    const { scene, renderer, surface } = setup();
    expect(vi.mocked(createTableInput).mock.lastCall?.[0]).toBe(surface);
    expect(surface.addEventListener).toHaveBeenCalledWith(
      "pointerdown",
      expect.any(Function),
    );
    expect(renderer.domElement.addEventListener).not.toHaveBeenCalled();
    scene.destroy();
    expect(surface.removeEventListener).toHaveBeenCalledWith(
      "pointerdown",
      expect.any(Function),
    );
  });

  it("力度条使用当前瞄准并同步球杆后拉，出杆后锁定两种输入", async () => {
    const { scene, callbacks, input } = setup();
    expect(scene.beginPowerShot()).toBe(false);
    await Promise.resolve();
    vi.mocked(createIntro).mock.lastCall![0].ready();
    const cue = vi.mocked(createCue).mock.results.at(-1)!.value;
    const angle = cue.pose.mock.lastCall![2];
    scene.setFollowDraw(0.7);
    expect(scene.beginPowerShot()).toBe(true);
    expect(input.enabled()).toBe(false);
    scene.updateShotPower(0.6);
    expect(cue.pose.mock.lastCall![2]).toBe(angle);
    expect(cue.pose.mock.lastCall![3]).toBe(0.6);
    scene.releasePowerShot();
    scene.releasePowerShot();
    expect(callbacks.onShot).toHaveBeenCalledExactlyOnceWith(angle, 0.6);
    expect(input.enabled()).toBe(false);
    expect(scene.beginPowerShot()).toBe(false);
    scene.destroy();
  });

  it("仅瞄准设置传到球桌输入，切换取消旧手势且力度条沿新角度出杆", async () => {
    const { scene, state, callbacks, input } = setup();
    await Promise.resolve();
    vi.mocked(createIntro).mock.lastCall![0].ready();
    const cue = state.balls.find((ball) => ball.id === 0)!;
    input.down({ x: cue.x - 1, y: cue.y });
    scene.setAimOnly(true);
    input.up({ x: cue.x - 1, y: cue.y });
    expect(callbacks.onShot).not.toHaveBeenCalled();
    input.down({ x: cue.x, y: cue.y - 1 });
    input.move({ x: cue.x, y: cue.y - 2 });
    // 手势尚未释放时就请求完整参考线，不能依赖 up 恢复静止预览。
    expect(mocks.preview).toHaveBeenLastCalledWith(
      state.balls,
      Math.PI / 2,
      0.5,
      0,
    );
    input.up({ x: cue.x, y: cue.y - 2 });
    expect(callbacks.onShot).not.toHaveBeenCalled();
    expect(callbacks.onPowerPreview).toHaveBeenLastCalledWith(0);
    scene.beginPowerShot();
    scene.updateShotPower(0.6);
    scene.releasePowerShot();
    expect(callbacks.onShot).toHaveBeenCalledExactlyOnceWith(Math.PI / 2, 0.6);
    scene.destroy();
  });

  it("低力度只延长瞄准预览，实际出杆仍使用当前力度", async () => {
    const { scene, callbacks } = setup();
    await Promise.resolve();
    vi.mocked(createIntro).mock.lastCall![0].ready();
    scene.beginPowerShot();
    scene.updateShotPower(0.1);
    expect(mocks.preview).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.any(Number),
      0.5,
      0,
    );
    scene.updateShotPower(0.8);
    expect(mocks.preview).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.any(Number),
      0.8,
      0,
    );
    scene.updateShotPower(0.1);
    scene.releasePowerShot();
    expect(callbacks.onShot).toHaveBeenCalledExactlyOnceWith(
      expect.any(Number),
      0.1,
    );
    scene.destroy();
  });

  it.each(["取消", "回合更新", "禁用", "选球", "布局更新"])(
    "%s 会结束力度条输入，迟到释放不出杆",
    async (reason) => {
      const { scene, state, callbacks } = setup();
      await Promise.resolve();
      vi.mocked(createIntro).mock.lastCall![0].ready();
      scene.beginPowerShot();
      scene.updateShotPower(0.7);
      if (reason === "取消") scene.cancelInput();
      if (reason === "布局更新")
        scene.resize({
          width: 900,
          height: 500,
          table: { x: 120, y: 30, width: 650, height: 420 },
          portrait: false,
        });
      if (reason === "回合更新")
        scene.setPosition({ ...state, shotCount: 1 }, true);
      if (reason === "禁用") scene.setPosition(state, false);
      if (reason === "选球") scene.setSelection({ ids: [1], selectedId: null });
      scene.releasePowerShot();
      expect(callbacks.onShot).not.toHaveBeenCalled();
      expect(callbacks.onPowerPreview).toHaveBeenLastCalledWith(0);
      scene.destroy();
    },
  );

  it("最新对局拒绝击球时释放待击球锁，不阻塞下一次操作", async () => {
    const { scene, callbacks, input } = setup();
    await Promise.resolve();
    vi.mocked(createIntro).mock.lastCall![0].ready();
    callbacks.onShot.mockReturnValue(false);
    scene.beginPowerShot();
    scene.updateShotPower(0.7);
    scene.releasePowerShot();
    expect(callbacks.onShot).toHaveBeenCalledTimes(1);
    expect(input.enabled()).toBe(true);
    expect(scene.beginPowerShot()).toBe(true);
    scene.destroy();
  });

  it("斯诺克直接全桌淡入且不创建摆球工具", async () => {
    const { scene, callbacks, state } = setup(
      Promise.resolve(),
      false,
      false,
      SNOOKER,
    );
    await Promise.resolve();
    expect(mocks.prepareRack).not.toHaveBeenCalled();
    const intro = vi.mocked(createIntro).mock.lastCall![0];
    expect(intro.resume).toBe(true);
    intro.ready();
    expect(callbacks.onReady).toHaveBeenCalledTimes(1);
    const cue = vi.mocked(createCue).mock.results.at(-1)!.value;
    expect(cue.pose.mock.lastCall?.[4]).toEqual(state.balls);
    scene.destroy();
  });

  it("预热和入场期间锁定输入，完成时才交接最新请求的交互状态", async () => {
    const { scene, state, callbacks, input, renderer } = setup();
    expect(input.enabled()).toBe(false);
    expect(renderer.domElement.style.opacity).toBe("0");
    await Promise.resolve();
    expect(createIntro).toHaveBeenCalledTimes(1);
    const cue = vi.mocked(createCue).mock.results.at(-1)!.value;
    const poses = cue.pose.mock.calls.length;
    const intro = vi.mocked(createIntro).mock.lastCall![0];
    expect(renderer.domElement.style.opacity).toBe("0");
    intro.reveal(0.5);
    intro.update();
    expect(renderer.domElement.style.opacity).toBe("0.5");
    expect(cue.pose).toHaveBeenCalledTimes(poses);
    expect(mocks.prepareRack).toHaveBeenCalledTimes(1);
    expect(mocks.updateRack).toHaveBeenCalled();
    const syncs = mocks.syncBalls.mock.calls.length;
    scene.setPosition(state, false);
    expect(mocks.syncBalls).toHaveBeenCalledTimes(syncs);
    vi.mocked(createIntro).mock.lastCall![0].ready();
    expect(input.enabled()).toBe(false);
    expect(callbacks.onReady).toHaveBeenCalledTimes(1);
    expect(mocks.finishRack).toHaveBeenCalledTimes(1);
    intro.ready();
    expect(callbacks.onReady).toHaveBeenCalledTimes(1);
    scene.setPosition(state, true);
    expect(input.enabled()).toBe(true);
    expect(createIntro).toHaveBeenCalledTimes(1);
    scene.destroy();
  });

  it.each([
    [true, false],
    [false, true],
  ])(
    "恢复或减少动态效果不创建球框（恢复：%s，减少：%s）",
    async (resume, reduced) => {
      const { scene } = setup(Promise.resolve(), resume, reduced);
      await Promise.resolve();
      expect(mocks.prepareRack).not.toHaveBeenCalled();
      expect(vi.mocked(createIntro).mock.lastCall![0].resume).toBe(true);
      scene.destroy();
    },
  );

  it("预热失败沿用错误回调且不交接输入", async () => {
    const error = new Error("shader warmup failed");
    const { scene, callbacks, input } = setup(Promise.reject(error));
    await Promise.resolve();
    await Promise.resolve();
    expect(callbacks.onError).toHaveBeenCalledWith(error);
    expect(callbacks.onReady).not.toHaveBeenCalled();
    expect(input.enabled()).toBe(false);
    scene.destroy();
  });

  it("入场同步不打断临时球位，完成时以最新真实快照收尾", async () => {
    const { scene, state } = setup();
    await Promise.resolve();
    const next = {
      ...state,
      balls: state.balls.map((ball) => ({ ...ball, x: ball.x + 0.01 })),
    };
    const syncs = mocks.syncBalls.mock.calls.length;
    scene.setPosition(next, true);
    expect(mocks.syncBalls).toHaveBeenCalledTimes(syncs);
    vi.mocked(createIntro).mock.lastCall![0].ready();
    expect(mocks.syncBalls).toHaveBeenLastCalledWith(next.balls);
    scene.destroy();
  });

  it("着色器预热结束前销毁，不创建入场动画也不再通知就绪", async () => {
    let finishCompile = () => {};

    const compile = new Promise<void>((resolve) => {
      finishCompile = resolve;
    });
    const { scene, callbacks, input } = setup(compile);
    scene.destroy();
    finishCompile();
    await Promise.resolve();
    expect(createIntro).not.toHaveBeenCalled();
    expect(callbacks.onReady).not.toHaveBeenCalled();
    expect(input.enabled()).toBe(false);
    expect(mocks.disposeResources).toHaveBeenCalledTimes(1);
  });

  it("入场中销毁幂等，迟到完成不会重新开启输入或通知游戏", async () => {
    const { scene, callbacks, input } = setup();
    await Promise.resolve();
    const complete = vi.mocked(createIntro).mock.lastCall![0].ready;
    scene.destroy();
    scene.destroy();
    complete();
    expect(input.enabled()).toBe(false);
    expect(callbacks.onReady).not.toHaveBeenCalled();
    expect(mocks.disposeIntro).toHaveBeenCalledTimes(1);
    expect(mocks.disposeInput).toHaveBeenCalledTimes(1);
    expect(mocks.disposeResources).toHaveBeenCalledTimes(1);
  });
});
