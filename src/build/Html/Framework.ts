import { basename } from 'node:path';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

const FRAMEWORK_ARCHIVE = 'maplebirch-0.5.13.8-v5.6.6.mod.zip';
const FRAMEWORK_SCRIPT = 'dist/inject_early.js';
const EAGER_TIME_PROPERTIES =
  'for(let e in Time)"function"!=typeof Reflect.get(Time,e)&&(e in t||Object.defineProperty(t,e,{get:()=>Reflect.get(Time,e),configurable:!0}));return t}buildEnhancedDateProto()';

export function patchFramework(archive: Uint8Array, path: string): Uint8Array {
  if (basename(path) !== FRAMEWORK_ARCHIVE) return archive;
  const files = unzipSync(archive);
  const script = files[FRAMEWORK_SCRIPT];
  if (!script) throw new Error(`Missing ${FRAMEWORK_SCRIPT} in ${FRAMEWORK_ARCHIVE}`);
  const source = strFromU8(script);
  if (source.split(EAGER_TIME_PROPERTIES).length !== 2) throw new Error(`Schedule code changed in ${FRAMEWORK_ARCHIVE}`);

  const replacement = `(${addTimeProperties.toString()})(t,()=>Time);return t}buildEnhancedDateProto()`;
  files[FRAMEWORK_SCRIPT] = strToU8(source.replace(EAGER_TIME_PROPERTIES, () => replacement));
  return zipSync(files, { mtime: new Date(1980, 0, 1) });
}

function addTimeProperties(date: object, getTime: () => object): void {
  const time = getTime();
  for (const key in time) {
    if (key in date) continue;
    let owner: object | null = time;
    while (owner) {
      const property = Object.getOwnPropertyDescriptor(owner, key);
      if (property) {
        // Enumerating the clock must not run its calendar getters.
        if (typeof property.value !== 'function') Object.defineProperty(date, key, { get: () => Reflect.get(getTime(), key), configurable: true });
        break;
      }
      owner = Object.getPrototypeOf(owner);
    }
  }
}
