# 通过 Actions 构建整合包

私有仓库 `DoL-Thalia-Assets` 保存维护脚本和哈希清单。女性 Goose、Mysterious、Xrayfork 三个 BSA 图包和 NPC Sidebar Portraits 立绘图包上传到固定的 `assets` Release，不提交 ZIP，也不创建日期标签。更新素材后运行 `python3 tools/prepare_assets.py --publish` 替换同名附件。

在 DoL-Thalia 的 Actions Secrets 配置 `PRIVATE_MODS_TOKEN`，授予资源仓库只读 Contents 权限。Release 工作流通过 GitHub API 下载私有 Release 附件，再构建和发布整合包。下载缓存记录附件身份和哈希，同名附件替换后会重新下载。

在 DoL-Thalia 的 Actions 中启动 Release 工作流，填写 `v0.5.13.8` 或 `v0.5.13.8-1206`。汉化配置使用 `[localization_data]` 固定的私有 ParaTranz 数据。构建器根据原版源码生成内置 ModI18N。

工作流在下载资源前检查标签格式和源码提交。已有标签必须指向当前检出的提交。需要重建旧标签时，在 Actions 的分支／标签选择器中选中该标签。ModLoader 使用当前提交记录的子模块版本，BeautySelectorAddon 使用 ModLoader 记录的提交。更新运行时源码时，依次推送 BeautySelectorAddon、ModLoader 和 DoL-Thalia，再从 GitHub 递归检出验证子模块引用。SugarCube 固定到配置中的提交，外部模组与私有翻译数据从指定的 Release 读取。

英文和汉化配置分别构建并读取独立的 SugarCube Story Format。英文保留原版 i10n；包含 `ModI18N` 的汉化配置在 UI 初始化前应用中文 i10n，不以浏览器语言判断。`--skip-prepare` 也只读取对应语言已构建的格式文件，不复用另一语言。

DoL 0.5.13.8 构建女性 Goose＋Mysterious＋NPC Portraits＋Xrayfork 的英文和汉化配置，共 2 个 ZIP 和 2 个 APK。工作流在上传前检查附件清单，审计归档，并验证 APK 签名与对齐。

新 Release 先创建草稿并生成 GitHub 发布说明，全部附件上传成功后才公开；已有公开 Release 只允许从同一源码提交更新附件。发布和 GitHub Pages 部署共用并发锁。普通 main 推送与 PR 会运行独立 CI，检查类型、lint 和格式。

GitHub Pages 只上传 `dist/site`。ZIP/APK 下载链接指向 Release。工作流先用 `site:play` 显式构建双语在线游戏，再执行 `site:build` 同步元数据并构建页面，最后审计两个在线入口。`site:data` 和 `site:build` 本身不下载或构建游戏。

站点构建使用 `GITHUB_TOKEN` 认证读取公开 Release；发布工作流通过 `THALIA_RELEASE_TAG` 指定必须显示的版本。API 请求失败或该版本没有下载附件时停止部署，避免发布空下载列表。本地未指定该标签时仍允许保留已有元数据。

只更新网页时，启动 `Pages` 工作流，填写已发布的 `tag` 和成功的 Release 工作流编号 `release_run_id`。它从该工作流的 Pages 附件中复用已经审计的双语在线游戏，只重建站点，不重新构建 ZIP/APK。原工作流附件已过期时，需要重新生成在线游戏。

中文页面的在线游玩链接为 `play/chs/index.html`，英文页面为 `play/en/index.html`，分别使用中文与英文 SugarCube i10n。两个入口均仅包含原版游戏和 20 个 ModLoader 内置模组，不预装 `ModI18N`、美化或其他整合模组；中文入口只汉化 SugarCube UI，剧情没有预装汉化。

本地手动构建时，设置具有资源仓库读取权限的 `GITHUB_TOKEN`，再运行 `bun run build:ready`。默认只构建女性 Goose＋Mysterious＋NPC Portraits＋Xrayfork 汉化 ZIP，不上传产物。

## 启动前清单

- 资源仓库的固定 `assets` Release 已包含四个图包 ZIP 和 `manifest.json`。
- DoL-Thalia 已设置 `PRIVATE_MODS_TOKEN`，权限限定为资源仓库 Contents 只读。本机 `gh` 登录不会自动提供这个 Actions Secret。
- `THALIA_KEYSTORE_BASE64` 已配置，用于 APK 签名。内容为原始密钥库字节的 Base64，兼容两层 Base64 包装；工作流在构建前验证存储密码、私钥密码和别名，仅记录证书 SHA256，不生成替代密钥。
- 私有 Release 中的 ParaTranz ZIP 与配置中的游戏版本和 SHA256 一致，构建配置和脚本已推送。
- 手动启动 Release 工作流，选择待发布源码的分支／标签并填写发布标签；成功后公开整合包 Release 并部署 GitHub Pages。

美化附件更新完成后再启动整合包构建。发布前按移动优先的顺序复核离线 ZIP 和 Android WebView。 [运行时验证](runtime-verification.md)
