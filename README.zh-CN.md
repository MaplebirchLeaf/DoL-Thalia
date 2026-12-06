# DoL-Thalia

简体中文 · [English](README.md) · [在线游玩](https://maplebirchleaf.github.io/DoL-Thalia/) · [下载](https://github.com/MaplebirchLeaf/DoL-Thalia/releases)

[Degrees of Lewdity](https://gitgud.io/Vrelnir/degrees-of-lewdity) 的非官方整合工具，目前面向 0.5.13.8。发布组合包含 ModLoader、枯木逢春及音频，还有 Fem Goose、Mysterious、NPC Portraits 和 Xrayfork。简体中文包另有剧情汉化。

## 怎么玩

- **ZIP** 完整解压，保留旁边的资源目录，用浏览器打开其中的 HTML。
- **APK** 在 Android 上安装。
- **在线版** 从站点直接打开，包含原版和内置模组。中文入口提供界面汉化。

更新、卸载或换设备前，先在游戏里导出存档。遇到问题请带上版本、组合、设备和复现步骤。

## 自己构建

准备 Bun 1.4.2 或更新版本、Git、Node.js 和 Corepack。

```sh
git clone --recurse-submodules https://github.com/MaplebirchLeaf/DoL-Thalia.git
cd DoL-Thalia
bun install --frozen-lockfile
bun run build:env
bun run build:html --fast --no-input-mods
```

原版 ZIP 可放在 `input/game/`。完整发布组合通过 `bun run build:zip` 构建，汉化组合需要 Python 3 和配置指定的私有翻译数据。已有检出运行 `git submodule update --init --recursive` 取齐源码。

[构建命令](docs/commands.md) · [发布](docs/release-ready.md) · [启动实测](docs/runtime-verification.md)

[ModLoader](https://github.com/MaplebirchLeaf/sugarcube-2-ModLoader) · [maplebirchFramework](https://github.com/MaplebirchLeaf/SCML-DOL-maplebirchFramework) · [DoL 汉化项目](https://github.com/Eltirosto/Degrees-of-Lewdity-Chinese-Localization)

仓库代码使用 [MIT License](LICENSE)。游戏、翻译、模组和美术各自遵循上游授权。 [适用的 CC BY-NC-SA 4.0](LICENSE-CC-BY-NC-SA-4.0)
