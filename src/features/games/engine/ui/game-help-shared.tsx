import { Trans } from "@lingui/react/macro";

/** 棋类共享悔棋说明，避免各游戏重复维护同义文案与翻译条目。 */
export function BoardUndoHelp() {
  return (
    <Trans>
      标题栏右侧可悔棋：同屏撤回上一手，人机与联机退回你上次行动前，联机需对方同意。
    </Trans>
  );
}

/** 棋类共享翻转说明。 */
export function BoardFlipHelp() {
  return <Trans>更多菜单可翻转棋盘，仅改变显示方向。</Trans>;
}

/** 单人谜题共享计时、撤销与自动存档说明。 */
export function PuzzleTimingUndoHelp() {
  return (
    <Trans>
      首次操作开始计时，切页或后台自动暂停；最多撤销 500
      步，使用撤销的成绩会单独标记。离开页面自动保存进度。
    </Trans>
  );
}
