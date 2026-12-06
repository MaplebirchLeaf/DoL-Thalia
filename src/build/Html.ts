import { existsSync } from 'node:fs';
import { requireFile } from '../infra/Files';
import { cp, copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { minifyJs } from '../infra/Minify';
import type { ThaliaConfig } from '../config';
import { localModPaths } from './ModLoader';
import { run } from '../infra/Process';
import { type ReleasePreset, readReleasePreset } from '../release/Presets';
import { LOCALIZATION_MOD } from '../localization/ModI18N';
import { Game } from '../sources/Game';
import { embedMods, presetArchives } from './Html/Mods';
import { splitHtmlAssets } from './Html/Assets';
import { storyPath } from './Story';
import { versionDisplayScript } from './Html/Version';

const HTML_CACHE_DIR = '.cache/html';

export interface HtmlOptions {
  embedIndexDBMods?: boolean;
  i10nHook?: boolean;
  minify?: boolean;
  modloader?: boolean;
  releasePreset?: ReleasePreset;
  splitAssets?: boolean;
}

const RUNTIME_SIDECAR_FILES = ['style.css', 'DolSettingsExport.json'];

export class Html {
  public constructor(private readonly config: ThaliaConfig) {}

  public async build(options: HtmlOptions | ReleasePreset = {}): Promise<void> {
    const config = this.config;
    const buildOptions: HtmlOptions = 'mods' in options ? { releasePreset: options } : options;
    const embedIndexDBMods = buildOptions.embedIndexDBMods ?? true;
    const includeModLoader = buildOptions.modloader ?? true;
    const preset = includeModLoader && embedIndexDBMods ? (buildOptions.releasePreset ?? (await readReleasePreset(config.game.default_mod_list, config.paths.mod_list))) : undefined;
    const minifyHtml = buildOptions.minify ?? true;
    const outputHtml = resolve(config.paths.output_html);
    const outputDir = dirname(outputHtml);
    const storyFormat = resolve(storyPath(config.paths.story_format, { modloaderHook: includeModLoader, i10nHook: buildOptions.i10nHook ?? preset?.mods.includes(LOCALIZATION_MOD) === true }));
    const modLoaderRoot = resolve(config.upstreams.modloader.path);
    const beforeSc2 = join(modLoaderRoot, 'dist-BeforeSC2/BeforeSC2.js');
    const insert2html = join(modLoaderRoot, 'dist-insertTools/insert2html.js');
    const sc2ReplaceTool = join(modLoaderRoot, 'dist-insertTools/sc2ReplaceTool.js');
    const vendorModListPath = join(modLoaderRoot, 'modList.json');
    const localModListFile = 'modList.thalia.local.json';
    const cleanLocalModListPath = join(modLoaderRoot, localModListFile);
    requireFile(storyFormat);
    requireFile(sc2ReplaceTool);
    if (includeModLoader) {
      requireFile(beforeSc2);
      requireFile(insert2html);
      requireFile(vendorModListPath);
    }
    const cacheDir = resolve(HTML_CACHE_DIR);
    await rm(cacheDir, { recursive: true, force: true });
    await rm(cleanLocalModListPath, { force: true });
    await rm(outputDir, { recursive: true, force: true });
    await mkdir(cacheDir, { recursive: true });
    await mkdir(outputDir, { recursive: true });
    try {
      // Work in a clean cache so ModLoader's insertion tools can mutate the HTML safely.
      const gameInput = await new Game(config).input(cacheDir);
      const cacheHtml = join(cacheDir, 'index.html');
      await copyFile(gameInput.sourceHtml, cacheHtml);
      await run(['node', sc2ReplaceTool, cacheHtml, storyFormat], { quiet: true });
      const replacedHtml = `${cacheHtml}.sc2replace.html`;
      requireFile(replacedHtml);
      let generatedHtml = replacedHtml;
      if (includeModLoader) {
        const localModTargets = await localModPaths(modLoaderRoot);
        const indexedDbModFiles = preset ? await presetArchives(config, preset.mods, gameInput.sourceHtml) : [];
        // Use a local mod list file so the generated HTML does not inherit remote entries from ModLoader.
        await writeFile(cleanLocalModListPath, `${JSON.stringify(localModTargets, null, 2)}\n`, 'utf8');
        await run(['node', insert2html, replacedHtml, localModListFile, beforeSc2], { cwd: modLoaderRoot, quiet: true });
        generatedHtml = `${replacedHtml}.mod.html`;
        requireFile(generatedHtml);
        if (embedIndexDBMods) await embedMods(generatedHtml, indexedDbModFiles);
      }
      const generated = await readFile(generatedHtml, 'utf8');
      if (!generated.includes('<script id="thalia-version-display">')) {
        await writeFile(generatedHtml, generated.replace('</head>', `${versionDisplayScript()}</head>`), 'utf8');
      }
      await injectModDependencyProxy(generatedHtml);
      if (minifyHtml) await minifySugarCubeScript(generatedHtml);
      await copyFile(generatedHtml, outputHtml);
      await copyRuntimeAssets({
        sourceHtml: gameInput.sourceHtml,
        imagesDir: gameInput.imagesDir,
        outputDir
      });
      if (buildOptions.splitAssets) await splitHtmlAssets(outputHtml);
    } finally {
      await rm(cacheDir, { recursive: true, force: true });
      await rm(cleanLocalModListPath, { force: true });
    }
  }
}

async function injectModDependencyProxy(htmlPath: string): Promise<void> {
  const proxyUrl = Bun.env.THALIA_MOD_PROXY_URL?.trim();
  if (!proxyUrl) return;
  const html = await readFile(htmlPath, 'utf8');
  const meta = `<meta name="thalia-mod-dependency-proxy" content="${escapeHtmlAttribute(proxyUrl)}">`;
  const headEnd = html.indexOf('</head>');
  const output = headEnd === -1 ? `${meta}\n${html}` : `${html.slice(0, headEnd)}${meta}${html.slice(headEnd)}`;
  await writeFile(htmlPath, output, 'utf8');
}

function escapeHtmlAttribute(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

async function copyRuntimeAssets(options: { sourceHtml: string; imagesDir: string; outputDir: string }): Promise<void> {
  const sourceDir = dirname(options.sourceHtml);
  if (existsSync(options.imagesDir)) await cp(options.imagesDir, join(options.outputDir, 'img'), { recursive: true, force: true });
  for (const file of RUNTIME_SIDECAR_FILES) {
    const source = join(sourceDir, file);
    if (existsSync(source)) await copyFile(source, join(options.outputDir, file));
  }
  const remoteModList = join(options.outputDir, 'modList.json');
  if (!existsSync(remoteModList)) await writeFile(remoteModList, '[]\n', 'utf8');
}

async function minifySugarCubeScript(htmlPath: string): Promise<void> {
  const html = await readFile(htmlPath, 'utf8');
  const openStart = html.indexOf('<script id="script-sugarcube"');
  if (openStart === -1) return;
  const openEnd = html.indexOf('>', openStart);
  const closeStart = html.indexOf('</script>', openEnd);
  if (openEnd === -1 || closeStart === -1) throw new Error(`Invalid script-sugarcube block in HTML: ${htmlPath}`);
  const source = html.slice(openEnd + 1, closeStart);
  const code = await minifyJs(source);
  await writeFile(htmlPath, `${html.slice(0, openEnd + 1)}${code}${html.slice(closeStart)}`, 'utf8');
}
