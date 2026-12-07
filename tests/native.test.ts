import { describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { NativeAccelerator } from '../src/infra/Native';

describe('NativeAccelerator', () => {
  test('computes mod digests matching Node crypto', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'thalia-native-test-'));
    try {
      const filePath = join(dir, 'sample.bin');
      const emptyPath = join(dir, 'empty.bin');
      const content = Buffer.from('DoL-Thalia native digest test');
      await writeFile(filePath, content);
      await writeFile(emptyPath, '');

      const digests = await NativeAccelerator.modDigests([filePath, emptyPath]);
      if (digests) {
        expect(digests).toEqual([
          {
            hash: createHash('sha256').update(content).digest('hex'),
            base64: content.toString('base64')
          },
          {
            hash: createHash('sha256').digest('hex'),
            base64: ''
          }
        ]);
      }

      const srcDir = join(dir, 'src');
      await mkdir(srcDir);
      await writeFile(join(srcDir, 'index.html'), '<html>ok</html>');
      await writeFile(join(srcDir, '帽子.png'), 'image');
      const outZip = join(dir, 'out.zip');
      const zipped = await NativeAccelerator.zipDirectory(srcDir, outZip, 'pkg', 'pkg.html');
      if (zipped) {
        const files = unzipSync(await readFile(outZip));
        expect(strFromU8(files['pkg/pkg.html'])).toBe('<html>ok</html>');
        expect(strFromU8(files['pkg/帽子.png'])).toBe('image');
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 60_000);
});
