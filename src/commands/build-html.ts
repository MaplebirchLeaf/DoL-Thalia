import { Html } from '../build/Html';
import { loadConfig } from '../config';
import { SetupManager } from '../build/Setup';
import { readReleasePreset } from '../release/Presets';
import { withGameVersion } from '../sources/Game';
import { syncModSources } from '../sources/Mods';
import { LOCALIZATION_MOD } from '../localization/ModI18N';
import { htmlOptions } from './Options';

const args = process.argv.slice(2);
const config = await loadConfig();

const options = htmlOptions(args);
const buildConfig = options.version ? withGameVersion(config, options.version) : config;
const preset = await readReleasePreset(options.preset ?? buildConfig.game.default_mod_list, buildConfig.paths.mod_list);
options.html.releasePreset = preset;

if (options.prepare !== 'skip') {
  options.prepare.formats = [
    {
      modloaderHook: options.html.modloader !== false,
      i10nHook: options.html.modloader !== false && options.html.embedIndexDBMods !== false && preset.mods.includes(LOCALIZATION_MOD)
    }
  ];
  await new SetupManager(buildConfig).prepare(options.prepare);
  if (options.html.modloader !== false && options.html.embedIndexDBMods !== false && !options.prepareExplicit) await syncModSources(buildConfig, preset.mods);
}

await new Html(buildConfig).build(options.html);
