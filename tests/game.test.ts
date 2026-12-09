import { expect, spyOn, test } from 'bun:test';
import { dirname, join, resolve } from 'node:path';
import { loadConfig } from '../src/config';
import { Game, withGameVersion } from '../src/sources/Game';

test('uses the tagged source when the official download page refuses the connection', async () => {
  const config = withGameVersion(await loadConfig(), '99.99.99.99');
  const game = new Game(config);
  const sourceHtml = resolve('fixtures', 'tagged-game.html');
  const compile = spyOn(game, 'html').mockResolvedValue(sourceHtml);
  const fetchPage = spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('Connection refused'));
  try {
    expect(await game.input('unused')).toEqual({ sourceHtml, imagesDir: join(dirname(sourceHtml), 'img') });
    expect(fetchPage).toHaveBeenCalledTimes(1);
    expect(compile).toHaveBeenCalledTimes(1);
  } finally {
    fetchPage.mockRestore();
    compile.mockRestore();
  }
});
