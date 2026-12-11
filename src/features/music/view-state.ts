import { create } from "zustand";

/**
 * 保留音乐页的当前分区与搜索输入：进入全屏播放器或切去其他工作区再返回时，
 * 不会把用户重置回“发现音乐”并清空已输入的搜索词。
 */
interface MusicViewState {
  section: string;
  keyword: string;
  searchInput: string;
  setSection: (section: string) => void;
  setKeyword: (keyword: string) => void;
  setSearchInput: (searchInput: string) => void;
}

export const useMusicViewStore = create<MusicViewState>((set) => ({
  section: "discover",
  keyword: "",
  searchInput: "",
  setSection: (section) => set({ section }),
  setKeyword: (keyword) => set({ keyword }),
  setSearchInput: (searchInput) => set({ searchInput }),
}));
