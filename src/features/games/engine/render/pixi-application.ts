// Tauri 正式包禁止动态生成脚本。Pixi 的这个入口为着色器等安装无需 eval 的静态实现。
import "pixi.js/unsafe-eval";

export { Application } from "pixi.js";
