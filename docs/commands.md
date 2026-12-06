# 构建命令

```sh
git submodule update --init --recursive
bun install --frozen-lockfile
bun run build:env
```

改过 SugarCube、ModLoader 或内置模组后，重新运行 `build:env`。

```sh
bun run build:html --fast --no-input-mods
bun run build:html --preset=chs-goose-f-mysterious --version=0.5.13.8
bun run build:zip --preset=chs-goose-f-mysterious --version=0.5.13.8
```

`build:html` 复用已准备的工具链。`--fast` 跳过 SugarCube 压缩，`--no-input-mods` 保留内置模组，`--pure` 生成纯原版。预览时保留整个 `dist/html/`。离线验证使用解压后的发布 ZIP。

`build:zip`、`build:apk` 和 `build:all` 会准备发布所需资源。常用选项有 `--preset=`、`--version=`、`--presets=a,b`、`--versions=a,b`、`--skip-prepare`、`--skip-mod-sources` 和 `--target=html|zip|apk`。

只准备某一步可运行 `bun run src/commands/prepare.ts <step>`。步骤有 `sugarcube`、`modloader`、`mod-sources`、`story-format`、`modloader-tools` 和 `builtin-mods`。

- `bun run check` 检查类型、lint 和格式，`bun run fix` 修复可自动处理的问题。
- `bun run audit` 审计 `dist/`。
- `site:dev` 和 `site:preview` 用于站点开发和预览。 [站点构建](build-pipeline.md#站点)
