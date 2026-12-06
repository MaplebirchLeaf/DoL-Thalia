import { readFile } from 'node:fs/promises';
import { createSaveCodec } from '../runtime/save/Codec';

export const saveScriptPath = 'src/save.js';
export const lzScriptPath = 'src/vendor/lz-string.min.js';

export async function patchSaveScript(source: string): Promise<string> {
  const wasm = (await readFile(new URL('../runtime/save/Codec.wasm', import.meta.url))).toString('base64');
  const factory = `const thaliaSaveCodec = (${createSaveCodec.toString()})(LZString, ${JSON.stringify(wasm)});`;
  const withCodec = replace(source, 'function serialize(metadata) {', `${factory}\n\n\tfunction serialize(metadata) {`);
  const withEncoder = replace(withCodec, 'LZString.compressToBase64(JSON.stringify(_marshal(', 'thaliaSaveCodec.encode(JSON.stringify(_marshal(', 2);
  return replace(
    withEncoder,
    [
      'const jsonstring = LZString.decompressFromBase64(base64Str);',
      '\t\t\tconst offset = LZString.compressToBase64(jsonstring).length;',
      '\t\t\tconst metadata = JSON.parse(LZString.decompressFromBase64(base64Str.slice(offset)));'
    ].join('\n'),
    'const { json: jsonstring, offset, metadata } = thaliaSaveCodec.decode(base64Str, Story.domId);'
  );
}

export function patchLzScript(source: string): string {
  const withPosition = replace(source, 'decompressFromBase64:function(e){', 'decompressFromBase64:function(e,thaliaPosition){');
  const withForwardedPosition = replace(
    withPosition,
    'return LZString.decompress(t)},compressToUTF16',
    'return LZString.decompress(t,thaliaPosition&&thaliaPosition.length===e.length?thaliaPosition:void 0)},compressToUTF16'
  );
  const withParameter = replace(withForwardedPosition, 'decompress:function(e){', 'decompress:function(e,thaliaPosition){');
  return replace(withParameter, 'case 2:return u}', 'case 2:if(thaliaPosition)thaliaPosition.words=m.index;return u}');
}

function replace(source: string, before: string, after: string, count = 1): string {
  if (source.split(before).length !== count + 1) throw new Error(`SugarCube save hook changed: ${before.split('\n')[0]}`);
  return source.replaceAll(before, () => after);
}
