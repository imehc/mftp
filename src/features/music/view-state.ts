import { create } from "zustand";

const RECENT_STORAGE_KEY = "mftp-music-recent-searches";
const MAX_RECENT_KEYWORDS = 6;

function readRecentKeywords(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is string => typeof item === "string" && !!item.trim(),
      )
      .slice(0, MAX_RECENT_KEYWORDS);
  } catch {
    return [];
  }
}

function writeRecentKeywords(list: string[]) {
  try {
    localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // 隐私模式或存储受限时忽略持久化失败。
  }
}

/**
 * 保留音乐页的当前分区、搜索输入与桌面右侧队列停靠偏好：
 * 进入全屏播放器或切去其他工作区再返回时，不会把用户重置回“发现音乐”。
 */
interface MusicViewState {
  section: string;
  keyword: string;
  searchInput: string;
  recentKeywords: string[];
  queueDocked: boolean;
  miniPlayerMinimized: boolean;
  setSection: (section: string) => void;
  setKeyword: (keyword: string) => void;
  setSearchInput: (searchInput: string) => void;
  clearSearch: () => void;
  addRecentKeyword: (keyword: string) => void;
  removeRecentKeyword: (keyword: string) => void;
  clearRecentKeywords: () => void;
  setQueueDocked: (docked: boolean) => void;
  toggleQueueDocked: () => void;
  setMiniPlayerMinimized: (minimized: boolean) => void;
}

export const useMusicViewStore = create<MusicViewState>((set) => ({
  section: "discover",
  keyword: "",
  searchInput: "",
  recentKeywords: readRecentKeywords(),
  queueDocked: false,
  miniPlayerMinimized: false,
  setSection: (section) => set({ section }),
  setKeyword: (keyword) => set({ keyword }),
  setSearchInput: (searchInput) => set({ searchInput }),
  clearSearch: () => set({ keyword: "", searchInput: "" }),
  addRecentKeyword: (raw) =>
    set((state) => {
      const value = raw.trim();
      if (!value) return state;
      const next = [
        value,
        ...state.recentKeywords.filter((item) => item !== value),
      ].slice(0, MAX_RECENT_KEYWORDS);
      writeRecentKeywords(next);
      return { recentKeywords: next };
    }),
  removeRecentKeyword: (raw) =>
    set((state) => {
      const next = state.recentKeywords.filter((item) => item !== raw);
      writeRecentKeywords(next);
      return { recentKeywords: next };
    }),
  clearRecentKeywords: () => {
    writeRecentKeywords([]);
    set({ recentKeywords: [] });
  },
  setQueueDocked: (queueDocked) => set({ queueDocked }),
  toggleQueueDocked: () =>
    set((state) => ({ queueDocked: !state.queueDocked })),
  setMiniPlayerMinimized: (miniPlayerMinimized) => set({ miniPlayerMinimized }),
}));
