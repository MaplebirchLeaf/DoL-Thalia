import { existsSync } from 'node:fs';
import { chmod, mkdir, readdir } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import type { ThaliaConfig } from '../config';
import { downloadFile, fetchOk } from '../infra/Download';
import { requireFile } from '../infra/Files';
import { logWarn } from '../infra/Log';
import { run } from '../infra/Process';
import { extractZipSafe } from '../infra/Zip';
import { parseReleaseVersion } from '../release/Protocol';

interface GameInput {
  imagesDir: string;
  sourceHtml: string;
}

export class Game {
  private readonly cache: string;
  private readonly version: string;

  public constructor(private readonly config: ThaliaConfig) {
    this.version = config.game.version;
    this.cache = resolve('.cache/site/vanilla-game', this.version);
  }

  public async input(cache: string): Promise<GameInput> {
    const pattern = this.config.paths.source_html;
    let source = await findLocalGame(pattern, this.version);
    if (!source && pattern.replaceAll('\\', '/') === 'input/game/*.zip') source = await this.vanilla();
    if (!source) throw new Error(`Game input has no file for ${this.version}: ${pattern}`);

    let sourceHtml = source;
    if (extname(source).toLowerCase() === '.zip') {
      const directory = join(cache, 'game');
      await mkdir(directory, { recursive: true });
      await extractZipSafe(source, directory, 'game zip');
      sourceHtml = await findHtml(directory);
    }
    return { sourceHtml, imagesDir: join(dirname(sourceHtml), 'img') };
  }

  public async source(): Promise<string> {
    const directory = join(this.cache, 'source');
    const completed = join(this.cache, '.source-extracted');
    if (existsSync(completed)) return findSourceRoot(directory);
    const archive = join(this.cache, `degrees-of-lewdity-${this.version}.zip`);
    await mkdir(directory, { recursive: true });
    if (!existsSync(archive)) await downloadFile(releaseArchiveUrl(this.version), archive);
    await extractZipSafe(archive, directory, 'vanilla game archive');
    const root = await findSourceRoot(directory);
    await Bun.write(completed, '');
    return root;
  }

  public async html(): Promise<string> {
    const root = await this.source();
    const output = join(root, `Degrees of Lewdity ${this.version}.html`);
    if (existsSync(output)) return output;
    await chmod(join(root, 'compile.sh'), 0o755);
    await chmodBundledTweego(root);
    await run(['bash', 'compile.sh'], { cwd: root, env: { FORCE_VERSION: this.version }, quiet: true });
    requireFile(output);
    return output;
  }

  private async vanilla(): Promise<string> {
    const output = join(this.cache, `Degrees of Lewdity ${this.version}.zip`);
    if (existsSync(output)) return output;
    try {
      const response = await fetchOk('https://www.vrelnir.com/', {
        label: 'Vrelnir official download page',
        signal: AbortSignal.timeout(10_000)
      });
      const url = findOfficialZip(await response.text(), this.version);
      if (url) {
        await downloadFile(url, output, { signal: AbortSignal.timeout(120_000) });
        return output;
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      logWarn(`Official DoL download failed (${reason}). Compiling the ${this.version} source tag.`);
    }
    return this.html();
  }
}

async function findLocalGame(pattern: string, gameVersion: string): Promise<string | undefined> {
  if (!pattern.includes('*')) {
    const file = resolve(pattern);
    requireFile(file);
    return file;
  }
  const extension = extname(pattern).toLowerCase();
  if (extension !== '.html' && extension !== '.zip') throw new Error(`Unsupported game input pattern: ${pattern}`);
  const dir = resolve(pattern.slice(0, -`*${extension}`.length));
  if (!existsSync(dir)) return undefined;
  const files = await readdir(dir);
  const matches = files
    .filter(file => extname(file).toLowerCase() === extension)
    .filter(file => file.includes(gameVersion))
    .sort();
  if (matches.length === 0) return undefined;
  if (matches.length > 1) throw new Error(`Game input directory has multiple ${extension} files for ${gameVersion}: ${matches.join(', ')}`);
  return join(dir, matches[0]);
}

async function findHtml(dir: string): Promise<string> {
  const result: string[] = [];
  await collectFiles(dir, '.html', result);
  if (result.length === 0) throw new Error(`Extracted game package has no .html file: ${dir}`);
  if (result.length > 1) throw new Error(`Extracted game package must contain only one .html file: ${dir}`);
  return result[0];
}

async function collectFiles(dir: string, extension: string, result: string[]): Promise<void> {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      await collectFiles(path, extension, result);
    } else if (entry.isFile() && extname(entry.name).toLowerCase() === extension) {
      result.push(path);
    }
  }
}

async function findSourceRoot(sourceDir: string): Promise<string> {
  const entries = await readdir(sourceDir, { withFileTypes: true });
  const dirs = entries.filter(entry => entry.isDirectory());
  if (dirs.length !== 1) throw new Error(`Vanilla game archive should contain exactly one root directory: ${sourceDir}`);
  const root = join(sourceDir, dirs[0].name);
  if (!existsSync(join(root, 'compile.sh'))) throw new Error(`Vanilla game archive has no compile.sh: ${root}`);
  return root;
}

async function chmodBundledTweego(root: string): Promise<void> {
  for (const file of ['tweego_linux64', 'tweego_linux86', 'tweego_osx64', 'tweego_osx86', 'tweego_m1']) {
    const path = join(root, 'devTools', 'tweego', file);
    if (existsSync(path)) await chmod(path, 0o755);
  }
}

function releaseArchiveUrl(version: string): string {
  return `https://gitgud.io/Vrelnir/degrees-of-lewdity/-/archive/${encodeURIComponent(version)}/degrees-of-lewdity-${encodeURIComponent(version)}.zip`;
}

export function findOfficialZip(page: string, version: string): string | undefined {
  const text = page.replace(/<[^>]*>/g, ' ');
  if (text.match(/Current version:\s*(\d+\.\d+\.\d+\.\d+)/i)?.[1] !== version) return undefined;
  for (const match of page.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    if (match[2].replace(/<[^>]*>/g, '').trim() !== 'Download normal version') continue;
    const href = match[1].match(/href=["']([^"']+)["']/i)?.[1];
    if (href?.startsWith('https://pixeldrain.com/api/file/')) return href;
  }
  return undefined;
}

export function withGameVersion(config: ThaliaConfig, version: string): ThaliaConfig {
  const releaseVersion = parseReleaseVersion(version);
  return {
    ...config,
    game: {
      ...config.game,
      release_date: releaseVersion.releaseDate,
      version: releaseVersion.gameVersion
    }
  };
}
