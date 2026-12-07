import { z } from "zod";

export const replayGameIdSchema = z.enum([
  "gomoku",
  "go",
  "reversi",
  "xiangqi",
  "chess",
  "junqi",
  "billiards",
  "sliding-puzzle",
  "magic-cube",
]);

export type ReplayGameId = z.infer<typeof replayGameIdSchema>;

// 归档仅保存获准观察；原始动作、房间身份和恢复凭据不进入回放。
export const replayFrameSchema = z.object({
  // 有效操作的发生时间；初始帧为开局时间，旧存档缺失时不补造。
  atMs: z.number().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
  positions: z.array(z.unknown()).min(1).max(2),
  activeSeat: z.number().int().min(0).max(1).nullable(),
  finished: z.boolean(),
  presentation: z.unknown().optional(),
});

export type ReplayFrame = z.infer<typeof replayFrameSchema>;

export const replayDocumentSchema = z
  .object({
    version: z.literal(1),
    id: z.string().min(1).max(160),
    gameId: replayGameIdSchema,
    rulesVersion: z.number().int().positive(),
    views: z.array(z.number().int().min(0).max(1)).min(1).max(2),
    defaultView: z.number().int().min(0).max(1),
    frames: z.array(replayFrameSchema).min(1).max(100_001),
    complete: z.boolean(),
    finishedAt: z.number().nonnegative().nullable(),
  })
  .superRefine((record, ctx) => {
    if (
      new Set(record.views).size !== record.views.length ||
      !record.views.includes(record.defaultView) ||
      record.frames.some(
        (frame) => frame.positions.length !== record.views.length,
      ) ||
      (record.finishedAt !== null &&
        (!record.complete || !record.frames.at(-1)?.finished))
    ) {
      ctx.addIssue({ code: "custom", message: "Invalid replay timeline" });
    }
    let previous = 0;
    for (const frame of record.frames) {
      if (frame.atMs === undefined) continue;
      if (frame.atMs < previous)
        ctx.addIssue({ code: "custom", message: "Invalid replay timing" });
      previous = frame.atMs;
    }
  });

export type ReplayDocument = z.infer<typeof replayDocumentSchema>;

export type ReplayAvailability =
  "ready" | "saving" | "failed" | "incomplete" | "evicted";

export const MAX_REPLAY_BYTES = 16 * 1024 * 1024;
export const MAX_REPLAY_TOTAL_BYTES = 128 * 1024 * 1024;
export const MAX_REPLAY_DECODED_BYTES = 128 * 1024 * 1024;
// 按 JSON 的 UTF-16 大小估算，给对象开销、压缩及正在写入的副本留余量。
export const MAX_REPLAY_RECORDING_BYTES = 32 * 1024 * 1024;
