import { useState } from "react";

export interface TrackSelection {
  selecting: boolean;
  selectedIds: Set<string>;
  selectedCount: number;
  allSelected: boolean;
  indeterminate: boolean;
  enter: () => void;
  exit: () => void;
  toggle: (id: string) => void;
  toggleAll: () => void;
}

/** 列表级多选状态；切换分区、关键词或列表清空时自动退出，避免跨列表误操作。 */
export function useTrackSelection(
  ids: string[],
  scopeKey: string,
): TrackSelection {
  const [selecting, setSelecting] = useState(false);
  const [rawSelected, setRawSelected] = useState<Set<string>>(() => new Set());
  const [prevScope, setPrevScope] = useState(scopeKey);

  if (prevScope !== scopeKey) {
    setPrevScope(scopeKey);
    if (selecting) setSelecting(false);
    if (rawSelected.size) setRawSelected(new Set());
  }

  if (selecting && !ids.length) {
    setSelecting(false);
    if (rawSelected.size) setRawSelected(new Set());
  }

  const idSet = new Set(ids);
  const selectedIds = new Set<string>();
  for (const id of rawSelected) {
    if (idSet.has(id)) selectedIds.add(id);
  }
  const selectedCount = selectedIds.size;
  const allSelected = ids.length > 0 && selectedCount === ids.length;
  const indeterminate = selectedCount > 0 && selectedCount < ids.length;

  function enter() {
    if (!ids.length) return;
    setRawSelected(new Set());
    setSelecting(true);
  }

  function exit() {
    setSelecting(false);
    setRawSelected(new Set());
  }

  function toggle(id: string) {
    setRawSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    if (allSelected) {
      setRawSelected(new Set());
    } else {
      setRawSelected(new Set(ids));
    }
  }

  return {
    selecting: selecting && ids.length > 0,
    selectedIds,
    selectedCount,
    allSelected,
    indeterminate,
    enter,
    exit,
    toggle,
    toggleAll,
  };
}
