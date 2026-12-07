import { createHash, randomInt } from 'node:crypto';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const SCRIPT_PATTERN = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
const GAME_STYLE_PATTERN = /<style\s+id="style-module-[^"]+"\s+type="text\/css"\s*>([\s\S]*?)<\/style\s*>/gi;
const LEGACY_ASSET_PATTERN = /thalia-(before-sc2|script-libraries|script-sugarcube|game-styles)-[a-f0-9]{12}\.(js|css)/g;
const MOD_DATA_TARGETS = ['modDataValueZipList', 'modDataValueZipListIndexDB'] as const;
const MOD_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=,:[]{}';
const MOD_CHUNK_SIZE = 16 * 1024 * 1024;

type ModDataTarget = (typeof MOD_DATA_TARGETS)[number];

export interface SplitHtmlAssetsOptions {
  splitModData?: boolean;
}

/**
 * 仅拆分构建完成后的普通资源与模组数据。Twine 的用户脚本、用户样式仍须留在 HTML 中，
 * 因为 ModLoader 在运行时读取这些节点的文本。
 * 模组数据（modDataValueZipList / modDataValueZipListIndexDB）默认拆分为乱序混淆的 JS 分片，
 * 既避免单个 HTML 过大导致移动端 WebView 加载失败，也防止直接明文提取。
 */
export class HtmlAssetSplitter {
  private nextPackChunkIndex = 0;

  public constructor(private readonly options: SplitHtmlAssetsOptions = {}) {}

  public async split(htmlPath: string): Promise<void> {
    const outputDir = dirname(htmlPath);
    const original = await readFile(htmlPath, 'utf8');
    const assets = new Map<string, string>();
    const splitModData = this.options.splitModData ?? true;
    this.nextPackChunkIndex = 0;

    let html = original.replace(SCRIPT_PATTERN, (element, attributes: string, source: string) => {
      if (/\bsrc\s*=/.test(attributes)) return element;
      const modTarget = splitModData ? matchModDataTarget(source) : undefined;
      if (modTarget) {
        return this.splitModDataScript(attributes, source, modTarget, assets);
      }
      const id = attributes.match(/\bid="(script-libraries|script-sugarcube)"/)?.[1];
      const name = id ?? (source.includes('BeforeSC2.js.LICENSE.txt') ? 'before-sc2' : undefined);
      if (!name || !source.trim()) return element;
      const file = assetFileName(name, 'js');
      assets.set(file, source);
      return `<script${attributes} src="./${file}"></script>`;
    });

    const styles = [...html.matchAll(GAME_STYLE_PATTERN)];
    if (styles.length) {
      // 合并连续的游戏样式，既保留层叠顺序，也避免为每个样式节点发起请求。
      for (let index = 1; index < styles.length; index++) {
        const previous = styles[index - 1];
        const current = styles[index];
        const between = html.slice(previous.index! + previous[0].length, current.index);
        if (between.trim()) throw new Error('Game style modules are no longer contiguous; refusing to reorder CSS');
      }
      const css = styles.map(style => style[1]).join('\n');
      const file = assetFileName('game-styles', 'css');
      assets.set(file, css);
      const first = styles[0];
      const last = styles[styles.length - 1];
      html = `${html.slice(0, first.index)}<link rel="stylesheet" href="./${file}">${html.slice(last.index! + last[0].length)}`;
    }

    const legacyFiles = [...new Set(html.match(LEGACY_ASSET_PATTERN) ?? [])];
    for (const legacyFile of legacyFiles) {
      const file = legacyFile.replace(LEGACY_ASSET_PATTERN, 'thalia-$1.$2');
      assets.set(file, await readFile(join(outputDir, legacyFile), 'utf8'));
      html = html.replaceAll(legacyFile, file);
    }
    if (html === original) return;
    for (const [file, content] of assets) await writeFile(join(outputDir, file), content, 'utf8');
    await writeFile(htmlPath, html, 'utf8');
    for (const file of legacyFiles) await rm(join(outputDir, file));
  }

  private splitModDataScript(attributes: string, source: string, target: ModDataTarget, assets: Map<string, string>): string {
    const start = source.indexOf('[');
    const end = source.lastIndexOf(']');
    if (start === -1 || end <= start) return `<script${attributes}>${source}</script>`;

    const jsonText = source.slice(start, end + 1);
    const shuffled = shuffleString(MOD_ALPHABET);
    const encoded = encodeText(jsonText, MOD_ALPHABET, shuffled);
    const rawChunks = sliceChunks(encoded, MOD_CHUNK_SIZE);
    const order = shuffledIndices(rawChunks.length);

    const scriptTags: string[] = [];
    for (const originalIndex of order) {
      const script = `(window.__tc=window.__tc||[]).push(${JSON.stringify(rawChunks[originalIndex])});`;
      const hash = createHash('sha256').update(script).digest('hex').slice(0, 12);
      const file = `thalia-p${this.nextPackChunkIndex++}-${hash}.js`;
      assets.set(file, script);
      scriptTags.push(`<script${attributes} src="./${file}"></script>`);
    }

    const decoder = buildDecoderScript(target, order, MOD_ALPHABET, shuffled);
    scriptTags.push(`<script type="text/javascript">${decoder}</script>`);
    return scriptTags.join('\n');
  }
}

export async function splitHtmlAssets(htmlPath: string, options: SplitHtmlAssetsOptions = {}): Promise<void> {
  await new HtmlAssetSplitter(options).split(htmlPath);
}

function matchModDataTarget(source: string): ModDataTarget | undefined {
  for (const target of MOD_DATA_TARGETS) {
    if (new RegExp(`^\\s*window\\.${target}\\s*=`).test(source)) return target;
  }
  return undefined;
}

function shuffleString(input: string): string {
  const chars = [...input];
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

function shuffledIndices(count: number): number[] {
  const indices = Array.from({ length: count }, (_, i) => i);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  return indices;
}

function encodeText(text: string, alphabet: string, shuffled: string): string {
  const table = new Uint16Array(128);
  for (let i = 0; i < alphabet.length; i++) {
    table[alphabet.charCodeAt(i)] = shuffled.charCodeAt(i);
  }
  const blockSize = 4096;
  const buf = Array.from<string>({ length: blockSize });
  let out = '';
  for (let offset = 0; offset < text.length; offset += blockSize) {
    const limit = Math.min(blockSize, text.length - offset);
    for (let j = 0; j < limit; j++) {
      const code = text.charCodeAt(offset + j);
      const mapped = code < 128 ? table[code] : 0;
      buf[j] = mapped ? String.fromCharCode(mapped) : text.charAt(offset + j);
    }
    out += limit === blockSize ? buf.join('') : buf.slice(0, limit).join('');
  }
  return out;
}

function sliceChunks(text: string, chunkSize: number): string[] {
  if (text.length <= chunkSize) return [text];
  const chunks: string[] = [];
  for (let i = 0; i < text.length; i += chunkSize) {
    chunks.push(text.slice(i, i + chunkSize));
  }
  return chunks;
}

function buildDecoderScript(target: ModDataTarget, order: number[], alphabet: string, shuffled: string): string {
  return `(function(){var c=window.__tc||[];delete window.__tc;var o=${JSON.stringify(order)},a=${JSON.stringify(alphabet)},s=${JSON.stringify(shuffled)},m=new Array(128),i,j,k,r=new Array(o.length),d,n,u,b=new Array(4096),t="";for(i=0;i<s.length;i++)m[s.charCodeAt(i)]=a.charAt(i);for(i=0;i<o.length;i++){d=c[i]||"";n=d.length;u="";for(j=0;j<n;j+=4096){var l=Math.min(4096,n-j);for(k=0;k<l;k++){var x=d.charCodeAt(j+k);b[k]=x<128&&m[x]?m[x]:d.charAt(j+k);}u+=l===4096?b.join(""):b.slice(0,l).join("");}r[o[i]]=u;}t=r.join("");window[${JSON.stringify(target)}]=JSON.parse(t);})();`;
}

function assetFileName(name: string, extension: 'css' | 'js'): string {
  return `thalia-${name}.${extension}`;
}
