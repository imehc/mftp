const noop = () => {};

const noopAsync = async () => {};

/** 移动端构建替身：不打包桌面端本地索引/译文包管理与对应 IPC。 */
export function usePoetryLocalData(
  _selectedPendingIds: string[],
  _syncBusy: boolean,
  _enabled: boolean,
) {
  return {
    bodyIndex: null,
    annotationsCount: null,
    translationPacks: [],
    onPacksChange: noop,
    extrasError: null,
    extrasLoading: false,
    refreshExtras: noop,
    busy: false,
    importLocal: noopAsync,
    toggleBodyIndex: noopAsync,
    installAnnotations: noopAsync,
    deleteAnnotations: noopAsync,
  };
}
