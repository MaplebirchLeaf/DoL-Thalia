import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { ThaliaConfig } from '../config';
import { requireFile } from '../infra/Files';
import { logWarn } from '../infra/Log';
import { runShell } from '../infra/Process';
import { ensureYarnDependencies } from '../infra/Cache';

export async function buildModLoaderTools(config: ThaliaConfig): Promise<void> {
  const root = resolve(config.upstreams.modloader.path);
  await ensureYarnDependencies(root);
  await runShell('corepack yarn run ts:BeforeSC2', { cwd: root, quiet: true });
  await runShell('corepack yarn run webpack:BeforeSC2', { cwd: root, quiet: true, env: { NODE_ENV: 'production' } });
  await runShell('corepack yarn run ts:ForSC2', { cwd: root, quiet: true });
  await runShell('corepack yarn run webpack:insertTools', { cwd: root, quiet: true, env: { NODE_ENV: 'production' } });
  requireFile(join(root, 'dist-BeforeSC2/BeforeSC2.js'));
  requireFile(join(root, 'dist-insertTools/insert2html.js'));
  requireFile(join(root, 'dist-insertTools/sc2ReplaceTool.js'));
  requireFile(join(root, 'dist-insertTools/packModZip.js'));
}

export async function localModPaths(modLoaderRoot: string): Promise<string[]> {
  const targets = await modPaths(modLoaderRoot);
  return targets.filter(target => {
    if (/^[a-z]+:\/\//i.test(target)) {
      logWarn(`Skip remote builtin mod: ${target}`);
      return false;
    }
    return true;
  });
}

export async function modPaths(modLoaderRoot: string): Promise<string[]> {
  const modListPath = join(modLoaderRoot, 'modList.json');
  if (!existsSync(modListPath)) throw new Error(`modList.json not found: ${modListPath}`);
  const modList = await Bun.file(modListPath).json();
  if (!Array.isArray(modList) || !modList.every(target => typeof target === 'string')) {
    throw new Error(`Invalid modList.json: ${modListPath}`);
  }
  return [...new Set(modList)].filter(target => target.toLowerCase().endsWith('.mod.zip'));
}
