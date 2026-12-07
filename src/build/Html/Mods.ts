import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import type { ThaliaConfig } from '../../config';
import { NativeAccelerator } from '../../infra/Native';
import { buildModI18N, LOCALIZATION_MOD } from '../../localization/ModI18N';
import { patchFramework } from './Framework';

interface EmbeddedIndexDBMod {
  builtin: true;
  dataParts: string[];
  hash: string;
  name: string;
}

const EMBEDDED_MOD_BASE64_PART_SIZE = 1024 * 1024;
const INDEXDB_MOD_EXTENSIONS = ['.mod.zip', '.zip', '.modpack'];
const MODPACK_MAGIC = new Uint8Array([0x4a, 0x65, 0x72, 0x65, 0x6d, 0x69, 0x65, 0x4d, 0x6f, 0x64, 0x4c, 0x6f, 0x61, 0x64, 0x65, 0x72]);
const MODPACK_HEADER_OFFSET = 64;

export async function presetArchives(config: ThaliaConfig, modNames: string[], sourceHtml: string): Promise<string[]> {
  const result: string[] = [];
  const versionDir = resolve(config.paths.builtin_mods, config.game.version);
  for (const sourceName of modNames) {
    if (sourceName === LOCALIZATION_MOD) {
      result.push(await buildModI18N(config, sourceHtml));
      continue;
    }
    const sourceFiles = await findArchives(versionDir, sourceName, config.mod_sources?.[sourceName]?.asset_keywords ?? []);
    if (sourceFiles.length === 0) throw new Error(`Missing mod source files: ${sourceName} in ${versionDir}`);
    result.push(...sourceFiles.sort());
  }
  return result;
}

async function findArchives(versionDir: string, sourceName: string, assetKeywords: string[]): Promise<string[]> {
  const version = basename(versionDir);
  const entries = existsSync(versionDir) ? await readdir(versionDir, { withFileTypes: true }) : [];
  const matching = (keywords: string[]) =>
    entries
      .filter(entry => entry.isFile() && isModArchive(entry.name))
      .filter(entry =>
        keywords.some(keyword => entry.name.includes(keyword) && !(entry.name.startsWith(`${keyword}-`) && entry.name.includes(version) && !entry.name.startsWith(`${keyword}-${version}`)))
      )
      .map(entry => join(versionDir, entry.name));
  // A preset may select one asset from a multi-asset source (e.g. Deadwood's main or audio pack).
  const configured = matching(assetKeywords.includes(sourceName) ? [sourceName] : assetKeywords);
  return [...new Set(configured.length ? configured : matching([sourceName]))];
}

function isModArchive(file: string): boolean {
  const lower = file.toLowerCase();
  return INDEXDB_MOD_EXTENSIONS.some(extension => lower.endsWith(extension));
}

/** Embeds preset mod archives into the generated HTML for IndexedDB loading. */
export class ModEmbedder {
  public async embed(htmlPath: string, modFiles: string[]): Promise<void> {
    const nativeDigests = await NativeAccelerator.modDigests(modFiles);
    const items: EmbeddedIndexDBMod[] = [];
    for (let index = 0; index < modFiles.length; index++) {
      const modFile = modFiles[index];
      const raw = await readFile(modFile);
      const data = patchFramework(raw, modFile);
      const native = data === raw ? nativeDigests?.[index] : undefined;
      const base64 = native?.base64 ?? Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString('base64');
      const hash = native?.hash ?? createHash('sha256').update(data).digest('hex');
      items.push({
        // Runtime-only marker: ModLoader uses it to clean stale bundled IDB mods, but does not store it in IDB.
        builtin: true,
        dataParts: splitBase64(base64),
        hash,
        name: readModName(data, modFile)
      });
    }
    const script = `<script type="text/javascript">window.modDataValueZipListIndexDB = ${JSON.stringify(items)};</script>`;
    const html = await readFile(htmlPath, 'utf8');
    const localListIndex = html.indexOf('window.modDataValueZipList');
    if (localListIndex !== -1) {
      const scriptEndIndex = html.indexOf('</script>', localListIndex);
      if (scriptEndIndex !== -1) {
        const insertIndex = scriptEndIndex + '</script>'.length;
        await writeFile(htmlPath, `${html.slice(0, insertIndex)}\n${script}${html.slice(insertIndex)}`, 'utf8');
        return;
      }
    }
    const firstScriptIndex = html.indexOf('<script');
    if (firstScriptIndex === -1) throw new Error(`Cannot find script insertion point in HTML: ${htmlPath}`);
    await writeFile(htmlPath, `${html.slice(0, firstScriptIndex)}\n${script}\n${html.slice(firstScriptIndex)}`, 'utf8');
  }
}

export async function embedMods(htmlPath: string, modFiles: string[]): Promise<void> {
  await new ModEmbedder().embed(htmlPath, modFiles);
}

function readModName(data: Uint8Array, modFile: string): string {
  if (modFile.toLowerCase().endsWith('.modpack')) return readModPackName(data) || fileName(modFile);
  try {
    const files = unzipSync(data, { filter: file => file.name === 'boot.json' });
    const bootJson = files['boot.json'];
    if (!bootJson) return fileName(modFile);
    const boot = JSON.parse(strFromU8(bootJson)) as { name?: unknown };
    return typeof boot.name === 'string' && boot.name.trim() !== '' ? boot.name : fileName(modFile);
  } catch {
    return fileName(modFile);
  }
}

function fileName(modFile: string): string {
  return basename(modFile).replace(/\.(mod\.zip|zip|modpack)$/i, '');
}

function readModPackName(data: Uint8Array): string | undefined {
  if (!startsWith(data, MODPACK_MAGIC)) return undefined;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const metaStart = Number(view.getBigUint64(MODPACK_HEADER_OFFSET, true));
  const metaRawEnd = Number(view.getBigUint64(MODPACK_HEADER_OFFSET + 8, true));
  if (!Number.isSafeInteger(metaStart) || !Number.isSafeInteger(metaRawEnd) || metaStart < 0 || metaRawEnd <= metaStart || metaRawEnd > data.length) return undefined;
  return readBsonString(data.subarray(metaStart, metaRawEnd), 'name');
}

function startsWith(data: Uint8Array, prefix: Uint8Array): boolean {
  if (data.length < prefix.length) return false;
  return prefix.every((value, index) => data[index] === value);
}

function readBsonString(data: Uint8Array, targetKey: string): string | undefined {
  if (data.length < 5) return undefined;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const documentLength = view.getInt32(0, true);
  if (documentLength < 5 || documentLength > data.length) return undefined;
  let offset = 4;
  while (offset < documentLength - 1) {
    const type = data[offset++];
    const keyEnd = data.indexOf(0, offset);
    if (keyEnd === -1 || keyEnd >= documentLength) return undefined;
    const key = new TextDecoder().decode(data.subarray(offset, keyEnd));
    offset = keyEnd + 1;
    if (type === 0x02) {
      if (offset + 4 > documentLength) return undefined;
      const length = view.getInt32(offset, true);
      offset += 4;
      if (length <= 0 || offset + length > documentLength) return undefined;
      const value = new TextDecoder().decode(data.subarray(offset, offset + length - 1));
      if (key === targetKey) return value;
      offset += length;
    } else if (type === 0x03) {
      if (offset + 4 > documentLength) return undefined;
      offset += view.getInt32(offset, true);
    } else if (type === 0x10) {
      offset += 4;
    } else if (type === 0x08) {
      offset += 1;
    } else {
      return undefined;
    }
  }
  return undefined;
}

function splitBase64(data: string): string[] {
  const parts: string[] = [];
  for (let i = 0; i < data.length; i += EMBEDDED_MOD_BASE64_PART_SIZE) parts.push(data.slice(i, i + EMBEDDED_MOD_BASE64_PART_SIZE));
  return parts;
}
