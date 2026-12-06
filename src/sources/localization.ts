import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fingerprintFile, fingerprintTree, fingerprintValues } from '../core/build-cache';
import type { ThaliaConfig } from '../core/config';
import { run } from '../core/process';
import { downloadAsset, fetchRelease } from './mod-sources';
import { resolveVanillaGameSource } from './vanilla-game';

export const LOCALIZATION_MOD = 'ModI18N';

const BUILDER = 'tools/build_localization.py';
const RUNTIME = 'src/runtime/modi18n';

export async function buildLocalizationMod(config: ThaliaConfig, sourceHtml: string): Promise<string> {
  const data = config.localization_data;
  if (!data || data.game_version !== config.game.version) throw new Error(`ModI18N requires a private ParaTranz export for DoL ${config.game.version}`);
  const directory = resolve('.cache/localization');
  const raw = join(directory, data.asset_name);
  if (!existsSync(raw) || (await fingerprintFile(raw)) !== data.sha256) {
    const release = await fetchRelease(data.repository, data.release_tag);
    const asset = release.assets?.find(item => item.name === data.asset_name);
    if (!asset?.browser_download_url) throw new Error(`Missing localization data: ${data.asset_name}`);
    if (asset.digest && asset.digest !== `sha256:${data.sha256}`) throw new Error(`Localization release SHA256 mismatch: ${data.asset_name}`);
    await downloadAsset({ ...asset, name: data.asset_name, keyword: data.asset_name, browser_download_url: asset.browser_download_url }, directory);
    if ((await fingerprintFile(raw)) !== data.sha256) throw new Error(`Localization data SHA256 mismatch: ${data.asset_name}`);
  }

  const key = fingerprintValues([data.sha256, ...(await Promise.all([fingerprintFile(sourceHtml), fingerprintFile(BUILDER), fingerprintTree(RUNTIME)]))]);
  const output = join(directory, `${LOCALIZATION_MOD}-${key}.mod.zip`);
  if (existsSync(output)) return output;
  const source = await resolveVanillaGameSource(config.game.version);
  const temporary = `${output}.${randomUUID()}.part`;
  await mkdir(directory, { recursive: true });
  try {
    await run(['python3', BUILDER, '--raw', raw, '--source', join(source, 'game'), '--html', sourceHtml, '--output', temporary]);
    await rename(temporary, output);
  } finally {
    await rm(temporary, { force: true });
  }
  return output;
}
