import { existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { ThaliaConfig } from '../config';
import { Html } from '../build/Html';
import { LOCAL_STEPS, SetupManager } from '../build/Setup';
import { setActiveReporter, type BuildReporter } from '../infra/Log';
import { run } from '../infra/Process';
import { LOCALIZATION_MOD } from '../localization/ModI18N';
import { Android } from '../pack/Apk/Android';
import { Apk } from '../pack/Apk';
import { ZipPacker } from '../pack/Zip';
import { readReleasePresets, type ReleasePreset } from '../release/Presets';
import { ReleasePipeline } from '../release/Release';
import { verifyReleaseAssets } from '../release/Verify';
import { buildOnlinePlay } from '../site/Online';
import { syncSiteData } from '../site/Data';
import { displayWidth, fitText, padLine, Terminal } from './Terminal';

interface MenuItem {
  key: string;
  label: string;
  summary: string;
  details: string[];
  action: () => Promise<void>;
}

const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  cyan: '\x1b[36m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  activeRow: '\x1b[46;30m'
};

/** Two-column interactive TUI console for DoL-Thalia builds and diagnostics. */
export class BuildConsole {
  private readonly terminal = new Terminal();
  private presets: ReleasePreset[] = [];
  private presetIndex = 0;
  private selectedIndex = 0;
  private fastMode = false;
  private skipPrepare = true;
  private showHelp = false;
  private running = false;
  private logs: string[] = [];

  public constructor(private readonly config: ThaliaConfig) {}

  public async start(): Promise<void> {
    this.presets = await readReleasePresets(this.config.paths.mod_list);
    const defaultIndex = this.presets.findIndex(preset => preset.name === this.config.game.default_mod_list);
    this.presetIndex = defaultIndex >= 0 ? defaultIndex : 0;

    const items = this.buildMenu();
    this.terminal.enter();
    try {
      while (true) {
        this.render(items);
        const key = await this.terminal.readKey();
        if (key.name === 'ctrl-c') break;
        if (this.showHelp) {
          this.showHelp = false;
          continue;
        }
        if (key.name === 'escape' || key.raw === '0' || key.raw.toLowerCase() === 'q') break;
        if (key.name === 'up' || key.raw === 'k') {
          this.selectedIndex = (this.selectedIndex - 1 + items.length) % items.length;
        } else if (key.name === 'down' || key.raw === 'j') {
          this.selectedIndex = (this.selectedIndex + 1) % items.length;
        } else if (key.name === 'tab' || key.name === 'right') {
          if (this.presets.length > 0) this.presetIndex = (this.presetIndex + 1) % this.presets.length;
        } else if (key.name === 'left') {
          if (this.presets.length > 0) this.presetIndex = (this.presetIndex - 1 + this.presets.length) % this.presets.length;
        } else if (key.raw.toLowerCase() === 'f') {
          this.fastMode = !this.fastMode;
        } else if (key.raw.toLowerCase() === 's') {
          this.skipPrepare = !this.skipPrepare;
        } else if (key.raw === '?') {
          this.showHelp = true;
        } else if (key.name === 'enter' || key.name === 'space') {
          const item = items[this.selectedIndex];
          if (item.key === '0') break;
          await this.executeItem(item, items);
        } else {
          const matchedIndex = items.findIndex(item => item.key === key.raw);
          if (matchedIndex !== -1) {
            this.selectedIndex = matchedIndex;
            if (items[matchedIndex].key === '0') break;
            await this.executeItem(items[matchedIndex], items);
          }
        }
      }
    } finally {
      setActiveReporter(undefined);
      this.terminal.leave();
    }
  }

  private currentPreset(): ReleasePreset {
    return this.presets[this.presetIndex] ?? { name: this.config.game.default_mod_list, mods: [] };
  }

  private buildMenu(): MenuItem[] {
    const config = this.config;
    return [
      {
        key: '1',
        label: '1. 构建 HTML',
        summary: '编译输出单机 / 拆包 HTML 游戏页面',
        details: ['使用当前选中的 Preset 与配置构建 dist/html', '可通过 [F] 切换 Fast 模式（跳过 JS 压缩）', '可通过 [S] 切换是否在构建前同步上游/模组'],
        action: async () => {
          const preset = this.currentPreset();
          if (!this.skipPrepare) {
            await new SetupManager(config).prepare({
              steps: LOCAL_STEPS,
              formats: [{ modloaderHook: true, i10nHook: preset.mods.includes(LOCALIZATION_MOD) }]
            });
          }
          await new Html(config).build({
            minify: !this.fastMode,
            releasePreset: preset,
            splitAssets: true
          });
        }
      },
      {
        key: '2',
        label: '2. 打包 ZIP',
        summary: '将已构建的 HTML 打包为可分发 ZIP',
        details: ['基于当前 dist/html 目录生成 ZIP 压缩包', '若尚未构建 HTML，请先执行“1. 构建 HTML”', '输出目录由 thalia.config.toml 的 output_zip 指定'],
        action: async () => {
          await new ZipPacker(config).build(this.currentPreset());
        }
      },
      {
        key: '3',
        label: '3. 打包 APK',
        summary: '使用 Cordova + Android SDK 生成签名 APK',
        details: ['自动拆分 modDataValueZipList 与 IndexDB 脚本', '避免手机 WebView 因单个 HTML 过大报 ERR_FAILED', '若提示缺少 SDK / Keystore，请先检查“8. 环境检查”'],
        action: async () => {
          const android = new Android(config.apk.toolchain);
          await new Apk(config, android).build(this.currentPreset());
        }
      },
      {
        key: '4',
        label: '4. 全量发布构建',
        summary: '一键执行 HTML + ZIP + APK 完整发布流程',
        details: ['按 Preset 依次同步模组、构建 HTML、打包 ZIP 与 APK', '受 [F] Fast 模式和 [S] 跳过准备开关影响', '适合本地完整回归或发版前测试'],
        action: async () => {
          await new ReleasePipeline(config).run({
            fast: this.fastMode,
            skipPrepare: this.skipPrepare,
            presets: [this.currentPreset().name]
          });
        }
      },
      {
        key: '5',
        label: '5. 准备上游与模组',
        summary: '同步 SugarCube / ModLoader 并编译内置模组',
        details: ['拉取上游仓库、编译 Story Format 与 ModLoader 工具', '下载并构建当前版本所需的内置模组包', '首次拉取或切换游戏版本后建议执行一次'],
        action: async () => {
          const preset = this.currentPreset();
          await new SetupManager(config).prepare({
            formats: [{ modloaderHook: true, i10nHook: preset.mods.includes(LOCALIZATION_MOD) }]
          });
        }
      },
      {
        key: '6',
        label: '6. 校验构建产物',
        summary: '运行 audit_release.py 与产物完整性检查',
        details: ['校验 dist/ 下 HTML、ZIP 与 APK 的结构与签名', '检查 APK 的 v2+ 签名块与 4 字节 ZIP 对齐', '同时验证预期发布文件名是否齐全'],
        action: async () => {
          const reporter = this.createLogReporter();
          reporter.step('Run python3 tools/audit_release.py --dist dist');
          await run(['python3', 'tools/audit_release.py', '--dist', 'dist']);
          reporter.done('audit_release.py passed');
          const files = await verifyReleaseAssets(config, [this.currentPreset().name]);
          reporter.done(`Verified ${files.length} expected release asset(s)`);
        }
      },
      {
        key: '7',
        label: '7. 构建在线试玩站点',
        summary: '生成在线试玩 HTML 并同步站点数据',
        details: ['执行 buildOnlinePlay 生成 en / chs 在线试玩版', '执行 syncSiteData 更新站点发布列表数据', '输出位于 dist/site'],
        action: async () => {
          await buildOnlinePlay(config);
          await syncSiteData();
        }
      },
      {
        key: '8',
        label: '8. 环境与配置检查',
        summary: '检查 Android SDK、Keystore 与构建产物状态',
        details: ['实时检测工具链、签名密钥与各输出目录状态', '不修改任何文件，仅打印诊断报告'],
        action: async () => {
          const reporter = this.createLogReporter();
          reporter.step('Environment & Toolchain Diagnostics');
          const android = new Android(config.apk.toolchain).status();
          reporter.info(`Game Version : ${config.game.version}`);
          reporter.info(`Preset       : ${this.currentPreset().name}`);
          reporter.info(`Android APK  : ${android.canBuild ? 'Ready' : android.message}`);
          reporter.info(`HTML Output  : ${describeFile(resolve(config.paths.output_html))}`);
          reporter.info(`ZIP Dir      : ${describeDir(dirname(resolve(config.paths.output_zip)))}`);
          reporter.info(`APK Dir      : ${describeDir(resolve(config.paths.output_apk_dir))}`);
        }
      },
      {
        key: '0',
        label: '0. 离开',
        summary: '退出构建控制台',
        details: ['返回终端命令行'],
        action: async () => {}
      }
    ];
  }

  private createLogReporter(): BuildReporter {
    const append = (line: string): void => {
      this.logs.push(line);
      if (this.logs.length > 200) this.logs.shift();
    };
    return {
      step: (name: string) => append(`> ${name}`),
      done: (msg: string) => append(`ok ${msg}`),
      info: (msg: string) => append(`   ${msg}`),
      warn: (msg: string) => append(`!  ${msg}`)
    };
  }

  private async executeItem(item: MenuItem, items: MenuItem[]): Promise<void> {
    this.running = true;
    this.logs = [`开始执行: ${item.label}`];
    const reporter = this.createLogReporter();
    setActiveReporter(reporter);

    const timer = setInterval(() => this.render(items), 150);
    try {
      this.render(items);
      await item.action();
      this.logs.push('', '✔ 执行成功，按任意键返回菜单...');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logs.push('', `✘ 执行失败: ${message}`, '按任意键返回菜单...');
    } finally {
      clearInterval(timer);
      setActiveReporter(undefined);
      this.running = false;
      this.render(items);
      await this.terminal.readKey();
      this.logs = [];
    }
  }

  private render(items: MenuItem[]): void {
    const cols = this.terminal.columns;
    const rows = this.terminal.rows;
    const leftWidth = Math.min(34, Math.max(26, Math.floor(cols * 0.34)));
    const rightWidth = Math.max(30, cols - leftWidth - 3);
    const bodyHeight = Math.max(12, rows - 5);

    const title = `─ DoL-Thalia v${this.config.game.version} | 构建控制台 `;
    const topLine = `${ANSI.dim}┌${title}${'─'.repeat(Math.max(0, cols - 2 - displayWidth(title)))}${ANSI.reset}`;

    const leftLines = this.buildLeftPane(items, leftWidth, bodyHeight);
    const rightLines = this.showHelp
      ? this.buildHelpPane(rightWidth, bodyHeight)
      : this.running || this.logs.length > 0
        ? this.buildLogPane(items[this.selectedIndex], rightWidth, bodyHeight)
        : this.buildDetailPane(items[this.selectedIndex], rightWidth, bodyHeight);

    const lines: string[] = [topLine];
    lines.push(
      `${ANSI.cyan}${padLine('  选择功能', leftWidth + 1)}${ANSI.dim}│${ANSI.reset}${ANSI.cyan} ${padLine(this.showHelp ? '完整操作说明' : items[this.selectedIndex].label, rightWidth)}${ANSI.reset}`
    );

    for (let i = 0; i < bodyHeight; i++) {
      const left = leftLines[i] ?? ' '.repeat(leftWidth);
      const right = rightLines[i] ?? ' '.repeat(rightWidth);
      lines.push(` ${left}${ANSI.dim}│${ANSI.reset} ${right}`);
    }

    const footer = `${ANSI.yellow}[↑↓]${ANSI.reset} 选择  ${ANSI.yellow}[Enter]${ANSI.reset} 执行  ${ANSI.yellow}[←→/Tab]${ANSI.reset} 切换Preset  ${ANSI.yellow}[F]${ANSI.reset} Fast:${this.fastMode ? '开' : '关'}  ${ANSI.yellow}[S]${ANSI.reset} 跳过准备:${this.skipPrepare ? '开' : '关'}  ${ANSI.yellow}[?]${ANSI.reset} 说明  ${ANSI.yellow}[Esc/0]${ANSI.reset} 退出`;
    lines.push(`${ANSI.dim}${'─'.repeat(cols)}${ANSI.reset}`);
    lines.push(padLine(footer, cols));

    this.terminal.draw(lines.join('\n'));
  }

  private buildLeftPane(items: MenuItem[], width: number, height: number): string[] {
    const result: string[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const active = i === this.selectedIndex;
      const text = active ? `> ${item.label}` : `  ${item.label}`;
      const cell = fitText(text, width);
      result.push(active ? `${ANSI.activeRow}${cell}${ANSI.reset}` : cell);
      if (result.length < height) result.push(' '.repeat(width));
    }
    while (result.length < height) result.push(' '.repeat(width));
    return result.slice(0, height);
  }

  private buildDetailPane(item: MenuItem, width: number, height: number): string[] {
    const htmlPath = resolve(this.config.paths.output_html);
    const apkDir = resolve(this.config.paths.output_apk_dir);
    const zipDir = dirname(resolve(this.config.paths.output_zip));
    const androidStatus = new Android(this.config.apk.toolchain).status();

    const raw: string[] = [
      fitText(item.summary, width),
      `${ANSI.dim}${'─'.repeat(width)}${ANSI.reset}`,
      `${ANSI.cyan}${fitText('当前配置与产物状态', width)}${ANSI.reset}`,
      fitText(`Preset   : ${this.currentPreset().name} (${this.presets.length} 个可选)`, width),
      fitText(`构建选项 : Fast=${this.fastMode ? '是' : '否'} | 跳过准备=${this.skipPrepare ? '是' : '否'}`, width),
      `${fitText(`HTML 产物: ${describeFile(htmlPath)}`, width)}`,
      `${fitText(`ZIP 目录 : ${describeDir(zipDir)}`, width)}`,
      `${fitText(`APK 目录 : ${describeDir(apkDir)}`, width)}`,
      `${androidStatus.canBuild ? ANSI.green : ANSI.yellow}${fitText(`Android  : ${androidStatus.canBuild ? '工具链就绪' : androidStatus.message}`, width)}${ANSI.reset}`,
      `${ANSI.dim}${'─'.repeat(width)}${ANSI.reset}`,
      `${ANSI.cyan}${fitText('功能说明', width)}${ANSI.reset}`,
      ...item.details.map(line => fitText(`· ${line}`, width)),
      '',
      `${ANSI.green}${fitText('[Enter] 开始执行此项任务', width)}${ANSI.reset}`
    ];
    while (raw.length < height) raw.push(' '.repeat(width));
    return raw.slice(0, height);
  }

  private buildLogPane(item: MenuItem, width: number, height: number): string[] {
    const header = [`${ANSI.cyan}${fitText(`执行输出 · ${item.label}`, width)}${ANSI.reset}`, `${ANSI.dim}${'─'.repeat(width)}${ANSI.reset}`];
    const logSpace = Math.max(1, height - header.length);
    const tail = this.logs.slice(-logSpace).map(line => {
      if (line.startsWith('✔') || line.startsWith('ok ')) return `${ANSI.green}${fitText(line, width)}${ANSI.reset}`;
      if (line.startsWith('✘') || line.startsWith('!')) return `${ANSI.red}${fitText(line, width)}${ANSI.reset}`;
      if (line.startsWith('>')) return `${ANSI.cyan}${fitText(line, width)}${ANSI.reset}`;
      return fitText(line, width);
    });
    const combined = [...header, ...tail];
    while (combined.length < height) combined.push(' '.repeat(width));
    return combined.slice(0, height);
  }

  private buildHelpPane(width: number, height: number): string[] {
    const lines = [
      fitText('快捷键说明', width),
      `${ANSI.dim}${'─'.repeat(width)}${ANSI.reset}`,
      fitText('↑ / ↓ / j / k   上下移动功能菜单', width),
      fitText('0 - 8           直接选择并触发对应功能', width),
      fitText('Enter / Space   执行当前高亮的功能', width),
      fitText('← / → / Tab     切换当前使用的 Preset', width),
      fitText('F               开关 Fast 模式（跳过压缩加快构建）', width),
      fitText('S               开关跳过 Prepare（本地快速重编）', width),
      fitText('Esc / 0 / q     退出构建控制台', width),
      '',
      `${ANSI.cyan}${fitText('按任意键返回主界面', width)}${ANSI.reset}`
    ];
    while (lines.length < height) lines.push(' '.repeat(width));
    return lines.slice(0, height);
  }
}

function describeFile(path: string): string {
  if (!existsSync(path)) return '不存在';
  const mb = (statSync(path).size / 1024 / 1024).toFixed(1);
  return `存在 (${mb} MB)`;
}

function describeDir(dir: string): string {
  if (!existsSync(dir)) return '不存在';
  try {
    const count = statSync(dir).isDirectory() ? readdirSync(dir).length : 0;
    return count > 0 ? `存在 (${count} 个文件)` : '空目录';
  } catch {
    return '存在';
  }
}
