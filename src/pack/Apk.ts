import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import type { ThaliaConfig } from '../config';
import { logDone } from '../infra/Log';
import { artifactName } from '../release/Names';
import { readReleasePreset, type ReleasePreset } from '../release/Presets';
import type { Android } from './Apk/Android';
import { Cordova } from './Apk/Cordova';
import { applyTheme } from './Apk/Theme';
import { signApk } from './Signing';

export class Apk {
  public constructor(
    private readonly config: ThaliaConfig,
    private readonly android: Android
  ) {}

  public async build(preset?: ReleasePreset): Promise<void> {
    const { config, android } = this;
    const html = dirname(resolve(config.paths.output_html));
    const output = resolve(config.paths.output_apk_dir);
    const selected = preset ?? (await readReleasePreset(config.game.default_mod_list, config.paths.mod_list));
    if (!existsSync(html)) throw new Error(`Missing directory: ${html}`);
    const status = android.status();
    if (!status.canBuild) throw new Error(status.message);

    await mkdir(output, { recursive: true });
    await android.prepare();
    const cordova = new Cordova(config);
    await cordova.prepare(html);
    await applyTheme(cordova.android);
    const unsigned = await cordova.build(android.env());
    const apk = join(output, `${artifactName(config, selected.name)}.apk`);
    await signApk(android, unsigned, apk);
    logDone(`APK output: ${apk}`);
  }
}
