import { rm } from 'node:fs/promises';
import { Html } from '../build/Html';
import { prepare } from '../build/Setup';
import { splitHtmlAssets } from '../build/Html/Assets';
import type { ThaliaConfig } from '../config';
import { runTimedStep } from '../infra/Steps';
import { Game } from '../sources/Game';

const PLAY_ROOT = 'site/public/play';

/** Explicit game build; metadata synchronization never calls this entry point. */
export async function buildOnlinePlay(config: ThaliaConfig): Promise<void> {
  const sourceHtml = await runTimedStep(`Build ${config.game.version} vanilla source HTML`, () => new Game(config).html());
  await rm(PLAY_ROOT, { recursive: true, force: true });
  await prepare(config, { steps: ['sugarcube', 'modloader', 'modloader-tools', 'builtin-mods'] });
  for (const [language, i10nHook] of [
    ['en', false],
    ['chs', true]
  ] as const) {
    const siteConfig: ThaliaConfig = {
      ...config,
      paths: { ...config.paths, source_html: sourceHtml, output_html: `${PLAY_ROOT}/${language}/index.html` }
    };
    await prepare(siteConfig, { steps: ['story-format'], formats: [{ i10nHook, modloaderHook: true }] });
    await runTimedStep(`Build ${config.game.version} ${language} online play HTML`, () => new Html(siteConfig).build({ embedIndexDBMods: false, i10nHook, minify: false, modloader: true }));
    await splitHtmlAssets(siteConfig.paths.output_html);
  }
}
