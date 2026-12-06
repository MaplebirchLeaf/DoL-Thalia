# DoL-Thalia 文档

这里保存构建和维护仓库所需的技术文档。玩家下载、游玩和反馈说明位于仓库根目录的中英文 README。

- [构建命令](commands.md)涵盖日常构建和参数。
- [构建流程](build-pipeline.md)说明输入来源、子模块及产物布局。
- [运行时验证](runtime-verification.md)记录手机视口、CPU 限速、离线回归和产物审计。
- [Android APK 环境](android-build.md)列出 SDK 和工具链配置。
- [私有模组源](private-mod-sources.md)说明图包与翻译数据的下载配置。
- [发布流程](release-ready.md)说明如何准备资源、发布附件和更新站点。

构建配置由 `thalia.config.toml` 维护，发布组合由 `input/modList.json` 定义。
