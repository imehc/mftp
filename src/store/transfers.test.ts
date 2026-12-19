import { i18n } from "@lingui/core";
import { afterEach, describe, expect, it } from "vitest";

import { useTransfersStore } from "./transfers";

// store 内的 phase 文案走全局 i18n，未激活 locale 会直接抛错。
i18n.load("zh-CN", {});
i18n.activate("zh-CN");

afterEach(() => {
  useTransfersStore.setState({ transfers: [] });
});

describe("传输任务的来源类型", () => {
  it("显式传入的 kind 优先", () => {
    useTransfersStore.getState().start("t1", "上传 a.zip", { kind: "upload" });
    expect(useTransfersStore.getState().transfers[0].kind).toBe("upload");
  });

  it("未声明来源时回退到通用类型", () => {
    useTransfersStore.getState().start("t2", "未知任务");
    expect(useTransfersStore.getState().transfers[0].kind).toBe("other");
  });
});

describe("传输任务的结束时刻", () => {
  it("结束时记录 finishedAt，运行中没有该字段", () => {
    useTransfersStore
      .getState()
      .start("t3", "下载 b.zip", { kind: "download" });
    expect(
      useTransfersStore.getState().transfers[0].finishedAt,
    ).toBeUndefined();
    useTransfersStore.getState().finish("t3", "success");
    expect(useTransfersStore.getState().transfers[0].finishedAt).toBeTypeOf(
      "number",
    );
  });
});

describe("传输准备阶段的扫描文件计数", () => {
  it("扫描阶段记录累计文件数且不计算字节速率，进入传输阶段后自动清除", () => {
    useTransfersStore.getState().start("t4", "上传目录", { kind: "upload" });
    useTransfersStore.getState().updateProgressBatch([
      {
        id: "t4",
        phase: "扫描中",
        transferred: 0,
        total: null,
        scannedFiles: 18,
      },
    ]);
    expect(useTransfersStore.getState().transfers[0]).toMatchObject({
      phase: "扫描中",
      scannedFiles: 18,
      speed: null,
    });

    useTransfersStore.getState().updateProgressBatch([
      {
        id: "t4",
        phase: "上传文件夹中",
        transferred: 2048,
        total: 4096,
      },
    ]);
    expect(useTransfersStore.getState().transfers[0]).toMatchObject({
      phase: "上传文件夹中",
      scannedFiles: null,
      transferred: 2048,
      total: 4096,
    });
  });
});
