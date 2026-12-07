import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { zipSync } from 'fflate';
import type { ThaliaConfig } from '../config';
import { logDone } from '../infra/Log';
import { NativeAccelerator } from '../infra/Native';
import { artifactName } from '../release/Names';
import { readReleasePreset, type ReleasePreset } from '../release/Presets';

/** Packages the built HTML directory and sidecar assets into a distributable ZIP archive. */
export class ZipPacker {
  public constructor(private readonly config: ThaliaConfig) {}

  public async build(releasePreset?: ReleasePreset): Promise<void> {
    const { config } = this;
    const htmlDir = dirname(resolve(config.paths.output_html));
    const outputZipDir = dirname(resolve(config.paths.output_zip));
    const preset = releasePreset ?? (await readReleasePreset(config.game.default_mod_list, config.paths.mod_list));
    if (!existsSync(htmlDir)) throw new Error(`Missing directory: ${htmlDir}`);
    await mkdir(outputZipDir, { recursive: true });
    const assetBaseName = artifactName(config, preset.name);
    const outputZip = join(outputZipDir, `${assetBaseName}.zip`);
    const usedNative = await NativeAccelerator.zipDirectory(htmlDir, outputZip, assetBaseName, `${assetBaseName}.html`);
    if (!usedNative) {
      const files = await readEntries(htmlDir, assetBaseName, `${assetBaseName}.html`);
      await writeFile(outputZip, zipSync(files, { level: 6 }));
    }
    logDone(`ZIP output: ${outputZip}`);
  }
}

export async function buildZip(config: ThaliaConfig, releasePreset?: ReleasePreset): Promise<void> {
  await new ZipPacker(config).build(releasePreset);
}

async function readEntries(root: string, folderName: string, htmlFileName: string): Promise<Record<string, Uint8Array>> {
  const files: Record<string, Uint8Array> = {};
  await collect(root);
  return files;
  async function collect(dir: string): Promise<void> {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = join(dir, entry.name);
      if (entry.isDirectory()) {
        await collect(fullPath);
      } else if (entry.isFile()) {
        const pathInHtmlDir = relative(root, fullPath).replaceAll('\\', '/');
        const pathInZip = pathInHtmlDir === 'index.html' ? htmlFileName : pathInHtmlDir;
        const zipPath = `${folderName}/${pathInZip}`;
        files[zipPath] = await readFile(fullPath);
      }
    }
  }
}
