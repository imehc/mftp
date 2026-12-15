import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const app = readFileSync(
  new URL("../../src-tauri/src/app/mod.rs", import.meta.url),
  "utf8",
);
const events = app.slice(
  app.indexOf("fn on_run_event("),
  app.indexOf("fn shutdown("),
);

/** 提取从某个分支头开始到下一分支之前的代码片段。 */
function armBetween(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  assert.notEqual(start, -1, `未找到分支：${startMarker}`);
  const end = endMarker ? source.indexOf(endMarker, start) : source.length;
  assert.notEqual(end, -1, `未找到结束标记：${endMarker}`);
  return source.slice(start, end);
}

/** 按花括号配对提取以 `header` 开头的代码块正文。 */
function blockAfter(source, header) {
  const index = source.indexOf(header);
  assert.notEqual(index, -1, `未找到块头：${header}`);
  const open = source.indexOf("{", index + header.length);
  assert.notEqual(open, -1, `未找到左花括号：${header}`);
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === "{") depth += 1;
    else if (source[i] === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(open + 1, i);
    }
  }
  assert.fail(`花括号未闭合：${header}`);
}

test("主窗口销毁清空诊断，辅助窗口销毁不释放全局日志", () => {
  const destroyedArm = armBetween(
    events,
    "WindowEvent::Destroyed",
    "RunEvent::ExitRequested",
  );
  const mainBlock = blockAfter(destroyedArm, 'if label == "main"');
  assert.match(mainBlock, /state\.diagnostics\.clear\(\);/);
  // 确保该分支内没有落在 if label == "main" 之外的清空调用。
  const outsideMain = destroyedArm.replace(mainBlock, "");
  assert.doesNotMatch(outsideMain, /state\.diagnostics\.clear\(\)/);
});

test("退出请求在完成判断之前清空诊断，最终退出再次兜底", () => {
  const exitRequestedArm = armBetween(
    events,
    "RunEvent::ExitRequested { api, code, .. }",
    "RunEvent::Exit =>",
  );
  const clearIdx = exitRequestedArm.indexOf("state.diagnostics.clear();");
  const finishedIdx = exitRequestedArm.indexOf(
    "if state.lifecycle.is_finished()",
  );
  assert.notEqual(clearIdx, -1, "ExitRequested 分支缺少诊断清空");
  assert.notEqual(finishedIdx, -1, "ExitRequested 分支缺少完成判断");
  assert.ok(clearIdx < finishedIdx, "诊断清空应位于完成判断之前");

  const exitArm = armBetween(events, "RunEvent::Exit =>", "_ => {}");
  const exitClearIdx = exitArm.indexOf("state.diagnostics.clear();");
  const shutdownIdx = exitArm.indexOf("shutdown(app, &state.lifecycle, None)");
  assert.notEqual(exitClearIdx, -1, "Exit 分支缺少诊断清空");
  assert.notEqual(shutdownIdx, -1, "Exit 分支缺少 shutdown 兜底");
  assert.ok(exitClearIdx < shutdownIdx, "Exit 诊断清空应位于 shutdown 之前");

  // Android 退出时只释放内存密钥缓存，其他存储访问仍需拦截。
  const withoutSecretCache = events.replace(
    /\bstate\s*\.\s*storage\s*\.\s*clear_secret_cache\s*\(\s*\)\s*;/g,
    "",
  );
  assert.doesNotMatch(
    withoutSecretCache,
    /\b(?:activity_logs_clear|clear_activity_logs|logs_clear)\b|\bstate\s*\.\s*storage\s*\./,
  );
});
