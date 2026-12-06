# 私有资源

外部模组放在私有 GitHub Release，发布组合通过 `[mod_sources.*]` 找到它们。

```toml
[mod_sources."example-pack"]
repository = "owner/private-assets"
release_tag = "assets"
asset_keywords = ["example-pack"]
asset_extensions = [".zip"]
```

关键词和扩展名用于选附件，同名多个候选要先消歧。若配置 `asset_urls`，构建器使用这些直接地址。省略 `release_tag` 时读取最新 Release。

自动构建用资源仓库的 Contents 只读令牌。在 DoL-Thalia Actions Secret 中保存为 `PRIVATE_MODS_TOKEN`，工作流把它映射到 `GITHUB_TOKEN`。本地构建直接通过环境变量提供令牌。

```sh
bun run build:ready --preset=chs-goose-f-mysterious --version=0.5.13.8
```

`[localization_data]` 单独记录 ParaTranz 附件、游戏版本和 SHA-256。构建会用它生成内置 ModI18N。资源只能留在本地时，使用本地输入和手动发布。 [发布流程](release-ready.md)
