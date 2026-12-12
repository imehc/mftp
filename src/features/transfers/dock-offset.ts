import { create } from "zustand";

/** 右下角全局浮层（传输坞与 Toast）在桌面端共享的统一宽度与边距。 */
export const FLOATING_DOCK_WIDTH = "22rem";
export const FLOATING_DOCK_EDGE_PX = 16;

/**
 * 全局底部浮层协调状态：
 * - `bottomNavHeight`：移动端底部主导航实际高度（含安全区）；
 * - `miniPlayerHeight`：底部迷你播放器实际占用高度，供传输坞与 Toast 向上避让；
 * - `offset`：传输坞上报的总避让高度，供全局 `Toaster` 叠在正上方，杜绝浮层重叠。
 */
interface DockOffsetState {
  offset: number;
  miniPlayerHeight: number;
  bottomNavHeight: number;
  setOffset: (offset: number) => void;
  setMiniPlayerHeight: (height: number) => void;
  setBottomNavHeight: (height: number) => void;
}

export const useDockOffsetStore = create<DockOffsetState>((set) => ({
  offset: 0,
  miniPlayerHeight: 0,
  bottomNavHeight: 0,
  setOffset: (offset) => set({ offset }),
  setMiniPlayerHeight: (miniPlayerHeight) => set({ miniPlayerHeight }),
  setBottomNavHeight: (bottomNavHeight) => set({ bottomNavHeight }),
}));
