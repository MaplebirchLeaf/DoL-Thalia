interface Position {
  length: number;
  words?: number;
}

interface LzString {
  compressToBase64(value: string | null): string;
  decompressFromBase64(value: string, position?: Position): string | null;
}

interface Encoder {
  memory: WebAssembly.Memory;
  prepare: (length: number) => number;
  compress: () => number;
  output: () => number;
}

// SugarCube's build embeds this factory as source, so its dependencies are explicit.
export function createSaveCodec(lz: LzString, wasmBase64: string) {
  let attempted = false;
  let encodeWasm: ((value: string) => string) | undefined;

  function prepareEncoder() {
    if (attempted || typeof WebAssembly !== 'object') return;
    attempted = true;
    Promise.resolve()
      .then(() => WebAssembly.instantiate(Uint8Array.from(atob(wasmBase64), char => char.charCodeAt(0))))
      .then(({ instance }) => {
        const encoder = instance.exports as unknown as Encoder;
        const decoder = new TextDecoder();
        encodeWasm = value => {
          const address = encoder.prepare(value.length);
          const input = new Uint16Array(encoder.memory.buffer, address, value.length);
          for (let index = 0; index < value.length; index++) input[index] = value.charCodeAt(index);
          const length = encoder.compress();
          return decoder.decode(new Uint8Array(encoder.memory.buffer, encoder.output(), length));
        };
      })
      .catch(() => {});
  }

  function encode(value: string) {
    // LZString 1.3.3 uses an object dictionary with special handling for this key.
    if (typeof value === 'string' && value.length >= 32 * 1024 && !value.includes('__proto__')) {
      if (encodeWasm) {
        try {
          return encodeWasm(value);
        } catch {
          encodeWasm = undefined;
        }
      }
      prepareEncoder();
    }
    return lz.compressToBase64(value);
  }

  function decode(value: string, storyId: string) {
    const position: Position = { length: value?.length };
    const json = lz.decompressFromBase64(value, position);
    // The legacy stream packs big-endian 16-bit words into padded Base64.
    const offset = Math.ceil(((position.words ?? 0) * 2) / 3) * 4;
    if (offset > 0 && offset < position.length && position.length - offset <= (storyId.length + 32) * 8) {
      try {
        const metadata = JSON.parse(lz.decompressFromBase64(value.slice(offset)) as string);
        if (metadata?.[storyId] === offset) return { json, offset, metadata };
      } catch {
        // Let the legacy path handle saves whose footer cannot be verified.
      }
    }

    const legacyOffset = lz.compressToBase64(json).length;
    return {
      json,
      offset: legacyOffset,
      metadata: JSON.parse(lz.decompressFromBase64(value.slice(legacyOffset)) as string)
    };
  }

  return { encode, decode };
}
