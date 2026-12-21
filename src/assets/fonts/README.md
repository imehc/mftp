# 中文字体

界面「设置 → 外观与语言 → 字体」里提供四个中文字族：默认的「霞鹜文楷」随应用内置离线可用；其余三款风格字体在用户首次选用时按需下载、SHA-256 校验并缓存到应用数据目录 `<app_data_dir>/fonts/`，后续离线可用。

| 字体         | 分发方式 | 体积   | 汉字/字形覆盖 | 来源                                                          |
| ------------ | -------- | ------ | ------------- | ------------------------------------------------------------- |
| 霞鹜文楷     | 内置打包 | 877 KB | 4074          | `@fontsource/lxgw-wenkai`，经 `pnpm fonts:subset` 子集化      |
| 站酷快乐体   | 按需缓存 | 709 KB | 5719          | `@fontsource/zcool-kuaile@5.3.1` 的 `chinese-simplified` 子集 |
| 龙藏体       | 按需缓存 | 2.3 MB | 5717          | `@fontsource/long-cang@5.3.1` 的 `chinese-simplified` 子集    |
| 缝合像素 8px | 按需缓存 | 333 KB | 13218         | `@fontsource/fusion-pixel-8px-proportional-kr@5.3.1`          |

## 授权

四款字体均为 **SIL Open Font License 1.1**，允许随应用打包、再分发与商用；
需要保留字体自带的版权与许可声明（见各 npm 包内的 `LICENSE`）。
文楷经过子集化，属于 OFL 允许的修改版；其版权声明未保留字体名，故可继续使用原族名。
应用内统一加 `App` 后缀只是为了避免与本机已安装的同名字体串味。

## 覆盖策略

西文字形始终由 Geist 承担（拉丁与中文是两个独立 token，见 `src/App.css` 的
`--font-latin-token` / `--font-cjk-token`）。因此这里只需覆盖汉字与标点。
超出覆盖集的生僻字按 `--font-cjk-token` 的回退链落到系统字体，不会显示成方框。

诗词正文随 `--font-poetry-token` 联动当前中文字体预设（默认回退到楷体/衬线栈，见 `src/themes/presets.css`）。

## 重新生成文楷子集

```sh
pip install fonttools brotli
pnpm fonts:subset   # 取 GB2312 一级常用字（3755 字）+ 标点 + 应用内中文文案并集
```
