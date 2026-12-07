import { describe, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { HtmlAssetSplitter } from '../src/build/Html/Assets';

describe('HtmlAssetSplitter', () => {
  test('splits and decodes chunked mod data scripts round-trip', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'thalia-assets-test-'));
    try {
      const bundled = ['UEsDBAoAAAA=', 'SGVsbG9Xb3JsZA=='];
      const indexedDb = [{ builtin: true, dataParts: ['YWJjZA=='], hash: 'deadbeef', name: '测试模组' }];
      const htmlPath = join(dir, 'index.html');
      const originalHtml = [
        '<!DOCTYPE html><html><head>',
        `<script type="text/javascript">window.modDataValueZipList = ${JSON.stringify(bundled)};</script>`,
        `<script type="text/javascript">window.modDataValueZipListIndexDB = ${JSON.stringify(indexedDb)};</script>`,
        '</head><body></body></html>'
      ].join('\n');
      await writeFile(htmlPath, originalHtml, 'utf8');

      await new HtmlAssetSplitter().split(htmlPath);
      const splitHtml = await readFile(htmlPath, 'utf8');

      expect(splitHtml).not.toContain('UEsDBAoAAAA=');
      expect(splitHtml).not.toContain('测试模组');
      expect(existsSync(join(dir, 'thalia-p0.js'))).toBe(true);
      expect(existsSync(join(dir, 'thalia-p1.js'))).toBe(true);

      // Simulate browser execution of generated script tags and inline decoders.
      const win: Record<string, unknown> = {};
      const scriptMatches = [...splitHtml.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
      for (const match of scriptMatches) {
        const attrs = match[1];
        const body = match[2];
        const src = attrs.match(/src=["']\.\/([^"']+)["']/)?.[1];
        const code = src ? await readFile(join(dir, src), 'utf8') : body;
        const fn = new Function('window', code);
        fn(win);
      }

      expect(win.modDataValueZipList).toEqual(bundled);
      expect(win.modDataValueZipListIndexDB).toEqual(indexedDb);
      expect(win.__tc).toBeUndefined();

      // Second pass must be idempotent.
      await new HtmlAssetSplitter().split(htmlPath);
      expect(await readFile(htmlPath, 'utf8')).toBe(splitHtml);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
