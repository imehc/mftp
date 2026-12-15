import { afterEach, beforeEach, expect, it, vi } from "vitest";

import {
  pickFileNative,
  pickFilePathNative,
  pickFilePathsNative,
  readFileNative,
} from "./files";

const { filesystemPickFiles } = vi.hoisted(() => ({
  filesystemPickFiles: vi.fn(),
}));
const { readFile } = vi.hoisted(() => ({ readFile: vi.fn() }));
vi.mock("@tauri-apps/plugin-fs", () => ({ readFile }));
vi.mock("~/lib/platform", () => ({ isMobilePlatform: () => false }));
vi.mock("~/lib/ipc", () => ({ filesystemPickFiles }));

beforeEach(() => {
  vi.stubGlobal("window", { __TAURI_INTERNALS__: {} });
  filesystemPickFiles.mockReset();
  filesystemPickFiles.mockResolvedValue(["/tmp/paint.png"]);
  readFile.mockReset();
  readFile.mockResolvedValue(new Uint8Array([1, 2, 3]));
});

afterEach(() => vi.unstubAllGlobals());

it.each([
  { name: "单选", pick: pickFilePathNative, multiple: false },
  { name: "多选", pick: pickFilePathsNative, multiple: true },
])(
  "$name 将文件选择请求交由 Rust 侧对话框并自动授权",
  async ({ pick, multiple }) => {
    await pick({ filterName: "依赖文件", extensions: ["*"] });
    expect(filesystemPickFiles).toHaveBeenCalledOnce();
    expect(filesystemPickFiles).toHaveBeenCalledWith({
      title: null,
      multiple,
      filterName: "依赖文件",
      extensions: ["*"],
    });
  },
);

it("指定后缀时保留过滤参数并返回 Rust 侧对话框授权的路径", async () => {
  const path = await pickFilePathNative({
    filterName: "图片",
    extensions: ["png", "jpg"],
  });
  expect(path).toBe("/tmp/paint.png");
  expect(filesystemPickFiles).toHaveBeenCalledWith({
    title: null,
    multiple: false,
    filterName: "图片",
    extensions: ["png", "jpg"],
  });
});

it.each([
  ["/Volumes/Media/照片.PNG", "照片.PNG", "image/png"],
  ["C:\\Media\\clip.MOV", "clip.MOV", "video/quicktime"],
  ["/media/clip.m4v", "clip.m4v", "video/x-m4v"],
  ["/media/unknown.bin", "unknown.bin", ""],
])("原生路径 %s 保留文件名、字节和媒体类型", async (path, name, type) => {
  const file = await readFileNative(path);
  expect(readFile).toHaveBeenCalledWith(path);
  expect(file.name).toBe(name);
  expect(file.type).toBe(type);
  expect(new Uint8Array(await file.arrayBuffer())).toEqual(
    new Uint8Array([1, 2, 3]),
  );
});

it("文件选择与拖放使用相同的原生文件读取结果", async () => {
  const file = await pickFileNative({
    filterName: "图片",
    extensions: ["png"],
  });
  expect(file).toBeInstanceOf(File);
  expect(file && file.name).toBe("paint.png");
  expect(file && file.type).toBe("image/png");
});

it("读取失败原样保留结构化错误且不重试", async () => {
  const error = {
    kind: "external",
    code: "fs:read",
    message: "Read failed",
    args: {},
  };
  readFile.mockRejectedValue(error);
  await expect(readFileNative("/media/paint.png")).rejects.toBe(error);
  expect(readFile).toHaveBeenCalledOnce();
});
