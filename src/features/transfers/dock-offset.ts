import { create } from "zustand";

/**
 * 全局底部浮层协调状态：
 * - `miniPlayerHeight`：底部迷你播放器实际占用高度，供传输坞与 Toast 向上避让；
 * - `offset`：传输坞上报的总避让高度，供全局 `Toaster` 叠在正上方，杜绝浮层重叠。
 */
interface DockOffsetState {
  offset: number;
  miniPlayerHeight: number;
  setOffset: (offset: number) => void;
  setMiniPlayerHeight: (height: number) => void;
}

export const useDockOffsetStore = create<DockOffsetState>((set) => ({
  offset: 0,
  miniPlayerHeight: 0,
  setOffset: (offset) => set({ offset }),
  setMiniPlayerHeight: (miniPlayerHeight) => set({ miniPlayerHeight }),
}));
