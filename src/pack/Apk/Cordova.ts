import { existsSync, statSync } from 'node:fs';
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { platform } from 'node:process';
import type { ThaliaConfig } from '../../config';
import { splitHtmlAssets } from '../../build/Html/Assets';
import { run } from '../../infra/Process';

const ANDROID_PLATFORM_DIR = 'platforms/android';

export class Cordova {
  private readonly path: string;
  public readonly android: string;

  public constructor(private readonly config: ThaliaConfig) {
    this.path = resolve(config.paths.cordova_project);
    this.android = join(this.path, ANDROID_PLATFORM_DIR);
  }

  public async prepare(html: string): Promise<void> {
    const { config, path } = this;
    const projectCreated = await ensureProject(config, path);
    await prepareWww(html, join(path, 'www'));
    const configChanged = await writeConfig(config, join(path, 'config.xml'));
    const platformReset = await resetPlatform(config, path);
    const platformCreated = await ensurePlatform(config, path);
    const pluginsChanged = await ensurePlugins(path);
    if (projectCreated || configChanged || platformReset || platformCreated || pluginsChanged || !existsSync(join(this.android, 'app/src/main/assets/www/cordova.js'))) {
      await run(command(['prepare', 'android']), { cwd: path, quiet: true });
    }
    await syncWww(path);
  }

  public async build(env: Record<string, string | undefined>): Promise<string> {
    await run(command(['build', 'android', '--release', '--', '--packageType=apk']), { cwd: this.path, env, quiet: true });
    const unsigned = join(this.android, 'app/build/outputs/apk/release/app-release-unsigned.apk');
    if (!existsSync(unsigned)) throw new Error(`Missing file: ${unsigned}`);
    return unsigned;
  }
}

interface CordovaPluginSource {
  files?: string[];
  id: string;
  source: string;
}

const CORDOVA_PLUGINS: CordovaPluginSource[] = [
  { id: 'cordova-plugin-save-dialog', source: 'cordova-plugin-save-dialog@2.0.1' },
  { id: 'cordova-plugin-rnk-toast', source: 'cordova-plugin-rnk-toast@0.0.1' },
  {
    id: 'thalia-native-download',
    source: resolve('cordova-plugins/thalia-native-download'),
    files: ['package.json', 'plugin.xml', 'www/NativeDownload.js', 'src/android/NativeDownloadPlugin.java', 'src/android/DownloadArchive.java']
  }
];

async function ensureProject(config: ThaliaConfig, projectDir: string): Promise<boolean> {
  if (existsSync(join(projectDir, 'config.xml'))) return false;
  await mkdir(dirname(projectDir), { recursive: true });
  await run(command(['create', projectDir, config.apk.id, config.apk.name]), { quiet: true });
  return true;
}

async function prepareWww(sourceDir: string, wwwDir: string): Promise<void> {
  // Regenerate Cordova www per build while reusing unchanged img/ to avoid re-copying 19k+ assets.
  await syncWwwDirectory(sourceDir, wwwDir, new Set());
  await writeFile(join(wwwDir, 'custom_cordova_additions.js'), CORDOVA_ADDITIONS, 'utf8');
  await prepareHtml(join(wwwDir, 'index.html'));
  await splitHtmlAssets(join(wwwDir, 'index.html'), { splitModData: true });
}

async function prepareHtml(indexHtml: string): Promise<void> {
  if (!existsSync(indexHtml)) throw new Error(`Missing file: ${indexHtml}`);
  const html = (await readFile(indexHtml, 'utf8'))
    .replace(/<script\s+src=["']cordova\.js["']\s+type=["']text\/javascript["']><\/script>\s*/gi, '')
    .replace(/<script\s+src=["']custom_cordova_additions\.js["']\s+type=["']text\/javascript["']><\/script>\s*/gi, '')
    .replace(/<meta\s+name=["']thalia-mod-dependency-proxy["'][^>]*>\s*/gi, '')
    .replace(/<meta\s+name=["']thalia-mod-download-transport["'][^>]*>\s*/gi, '');
  const transport = '<meta name="thalia-mod-download-transport" content="native">\n';
  const scripts = '<script src="cordova.js" type="text/javascript"></script>\n<script src="custom_cordova_additions.js" type="text/javascript"></script>\n';
  const firstScript = html.indexOf('<script');
  if (firstScript !== -1) {
    await writeFile(indexHtml, `${html.slice(0, firstScript)}${transport}${scripts}${html.slice(firstScript)}`, 'utf8');
    return;
  }
  const headEnd = html.indexOf('</head>');
  if (headEnd !== -1) {
    await writeFile(indexHtml, `${html.slice(0, headEnd)}${transport}${scripts}${html.slice(headEnd)}`, 'utf8');
    return;
  }
  await writeFile(indexHtml, `${transport}${scripts}${html}`, 'utf8');
}

async function writeConfig(config: ThaliaConfig, configXml: string): Promise<boolean> {
  // Keep the shell minimal: the game is bundled locally, with plugins for Android affordances.
  const content = `<?xml version="1.0" encoding="utf-8"?>
  <widget id="${escapeXml(config.apk.id)}" version="${escapeXml(config.game.version)}" xmlns="http://www.w3.org/ns/widgets" xmlns:cdv="http://cordova.apache.org/ns/1.0">
    <name>${escapeXml(config.apk.name)}</name>
    <content src="index.html" />
    <access origin="*" />
    <allow-navigation href="*" />
    <preference name="AndroidLaunchMode" value="singleTask" />
    <preference name="AndroidInsecureFileModeEnabled" value="true" />
    <preference name="loadUrlTimeoutValue" value="0" />
    <preference name="GradlePluginKotlinEnabled" value="true" />
  </widget>
  `;
  const previous = existsSync(configXml) ? await readFile(configXml, 'utf8') : '';
  if (previous === content) return false;
  await writeFile(configXml, content, 'utf8');
  return true;
}

async function ensurePlatform(config: ThaliaConfig, projectDir: string): Promise<boolean> {
  const version = config.apk.toolchain.cordova_android;
  const packageJson = join(projectDir, 'node_modules/cordova-android/package.json');
  if (existsSync(packageJson)) {
    const installed = JSON.parse(await readFile(packageJson, 'utf8')) as { version?: string };
    if (installed.version === version && existsSync(join(projectDir, ANDROID_PLATFORM_DIR))) return false;
    await run(command(['platform', 'remove', 'android']), { cwd: projectDir, quiet: true });
  }
  await run(command(['platform', 'add', `android@${version}`]), { cwd: projectDir, quiet: true });
  return true;
}

async function resetPlatform(config: ThaliaConfig, projectDir: string): Promise<boolean> {
  const androidProjectDir = join(projectDir, ANDROID_PLATFORM_DIR);
  const gradleConfigPath = join(androidProjectDir, 'cdv-gradle-config.json');
  if (!existsSync(gradleConfigPath)) return false;
  const gradleConfig = JSON.parse(await readFile(gradleConfigPath, 'utf8')) as { PACKAGE_NAMESPACE?: string };
  if (gradleConfig.PACKAGE_NAMESPACE === config.apk.id) return false;
  await run(command(['platform', 'remove', 'android']), { cwd: projectDir, quiet: true });
  return true;
}

async function ensurePlugins(projectDir: string): Promise<boolean> {
  let changed = false;
  for (const plugin of CORDOVA_PLUGINS) {
    const installed = join(projectDir, 'plugins', plugin.id);
    if (existsSync(installed) && (!plugin.files || (await pluginFilesMatch(plugin.source, installed, plugin.files)))) continue;
    if (existsSync(installed)) await run(command(['plugin', 'remove', plugin.id]), { cwd: projectDir, quiet: true });
    await run(command(['plugin', 'add', plugin.source]), { cwd: projectDir, quiet: true });
    changed = true;
  }
  return changed;
}

async function pluginFilesMatch(sourceDir: string, installedDir: string, files: string[]): Promise<boolean> {
  for (const file of files) {
    const source = join(sourceDir, file);
    const installed = join(installedDir, file);
    if (!existsSync(installed) || !(await readFile(source)).equals(await readFile(installed))) return false;
  }
  return true;
}

async function syncWww(projectDir: string): Promise<void> {
  const source = join(projectDir, 'www');
  const target = join(projectDir, ANDROID_PLATFORM_DIR, 'app/src/main/assets/www');
  await syncWwwDirectory(source, target, new Set(['cordova.js', 'cordova_plugins.js', 'plugins']));
}

async function syncWwwDirectory(sourceDir: string, targetDir: string, preserve: Set<string>): Promise<void> {
  await mkdir(targetDir, { recursive: true });
  const existing = await readdir(targetDir, { withFileTypes: true });
  for (const entry of existing) {
    if (entry.name === 'img' || preserve.has(entry.name)) continue;
    await rm(join(targetDir, entry.name), { recursive: true, force: true });
  }
  const sources = await readdir(sourceDir, { withFileTypes: true });
  for (const entry of sources) {
    const src = join(sourceDir, entry.name);
    const dst = join(targetDir, entry.name);
    if (entry.name === 'img') {
      if (shouldSyncImages(src, dst)) {
        await rm(dst, { recursive: true, force: true });
        await cp(src, dst, { recursive: true, force: true });
      }
      continue;
    }
    await cp(src, dst, { recursive: true, force: true });
  }
}

function shouldSyncImages(sourceImg: string, targetImg: string): boolean {
  if (!existsSync(targetImg)) return true;
  return statSync(sourceImg).mtimeMs > statSync(targetImg).mtimeMs;
}

function command(args: string[]): string[] {
  const localCli = resolve('node_modules/cordova/bin/cordova');
  if (existsSync(localCli)) return ['node', localCli, ...args];
  return [findCordovaBin(), ...args];
}

function findCordovaBin(): string {
  const bin = platform === 'win32' ? 'cordova.cmd' : 'cordova';
  const local = resolve('node_modules/.bin', bin);
  return existsSync(local) ? local : bin;
}

const CORDOVA_ADDITIONS = `
document.addEventListener('deviceready', () => {
  let lastBackEvent = 0;
  const { rnk, saveDialog } = cordova.plugins;
  const browserSaveAs = window.saveAs;
  const Toast = window.Toast = rnk.toast;

  if (saveDialog) window.saveAs = (blob, name) => blob instanceof Blob
    ? saveDialog.saveFile(blob, name).catch(error => {
      if (/cancelled/i.test(String(error))) return;
      console.error('[DoL-Thalia] Save failed:', error);
      Toast.showToast('Save failed', Toast.LONG);
    })
    : browserSaveAs?.(blob, name);

  document.addEventListener('backbutton', ev => {
    ev.preventDefault();
    const dialog = window.SugarCube?.Dialog;
    if (dialog?.isOpen()) dialog.close();
    else if (window.T?.currentOverlay) closeOverlay();
    else if (Date.now() > lastBackEvent + 3500) {
      Toast.showToast('再次点击返回键退出', Toast.LONG);
      lastBackEvent = Date.now();
    } else navigator.app.exitApp();
  }, false);
}, false);
`;

function escapeXml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');
}
