# 构建流程

DoL-Thalia 把工具链准备和成品组装分开。正式 Release 会按需执行全部阶段，本地 HTML 命令可以复用缓存。

```text
上游仓库与本地输入
  -> Story Format / ModLoader 工具 / 基础模组
  -> 游戏 HTML
  -> 注入 ModLoader 与基础模组
  -> 注入组合需要的外部模组
  -> 可选压缩
  -> HTML / ZIP / APK
```

## 输入来源

| 输入                 | 默认位置或来源                                              |
| -------------------- | ----------------------------------------------------------- |
| 标准版游戏 ZIP       | `input/game/`                                               |
| 外部模组缓存         | `input/mods/<version>/`                                     |
| 发布组合定义         | `input/modList.json`；可用 `base_mods` 声明各组合共享的模组 |
| ModLoader 与基础模组 | `vendor/sugarcube-2-ModLoader` Git submodule                |
| SugarCube            | `thalia.config.toml` 中配置的上游仓库                       |
| 可下载的外部模组     | `[mod_sources.*]`                                           |

`input/game/`、`input/mods/` 和 `input/signing/` 保存本地输入。游戏 ZIP 缺失时优先读取 Vrelnir 官方站点的对应普通发行包，也可下载并编译对应的 GitGud 源码标签。

## 模组来源

基础模组来自 ModLoader 的 `modList.json`。`builtin-mods` 阶段构建这些子模块，HTML 阶段将生成的 `.mod.zip` 直接嵌入游戏。DoL-Thalia 记录 ModLoader 的提交，ModLoader 再记录 BeautySelectorAddon 的提交。新检出用 `git clone --recurse-submodules`，已有检出用 `git submodule update --init --recursive` 取齐该提交指定的两级源码。

BeautySelectorAddon 从 `src/ImageInflate.wasm` 读取预编译的解压模块，并由 Webpack 随插件内嵌。修改解压器时，在子模块中从 `wasm/image-inflate/` 重新编译，再执行 `bun run build:env` 更新内置模组。 [Rust 与插件构建说明](https://github.com/MaplebirchLeaf/DoL_BeautySelectorAddonMod/blob/thalia-runtime-optimization/docs/runtime-performance.md)

外部模组由发布组合引用，并通过 `[mod_sources.*]` 定位。构建器优先复用版本目录中名称、扩展名和版本匹配的本地文件；本地缺失时才使用 URL 或 GitHub Release 下载。没有本地文件，也没有下载来源时，构建会失败。

`--pure` 和 `--vanilla` 是开发参数，表示完全不注入 ModLoader。它们与发布组合名称无关。

## HTML、ZIP 与 APK

- HTML 是所有发布目标的基础产物，默认写入 `dist/html/index.html`。
- ZIP 收集 HTML 目录，重命名入口 HTML，并写入 `dist/zip/`。
- APK 把同一 HTML 目录复制进 Cordova 工程，应用图标和启动主题，然后使用 Android 工具链构建、对齐并签名。

`build:html`、网页游玩页和 APK 会在注入完成后，将 SugarCube 的普通脚本及连续的游戏样式拆到 HTML 同目录下的固定名称文件；检测到 ModLoader 前置脚本时也会拆出。外链仍按原位置同步执行；Twine 用户脚本、用户样式与内嵌模组数据保持内联，供 ModLoader 读取。发布 ZIP 保留原来的单文件 HTML 入口。拆分保持相同的运行时代码和模组数据。

20 个 ModLoader 基础模组随 HTML 和 APK 一同分发。离线 ZIP 完整解压后，ModLoader 在游戏引擎启动前按钩子顺序提交剧情更新。已打包的美化图包在画面请求图片时解压，缓存命中时复用 IndexedDB 中的图片。缺失依赖需要按模组 `downloadUrl` 下载时，HTML/ZIP 使用 `THALIA_MOD_PROXY_URL` 配置的代理处理浏览器 CORS；APK 会移除该代理配置，通过内置 Android 下载器直连 GitHub Release，因此不会消耗 Cloudflare Worker 请求。APK 原生下载仅接受 HTTPS GitHub Release 的 `.mod.zip` 文件，不会在失败时自动回退到 Worker。

APK 下载先写入应用私有临时文件，再以 256 KiB 分块传入 WebView，避免 Java 和桥接层同时持有整份 ZIP。单份下载上限为 128 MiB，支持进度和取消，完成、失败或页面重置后清理临时文件。最终安装仍需在 WebView 中解析 ZIP，因此该上限不是应用总内存上限。

正式构建默认压缩 SugarCube 主脚本。`--fast` 只用于本地排查或快速验证，不应作为最终发布质量的默认值。

## 缓存与清理

`.cache/` 整体是纯缓存：删除任意子目录都不会损坏仓库，构建会自行重建缺失内容。它不进入 Git，可以随时整体删除来回收空间（完整 APK 工具链可达数 GB）。

| 目录                           | 内容                                        | 删除后                       |
| ------------------------------ | ------------------------------------------- | ---------------------------- |
| `.cache/build/`                | 依赖安装与内嵌模组构建指纹                  | 重新安装依赖并重建内嵌模组   |
| `.cache/apk/`                  | 生成的 Cordova Android 工程                 | 重新创建工程并执行 `prepare` |
| `.cache/android-toolchain/`    | 构建脚本下载的 Gradle 发行包                | 重新下载 Gradle              |
| `.cache/gradle-user-home/`     | Gradle 依赖缓存，由 `GRADLE_USER_HOME` 指向 | 重新下载 Android 依赖        |
| `.cache/html/`、`.cache/site/` | HTML 组装与标准版源码编译的中间产物         | 重新组装或重新编译           |

`.cache/gradle-user-home/` 显式写入构建环境，因此 APK 构建不会把依赖写进用户主目录，缓存也能随 `.cache` 一并清理。

`dist/` 是最终构建产物，不是缓存：完整、未限定范围的本地 `build:all` 会清理旧 ZIP 和 APK 输出；限定版本、组合或目标时会保留其他产物。

## 本地与 GitHub Actions

GitHub Actions 只能读取已检出的仓库、公开下载源、构建 Secret 和显式授权的私有仓库，不能访问开发者电脑中的 `input/` 文件。需要私有外部资源时，使用[私有模组源](private-mod-sources.md)；若资源不能上传到任何云端位置，必须在本地构建并手动发布产物。

HTML/ZIP 的 Worker 地址通过仓库 Actions Variable `THALIA_MOD_PROXY_URL` 配置，本地使用忽略的 `.env` 中的同名变量。它不是访问令牌；地址会随网页产物分发。Release 工作流执行源码检查、成品审计、附件清单校验和 APK 签名校验。运行时回归单独记录。 [运行时验证](runtime-verification.md)

常用入口和参数见[命令参考](commands.md)，APK 环境见[Android APK 环境](android-build.md)。

## 站点与在线游戏

`site:data` 只同步组合和 GitHub Release 元数据。`site:build` 执行 `site:data` 后用 Vite 构建站点，使用已有的 `site/public/` 文件；这两个命令不会下载或构建游戏。`site:play` 显式构建 `play/en/index.html` 和 `play/chs/index.html`，Release 工作流按 `site:play` → `site:build` → 在线产物审计的顺序部署 Pages。

两个在线入口均为原版游戏加 20 个 ModLoader 内置模组，中英文使用各自的 SugarCube i10n。中文入口只汉化 SugarCube UI，不预装剧情汉化 `ModI18N` 或其他外部模组。

## 语言职责

`src/config.ts` 读取项目配置。`src/sources/Game.ts` 管理游戏输入，`src/build/Html.ts` 组织 HTML 构建，`src/build/Html/` 保存模组嵌入、资源拆分和版本标识。`src/pack/` 管理 ZIP 与 APK，Android 工具链、Cordova 工程和应用外观各有对应文件。`src/localization/` 保存汉化生成器和 ModI18N 运行时。

`src/release/` 提供发布计划、附件命名及校验，`src/infra/` 负责通用文件、缓存和进程操作。Python 的 `tools/audit_release.py` 独立审计成品。Java 的 Cordova 插件负责原生下载与 WebView 桥接。

## 当前发布组合

原版 DoL 0.5.13.8 使用 `input/modList.json` 的英文与简体中文配置。图包从私有 Release 读取，按 Fem Goose、Mysterious、NPC Portraits、Xrayfork 的顺序加载。

包含 `ModI18N` 的配置从 `[localization_data]` 读取指定游戏版本的 ParaTranz ZIP 并校验 SHA256。`src/localization/build.py` 从生效的 `raw/` 词条生成段落和脚本替换规则，按原版文件和原文定位，生成的模组进入构建缓存。游戏启动时，模组在 ModLoader 合并剧情补丁后匹配原文并应用翻译，无需从汉化仓库下载 ModI18N，也没有运行时游戏版本限制。未匹配或结构异常的规则会计数，供检查导出文件时定位。
