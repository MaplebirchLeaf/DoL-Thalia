# 发布

1. 更新私有 `DoL-Thalia-Assets` 的 `assets` Release 附件。美化包用资源仓库里的 `python3 tools/prepare_assets.py --publish` 上传。
2. 核对四个图包、ParaTranz 附件和哈希。Actions 需要 `PRIVATE_MODS_TOKEN`，签名 APK 还需要 `THALIA_KEYSTORE_BASE64` 和对应密码、别名。 [私有资源](private-mod-sources.md)
3. 推送待发布提交。更新子模块时按 BeautySelectorAddon、ModLoader、DoL-Thalia 的顺序，完成后递归检出核对。
4. 在 Actions 手动运行 **Release**，填写 `v0.5.13.8` 或 `v0.5.13.8-1206`。已有标签须指向构建所用的提交。

当前组合生成英文和简体中文 ZIP、APK 各一份。工作流校验附件清单和签名，上传完整后公开草稿。已有 Release 可在相同源码提交上更新附件。

先在本地检查离线 ZIP 时，可运行 `bun run build:ready`，该命令只构建产物。 [运行时验证](runtime-verification.md)

只更新站点时运行 **Pages**，填写已发布的 `tag` 和对应的 Release 工作流编号 `release_run_id`。它会复用原工作流生成的在线入口。
