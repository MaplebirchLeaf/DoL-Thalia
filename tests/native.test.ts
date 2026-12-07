import { describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NativeAccelerator } from '../src/infra/Native';

describe('NativeAccelerator', () => {
  test('computes mod digests matching Node crypto', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'thalia-native-test-'));
    try {
      const filePath = join(dir, 'sample.bin');
      const content = Buffer.from('DoL-Thalia native digest test');
      await writeFile(filePath, content);

      const digests = await NativeAccelerator.modDigests([filePath]);
      if (digests) {
        expect(digests).toEqual([
          {
            hash: createHash('sha256').update(content).digest('hex'),
            base64: content.toString('base64')
          }
        ]);
      }

      const srcDir = join(dir, 'src');
      await mkdir(srcDir);
      await writeFile(join(srcDir, 'index.html'), '<html>ok</html>');
      const outZip = join(dir, 'out.zip');
      const zipped = await NativeAccelerator.zipDirectory(srcDir, outZip, 'pkg', 'pkg.html');
      if (zipped) {
        expect(await Bun.file(outZip).exists()).toBe(true);
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 60_000);
});
