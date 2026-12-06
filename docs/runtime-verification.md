# 0.5.13.8 启动实测

用 `chs-goose-f-mysterious` 对比批量解压版与按需版。桌面 Edge 150 模拟 Pixel 7，从打开 HTML 计时到「开始游戏」可见。冷启动使用空 IndexedDB，二次启动在同一浏览器上下文重开。正常 CPU 各测两次取中位数，4 倍限速各测一次。

| CPU      |           冷启动 |         二次启动 |
| -------- | ---------------: | ---------------: |
| 正常     | 26.11 → 19.98 秒 | 17.58 → 17.43 秒 |
| 4 倍限速 | 91.15 → 73.82 秒 | 70.56 → 62.55 秒 |

启动时 WASM 解压的图片从 16,782 张降到 17 张。11 次逻辑更新合并成 9 次 DOM 写入，钩子顺序、18,549 个段落及脚本和样式一致。

离线 ZIP 已测图包切换和渲染、进入卧室、存档与读档。关闭 WASM 和图片缓存后仍能读原图包。手机浏览器和 Android WebView 的启动、换装和峰值内存待实机测量。

早先的批量对照中，同一套包的 JS 批处理冷启动为 28.20 秒，WASM 批处理为 24.40 秒。 [原始对照](https://github.com/MaplebirchLeaf/DoL-Thalia/blob/dfca2586cff0b389b9e506f1087f348ffbbce98f/docs/runtime-verification.md)

## 结构化剧情缓存

同一个整合包只替换 ModLoader。正常 CPU 测两轮取中位数，冷启动 20.07 → 18.02 秒，二次启动 17.22 → 15.67 秒。4 倍 CPU 限速只测二次启动，各测一次，66.40 → 55.01 秒。28 条模组钩子起止记录及最终剧情内容一致。

## 检查发布包

```sh
bun run check
bun run audit
```

也可用 `python3 tools/audit_release.py --html <文件>`、`--zip` 或 `--apk` 检查单件产物。审核 APK 时另跑 `apksigner verify` 和 `zipalign -c -p 4`。
