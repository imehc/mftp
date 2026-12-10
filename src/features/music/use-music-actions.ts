import { useLingui } from "@lingui/react/macro";
import { useRef, useState } from "react";
import { toast } from "sonner";

import type { MusicLibraryAction } from "~/bindings";
import { describeError } from "~/lib/errors";
import { musicLibraryUpdate } from "~/lib/ipc";
import {
  invalidateData,
  queryClient,
  queryScopeGuard,
} from "~/lib/query-client";

export function useMusicActions() {
  const { t } = useLingui();
  const active = useRef(false);
  const [busy, setBusy] = useState(false);

  async function run(operation: () => Promise<unknown>) {
    if (active.current) return false;
    active.current = true;
    setBusy(true);
    try {
      await operation();
      return true;
    } catch (error) {
      toast.error(describeError(error, t));
      return false;
    } finally {
      active.current = false;
      setBusy(false);
    }
  }

  async function update(action: MusicLibraryAction) {
    const valid = queryScopeGuard(queryClient, "music");
    await musicLibraryUpdate(action);
    if (valid()) void invalidateData(["music"]);
  }

  return { busy, run, update };
}
