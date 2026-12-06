# DoL-Thalia

简体中文 | [English](README.md)

[![游戏](https://img.shields.io/badge/Game-Degrees%20of%20Lewdity-purple)](https://gitgud.io/Vrelnir/degrees-of-lewdity)
[![ModLoader](https://img.shields.io/badge/SC2-ModLoader-blue)](https://github.com/MaplebirchLeaf/sugarcube-2-ModLoader)
[![发布版](https://img.shields.io/github/v/release/MaplebirchLeaf/DoL-Thalia?label=release)](https://github.com/MaplebirchLeaf/DoL-Thalia/releases/latest)

DoL-Thalia 是一个面向 [Degrees of Lewdity](https://gitgud.io/Vrelnir/degrees-of-lewdity) 的构建与发布工具。它将游戏本体、SugarCube、定制版 ModLoader、汉化资源和可选美化包组合成可游玩的 HTML、ZIP 与 Android APK。

这是非官方第三方项目，不由 Degrees of Lewdity 原作者、汉化组或整合内容的模组作者维护或背书。

## 下载与游玩

在 [DoL-Thalia Hub](https://maplebirchleaf.github.io/DoL-Thalia/) 或 [GitHub Releases](https://github.com/MaplebirchLeaf/DoL-Thalia/releases) 选择已发布的整合包。

- **离线 ZIP** 完整解压，保留 HTML 旁的资源目录，再用浏览器打开 HTML。包内已包含游戏和所选模组。
- **Android APK** 在 Android 上安装，替换或卸载应用前先在游戏内导出存档。
- **在线版** 从 Hub 进入英文或中文游戏。两套入口都包含原版游戏和 20 个内置模组。中文在线版使用 SugarCube 界面汉化，剧情汉化随简体中文发布组合提供。

仓库当前面向 DoL 0.5.13.8。英文和简体中文组合均包含枯木逢春及音频包。美化按 Fem Goose、Mysterious、NPC Portraits、Xrayfork 的顺序加载。简体中文组合使用配置指定的 ParaTranz 导出构建 Thalia 的 ModI18N。

此分支构建的游戏会合并可合并的段落写入，美化图包按画面请求解压。解压后的离线 HTML 自带图包和解压器。手机视口、CPU 限速与离线回归的数据见[运行时验证](docs/runtime-verification.md)。

浏览器和 Android WebView 的存档保存在本地。清理浏览器数据、移动游戏文件或更换设备前，请先在游戏内导出存档。

## 问题反馈

- 只有 DoL-Thalia 出现问题时，在本仓库反馈。
- 问题来自特定可选模组或美化包时，先查看对应项目的说明。

反馈时请附上游戏版本、preset、包类型、运行平台和完整复现步骤。

## 开发环境

基本要求：

- [Bun](https://bun.sh/) 1.4.2 或更高版本
- Git
- Corepack，用于使用子模块锁定版本的 Yarn
- 用于 Cordova 和上游 ModLoader 构建工具的 Node.js 20.17+ 或 22.9+
- 仅在构建 APK 时需要 JDK 17 和 Android SDK 35

克隆仓库并安装依赖：

```bash
git clone --recurse-submodules https://github.com/MaplebirchLeaf/DoL-Thalia.git
cd DoL-Thalia
bun install --frozen-lockfile
```

首次准备本地工具链，然后执行快速开发构建：

```bash
bun run build:env
bun run build:html --fast
```

可将原版 ZIP 放在 `input/game/`。构建器也可以读取对应版本的官方发行包，或下载并编译上游标签。汉化构建需要 Python 3，并使用 `[localization_data]` 固定的私有 ParaTranz 导出。

## 常用命令

| 命令                 | 用途                                                        |
| -------------------- | ----------------------------------------------------------- |
| `bun run build:env`  | 准备 SugarCube、ModLoader、Story Format、构建工具和内置模组 |
| `bun run build:html` | 使用已有环境为指定版本和 preset 构建 HTML                   |
| `bun run build:zip`  | 执行完整正式构建并生成 ZIP                                  |
| `bun run build:apk`  | 执行完整正式构建并生成 APK                                  |
| `bun run build:all`  | 构建 HTML、ZIP 和 APK 正式产物                              |
| `bun run check`      | 执行 TypeScript、lint 和格式检查                            |
| `bun run site:dev`   | 启动本地发布站点                                            |
| `bun run site:data`  | 同步组合与已发布版本的元数据                                |
| `bun run site:play`  | 显式构建中英文在线游戏入口                                  |
| `bun run site:build` | 同步元数据并用 Vite 构建站点                                |

示例：

```bash
bun run build:html --preset=chs-goose-f-mysterious --version=0.5.13.8
bun run build:zip --preset=goose-f-mysterious --version=0.5.13.8
bun run build:apk --preset=chs-goose-f-mysterious --version=0.5.13.8
bun run build:html --pure
```

已有检出可用 `git submodule update --init --recursive` 更新两级子模块。常规构建使用 BeautySelectorAddon 中已提交的 WASM，重新编译它时使用 Cargo。其他命令和配置见[文档索引](docs/README.md)。

## 目录结构

| 路径                 | 职责                                          |
| -------------------- | --------------------------------------------- |
| `src/commands/`      | 命令入口与参数解析                            |
| `src/build/`         | HTML、SugarCube 故事格式与内置模组            |
| `src/sources/`       | 游戏、模组和上游源码输入                      |
| `src/localization/`  | 内置 ModI18N 与 ParaTranz 转换                |
| `src/pack/`          | ZIP、Android APK 打包及签名                   |
| `src/release/`       | 发布计划、附件命名与校验                      |
| `input/modList.json` | 发布组合定义                                  |
| `thalia.config.toml` | 游戏版本、来源、输出路径和 Android 工具链版本 |
| `site/`              | DoL-Thalia Hub 源码与发布数据                 |

生成的文件位于 `dist/`，本地缓存和生成的 Cordova 工程位于 `.cache/`。

TypeScript 负责配置与构建，Vue 呈现发布数据，Python 审计成品归档，Java 实现 Cordova 下载与桥接。HTML 运行时代码及图包解压的 Rust 源码位于 ModLoader 和其下的 BeautySelectorAddon 子模块。

`site:build` 根据元数据与已有公开文件构建页面。更新在线游戏时先运行 `site:play`；Release 工作流会显式执行这一步，并在部署 Pages 前审计两个入口。

## 相关项目

- [Degrees of Lewdity](https://gitgud.io/Vrelnir/degrees-of-lewdity)
- [Degrees of Lewdity 汉化项目](https://github.com/Eltirosto/Degrees-of-Lewdity-Chinese-Localization)
- [Thalia ModLoader 分支](https://github.com/MaplebirchLeaf/sugarcube-2-ModLoader)
- [maplebirchFramework](https://github.com/MaplebirchLeaf/SCML-DOL-maplebirchFramework)
- [DoL-Lyra](https://github.com/DoL-Lyra/Lyra)

## 许可

仓库代码使用 [MIT License](LICENSE)。发布包中的游戏内容、汉化数据、模组和美术资源仍分别遵循各自上游项目的许可与条款；适用部分另见 [LICENSE-CC-BY-NC-SA-4.0](LICENSE-CC-BY-NC-SA-4.0)。
