import { resolve } from "node:path";

import { lingui } from "@lingui/vite-plugin";
import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { defineConfig } from "vite";

import { readBuildInfo } from "./scripts/build-info.mjs";
import {
  platformAliases,
  platformBuildPlugin,
  platformRouteOptions,
} from "./scripts/platform-vite.ts";
import { buildPlatform, supports } from "./scripts/platforms.mjs";

const host = process.env.TAURI_DEV_HOST;
const devHost = host || "127.0.0.1";

// https://vite.dev/config/
export default defineConfig(({ command, isPreview }) => {
  const target = command === "build" || isPreview ? buildPlatform() : null;
  // 关于页展示的构建快照；dev server 也注入，保证本地调试不是一片占位符。
  const buildInfo = readBuildInfo({
    mode: command === "build" ? "Release" : "Debug",
  });
  return {
    define: {
      __MFTP_PLATFORM__: JSON.stringify(target ?? "web"),
      __MFTP_BUILD_INFO__: JSON.stringify(buildInfo),
    },
    plugins: [
      platformBuildPlugin(target),
      tanstackRouter({
        target: "react",
        ...platformRouteOptions(target),
        autoCodeSplitting: true,
      }),
      react(),
      // Lingui 先展开宏；React Compiler 继续由 Babel 处理。
      lingui({ macroTransform: true }),
      babel({ presets: [reactCompilerPreset()] }),
      tailwindcss(),
    ],

    // 为 Tauri 开发定制的 Vite 配置，仅在 `tauri dev` 或 `tauri build` 时生效
    //
    // 1. 避免 Vite 隐藏 Rust 编译错误
    clearScreen: false,
    // 2. Tauri 需要固定端口，若端口被占用则直接失败
    server: {
      port: 1420,
      strictPort: true,
      // 避免 macOS 将 localhost 优先解析到 ::1，导致受限环境无法监听。
      host: devHost,
      ws: host
        ? {
            protocol: "ws",
            host,
            port: 1421,
          }
        : undefined,
      watch: {
        // 3. 让 Vite 忽略监听 `src-tauri` 目录
        ignored: ["**/src-tauri/**"],
      },
    },
    build: {
      outDir: target ? `dist/${target}` : "dist",
      rolldownOptions: {
        input:
          target && supports(target, "selectionTranslation")
            ? {
                main: resolve("index.html"),
                selection: resolve("selection.html"),
              }
            : undefined,
        output: {
          codeSplitting: {
            groups: [
              {
                debugName: "vendor-groups",
                // 避免重型按需分组（如 vendor-form / vendor-charts）反向吸收共享底层包
                // （如 @tanstack/store），导致首屏入口反过来预加载按需分组。
                includeDependenciesRecursively: false,
                name(id) {
                  // 把 Vite 的动态导入预加载辅助函数放进一个很小的共享 chunk。
                  // 否则第一个用到它的“重消费者”会把整个特性
                  // vendor chunk（Pixi）拉进首屏 HTML 的 modulepreload 列表。
                  if (id.includes("vite/preload-helper"))
                    return "runtime-preload";
                  if (!id.includes("node_modules")) return;
                  if (
                    id.includes("/@mftp/liquid-glass/") ||
                    id.includes("/@ui-sdk/")
                  )
                    return "vendor-liquid-glass";
                  // 划词窗口按需加载播放器，主窗口与静态图标不预加载它。
                  if (id.includes("/lottie-web/"))
                    return "vendor-selection-lottie";
                  if (id.includes("/three/")) return "vendor-three";
                  if (id.includes("/pixi.js/") || id.includes("/@pixi/")) {
                    return "vendor-pixi";
                  }
                  if (id.includes("/@dimforge/")) return "vendor-physics";
                  if (id.includes("/mediabunny/")) return "vendor-media";
                  // 棋局规则和日期面板仅由工具页面使用，避免通用 vendor
                  // 把这些懒加载依赖一起带入首屏。
                  if (id.includes("/chess.js/")) return "vendor-chess";
                  if (
                    id.includes("/react-day-picker/") ||
                    id.includes("/date-fns/")
                  ) {
                    return "vendor-calendar";
                  }
                  if (
                    id.includes("/@tiptap/") ||
                    id.includes("/prosemirror-") ||
                    id.includes("/orderedmap/") ||
                    id.includes("/rope-sequence/") ||
                    id.includes("/w3c-keyname/")
                  ) {
                    return "vendor-todo-editor";
                  }
                  if (id.includes("/@xterm/")) return "vendor-xterm";
                  // CodeMirror（含 @lezer 解析器与 @uiw 包装）只被懒加载的格式化工具
                  // 使用；放进通用 vendor chunk 会让它跟着首屏一起预加载。
                  if (
                    id.includes("/@codemirror/") ||
                    id.includes("/@lezer/") ||
                    id.includes("/@uiw/")
                  ) {
                    return "vendor-codemirror";
                  }
                  if (id.includes("/@tauri-apps/")) return "vendor-tauri";
                  if (id.includes("/@lingui/")) return "vendor-i18n";
                  // `@tanstack/store` / `react-store` 被 router 与 form 共同依赖，
                  // 先归入核心 `vendor-tanstack`，再把重型按需包 `react-table` / `react-form` / `react-virtual` 单独拆出。
                  if (
                    id.includes("/@tanstack/store/") ||
                    id.includes("/@tanstack/react-store/")
                  ) {
                    return "vendor-tanstack";
                  }
                  if (
                    id.includes("/@tanstack/react-table/") ||
                    id.includes("/@tanstack/table-core/")
                  ) {
                    return "vendor-table";
                  }
                  if (
                    id.includes("/@tanstack/react-form/") ||
                    id.includes("/@tanstack/form-core/")
                  ) {
                    return "vendor-form";
                  }
                  if (
                    id.includes("/@tanstack/react-virtual/") ||
                    id.includes("/@tanstack/virtual-core/")
                  ) {
                    return "vendor-virtual";
                  }
                  if (id.includes("/@tanstack/")) return "vendor-tanstack";
                  if (id.includes("/@dnd-kit/")) return "vendor-dnd";
                  // recharts 及其沉重的传递依赖（通过 victory-vendor 引入的
                  // redux/immer/d3）。只有懒加载的监控面板会用到它，因此这个
                  // chunk 不会进入首屏加载。
                  if (
                    id.includes("/recharts/") ||
                    id.includes("/victory-vendor/") ||
                    id.includes("/d3-") ||
                    id.includes("/@reduxjs/") ||
                    id.includes("/react-redux/") ||
                    id.includes("/immer/") ||
                    id.includes("/reselect/") ||
                    id.includes("/decimal.js-light/") ||
                    id.includes("/es-toolkit/")
                  ) {
                    return "vendor-charts";
                  }
                  if (
                    id.includes("/zod/") ||
                    id.includes("/@standard-schema/")
                  ) {
                    return "vendor-schema";
                  }
                  // 传输进度首屏使用 GSAP；二维码和分栏组件保留按需加载，
                  // 避免它们随着动画运行时一起预加载。
                  if (id.includes("/gsap/")) return "vendor-interaction";
                  if (
                    id.includes("/motion/") ||
                    id.includes("/framer-motion/") ||
                    id.includes("/motion-dom/") ||
                    id.includes("/motion-utils/")
                  ) {
                    return "vendor-motion";
                  }
                  if (
                    id.includes("/qrcode.react/") ||
                    id.includes("/qrcode/")
                  ) {
                    return "vendor-qrcode";
                  }
                  if (id.includes("/react-resizable-panels/")) {
                    return "vendor-panels";
                  }
                  // React 初始化依赖 scheduler，匹配完整包名以排除 @floating-ui/react-dom 等同名子路径。
                  if (
                    /\/node_modules\/(react|react-dom|scheduler)\//.test(id)
                  ) {
                    return "vendor-react";
                  }
                  if (
                    id.includes("/lucide-react/") ||
                    id.includes("/radix-ui/") ||
                    id.includes("/sonner/") ||
                    id.includes("/next-themes/")
                  ) {
                    return "vendor-ui";
                  }
                  return "vendor";
                },
              },
            ],
          },
        },
      },
    },
    resolve: {
      alias: {
        ...(target
          ? {
              "~/routeTree.gen": resolve(
                import.meta.dirname,
                `.tanstack/platform/${target}/routeTree.gen.ts`,
              ),
            }
          : {}),
        ...platformAliases(target),
        "~": resolve(import.meta.dirname, "src"),
      },
    },
  };
});
