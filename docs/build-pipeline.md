# 构建流程

`thalia.config.toml` 管版本、资源来源和输出位置。`input/modList.json` 管组合与共享模组。构建器从 `input/game/` 读原版 ZIP，缺失时尝试对应的官方包或源码标签。外部模组缓存位于 `input/mods/<version>/`。

## 子模块和模组

DoL-Thalia 固定 ModLoader，ModLoader 固定 BeautySelectorAddon。检出后运行 `git submodule update --init --recursive`。基础模组按 ModLoader 的 `modList.json` 打包，模板和工具由 `bun run build:env` 准备。

常规构建直接嵌入 BeautySelectorAddon 已提交的 WASM。改解压器时在该子模块重编 Rust，再更新内置模组。 [构建命令](https://github.com/MaplebirchLeaf/DoL_BeautySelectorAddonMod/blob/thalia-runtime-optimization/docs/runtime-performance.md)

存档编码器也随游戏 HTML 分发。修改 Rust 源码后，从仓库根目录重编并更新提交中的二进制。

```sh
cd src/runtime/save
cargo build --locked --release --target wasm32-unknown-unknown --target-dir ../../../.cache/save-codec
cp ../../../.cache/save-codec/wasm32-unknown-unknown/release/save_codec.wasm Codec.wasm
```

外部模组来自所选组合。构建器优先用本地文件，再按配置下载。简体中文组合使用 `[localization_data]` 固定的 ParaTranz ZIP，在构建时生成 ModI18N。 [私有资源配置](private-mod-sources.md)

## 产物

- **HTML** 写到 `dist/html/index.html`。开发包和在线入口拆出普通脚本与样式，使用时保留同目录文件。
- **ZIP** 写到 `dist/zip/`。完整解压后打开 HTML 入口，保留同目录的脚本、样式和图片。
- **APK** 由 Cordova 打包，签名与对齐方式见 [Android 工具链](android-build.md)。

`src/build/` 负责组装游戏，`src/pack/` 负责 ZIP 和 APK，`src/sources/` 负责来源解析。`tools/audit_release.py` 校验产物。中间内容存到 `.cache/`，交付文件在 `dist/`。

HTML／ZIP 缺少依赖时，可使用 `THALIA_MOD_PROXY_URL` 代理下载。APK 通过 Cordova 下载器读取 GitHub Release 的 `.mod.zip`。

## 站点

`site:data` 更新发布信息，`site:play` 构建中英文在线游戏，`site:build` 用已有的在线文件和元数据生成站点。更新在线游戏时依次运行 `site:play` 和 `site:build`。 [发布流程](release-ready.md)
