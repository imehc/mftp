/**
 * 台球游戏界面外壳：顶部栏（音量、重开/退出）、后台预热物理引擎与音频，
 * 以及无缝开局模式切换。球桌手势同时瞄准与蓄力；力度条沿当前方向蓄力，松手击球。
 */
import "./billiards.css";

import { Trans, useLingui } from "@lingui/react/macro";
import { useNavigate } from "@tanstack/react-router";
import { TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "~/components/ui/button";
import { StateView } from "~/components/workbench";
import { describeError, toIpcError } from "~/lib/errors";
import { useMediaQuery } from "~/lib/use-media-query";
import { useSettingsStore } from "~/store/settings";
import type { AppError } from "~/types";

import { useGameSetup } from "../engine/storage/setup-preferences";
import { BoardGameHeader } from "../engine/ui/BoardGameHeader";
import { GameHeaderActionsProvider } from "../engine/ui/GameHeaderActions";
import { GameSessionNotice } from "../engine/ui/GameSessionNotice";
import { useGameLifecycle } from "../engine/use-game-session";
import {
  releaseWarmWorker,
  warmSimulationWorker,
} from "./physics/simulation-client";
import {
  prepareBilliardsAudio,
  setGameAudioVolume,
  unlockAudio,
} from "./render/audio";
import { billiardsSessions } from "./session";
import type { BilliardsDiscipline } from "./types";
import { BilliardsHelp } from "./ui/BilliardsHelp";
import { BilliardsMatch } from "./ui/BilliardsMatch";
import { BilliardsModeMenu } from "./ui/BilliardsModeMenu";

export default function BilliardsGame() {
  return (
    <GameHeaderActionsProvider>
      <BilliardsGameContent />
    </GameHeaderActionsProvider>
  );
}

function BilliardsGameContent() {
  const { t } = useLingui();
  const navigate = useNavigate();
  // 现代手机横屏宽度常超过 768px，以短视口高度 + 横屏判定避免竖排压扁球桌。
  const landscape = useMediaQuery(
    "(orientation: landscape) and (max-height: 32rem)",
  );
  const [physicsError, setPhysicsError] = useState<AppError | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [physicsReady, setPhysicsReady] = useState(false);
  const [preference, updateSetup] = useGameSetup("billiards");
  const discipline = preference.discipline ?? "eight-ball";
  const setDiscipline = (discipline: BilliardsDiscipline) =>
    updateSetup({ discipline });
  const lifecycle = useGameLifecycle(billiardsSessions);
  const { mode, matchKey } = lifecycle;
  const [matchFinished, setMatchFinished] = useState(false);
  const gamesVolume = useSettingsStore((s) => s.gamesVolume);

  /** 退出对局后清理当前会话并直接返回小游戏大厅。 */
  const exitMatch = () => {
    setMatchFinished(false);
    void lifecycle.exit().then((ok) => {
      if (ok) void navigate({ to: "/", search: { category: "games" } });
    });
  };

  const restartMatch = () => {
    setMatchFinished(false);
    lifecycle.restart();
  };

  // 进入台球页即在后台预热物理引擎与音效，点击「开始对局」无需再弹加载页。
  useEffect(() => {
    let cancelled = false;
    void Promise.all([warmSimulationWorker(), prepareBilliardsAudio()])
      .then(() => {
        if (!cancelled) setPhysicsReady(true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      releaseWarmWorker();
    };
  }, []);

  // 让 WebAudio 主增益与持久化的设置保持同步。
  useEffect(() => {
    setGameAudioVolume(gamesVolume);
  }, [gamesVolume]);

  useEffect(() => {
    if (mode === null) return;
    let cancelled = false;
    // 物理引擎只在模拟 worker 内初始化：正常开局会直接接管预热 worker；
    // 恢复存档或预热尚未完成时继续在此兜底等待并在失败时允许重试。
    const session = billiardsSessions.ensureSession();
    void Promise.all([session?.ready?.(), prepareBilliardsAudio()])
      .then(() => {
        if (!cancelled) setPhysicsReady(true);
      })
      .catch((error) => {
        if (!cancelled) {
          setPhysicsReady(false);
          setPhysicsError(toIpcError(error).payload);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [mode, attempt]);

  const loading = (!physicsReady || physicsError !== null) && mode !== null;
  const headerProps = {
    active: mode !== null,
    finished: matchFinished,
    canExitWithoutConfirmation: billiardsSessions.canExitWithoutConfirmation,
    landscape,
    onRestart: restartMatch,
    onExit: exitMatch,
  };
  return (
    <div className="flex h-full min-h-0 flex-col">
      <main
        data-bottom-inset="scroll"
        data-landscape={landscape && mode !== null}
        className="billiards-game ui-density-adaptive bg-background text-foreground flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        {loading || mode === null ? (
          <>
            <BoardGameHeader
              title={<Trans>台球</Trans>}
              {...headerProps}
              canRestart={mode !== null && !loading}
              help={<BilliardsHelp discipline={discipline} />}
            />
            <GameSessionNotice
              store={billiardsSessions}
              onRestore={unlockAudio}
            />
          </>
        ) : null}
        {loading ? (
          physicsError ? (
            <StateView
              kind="error"
              className="flex-1"
              icon={<TriangleAlert className="size-4" />}
              title={describeError(physicsError, t)}
              action={
                <Button
                  variant="soft"
                  size="sm"
                  onClick={() => {
                    setPhysicsError(null);
                    setAttempt((value) => value + 1);
                  }}
                >
                  <Trans>重试</Trans>
                </Button>
              }
            />
          ) : (
            <StateView
              kind="loading"
              className="flex-1"
              title={<Trans>正在加载物理引擎…</Trans>}
            />
          )
        ) : mode === null ? (
          lifecycle.canStart ? (
            <BilliardsModeMenu
              discipline={discipline}
              onDisciplineChange={setDiscipline}
              onBeforeStart={async () => {
                // 在点击手势的同步阶段立即解锁 WebAudio（满足 iOS 自动播放策略）。
                unlockAudio();
                // 等待后台预热完成（通常已 0ms 就绪），失败则交由对局加载态显示错误恢复。
                try {
                  await Promise.all([
                    warmSimulationWorker(),
                    prepareBilliardsAudio(),
                  ]);
                  setPhysicsReady(true);
                  setPhysicsError(null);
                } catch {
                  setPhysicsReady(false);
                }
              }}
              onStart={(nextMode) => {
                // 进入对局是一次用户手势——正是解锁 WebAudio 的恰当时机
                // （iOS 自动播放策略）。
                unlockAudio();
                setMatchFinished(false);
                lifecycle.start(nextMode);
              }}
            />
          ) : null
        ) : (
          <BilliardsMatch
            key={matchKey}
            mode={mode}
            headerProps={headerProps}
            onRematch={() => {
              // 每次重赛交换开球方，让 AI 与玩家轮流开球。
              lifecycle.rematch((m) =>
                m?.kind === "ai"
                  ? {
                      ...m,
                      playerBreaks: !m.playerBreaks,
                    }
                  : m?.kind === "hotseat"
                    ? { ...m, firstSeat: 1 - (m.firstSeat ?? 0) }
                    : m,
              );
              setMatchFinished(false);
            }}
            onExit={exitMatch}
            onFinishedChange={setMatchFinished}
          />
        )}
      </main>
    </div>
  );
}
