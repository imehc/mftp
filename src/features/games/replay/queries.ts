import { frontendError } from "~/lib/errors";
import { ipcQuery } from "~/lib/query-client";

import { replayRepository } from "./repository";
import { validateReplay } from "./validation";

export function replayQuery(id: string) {
  const valid = replayRepository.guard(id);
  return {
    ...ipcQuery(
      [
        "game-replay",
        replayRepository.generation,
        id,
        replayRepository.revision(id),
      ],
      async () => {
        try {
          const record = await replayRepository.read(id);
          if (!valid() || !record?.finishedAt) return null;
          const validated = await validateReplay(record);
          return valid() ? validated : null;
        } catch (error) {
          if (error && typeof error === "object" && "payload" in error)
            throw error;
          throw frontendError("games:replay_read", "Replay read failed");
        }
      },
    ),
    // 大轨迹仅在详情/播放器有观察者时保留，切局后立即释放缓存。
    gcTime: 0,
  };
}
