import { rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import type { ThaliaConfig } from '../config';
import { formatSeconds, logDone, logWarn } from '../infra/Log';
import { runTimedStep } from '../infra/Steps';
import { readReleasePresets, selectReleasePresets, type ReleasePreset } from './Presets';
import { withGameVersion } from '../sources/Game';
import { syncModSources } from '../sources/Mods';
import { LOCALIZATION_MOD } from '../localization/ModI18N';
import { Html } from '../build/Html';
import { Apk } from '../pack/Apk';
import { Android } from '../pack/Apk/Android';
import { ZipPacker } from '../pack/Zip';
import { LOCAL_STEPS, SetupManager } from '../build/Setup';

export type ReleaseTarget = 'html' | 'zip' | 'apk';

export interface BuildReleaseOptions {
  fast?: boolean;
  presets?: string[];
  skipModSources?: boolean;
  skipPrepare?: boolean;
  targets?: ReleaseTarget[];
  versions?: string[];
}

const ALL_RELEASE_TARGETS: ReleaseTarget[] = ['html', 'zip', 'apk'];

/** Orchestrates multi-version, multi-preset release builds across HTML, ZIP, and APK targets. */
export class ReleasePipeline {
  public constructor(private readonly config: ThaliaConfig) {}

  public async run(options: BuildReleaseOptions = {}): Promise<void> {
    const { config } = this;
    const startedAt = Date.now();
    const versions = options.versions?.length ? options.versions : [config.game.version];
    const presets = await readBuildPresets(config.game.default_mod_list, options.presets, config.paths.mod_list);
    const targets = new Set<ReleaseTarget>(options.targets?.length ? options.targets : ALL_RELEASE_TARGETS);
    const needsHtml = targets.has('html') || targets.has('zip') || targets.has('apk');
    const android = targets.has('apk') ? new Android(config.apk.toolchain) : undefined;
    const apkStatus = android?.status();
    if (options.targets?.includes('apk') && !apkStatus?.canBuild) throw new Error(apkStatus?.message);

    // Shared toolchain work is done once; version/preset work happens inside the nested loop below.
    if (!isCI() && shouldCleanFullRelease(options)) await runTimedStep('Clean local release outputs', () => cleanReleaseOutputs(config));
    if (!options.skipPrepare) {
      const languages = [...new Set(presets.map(preset => preset.mods.includes(LOCALIZATION_MOD)))];
      await new SetupManager(config, runTimedStep).prepare({
        steps: LOCAL_STEPS,
        formats: languages.map(i10nHook => ({ i10nHook }))
      });
    }

    for (const version of versions) {
      const versionConfig = withGameVersion(config, version);
      for (const preset of presets) {
        // Mod source sync is preset-aware so optional packs are downloaded only when needed.
        if (!options.skipModSources) await runTimedStep(`Sync ${version} ${preset.name} mod sources`, () => syncModSources(versionConfig, preset.mods));
        if (needsHtml) await runTimedStep(`Build ${version} ${preset.name} HTML`, () => new Html(versionConfig).build({ minify: !options.fast, releasePreset: preset, splitAssets: true }));
        if (targets.has('zip')) await runTimedStep(`Build ${version} ${preset.name} ZIP`, () => new ZipPacker(versionConfig).build(preset));
        if (android && apkStatus?.canBuild) {
          await runTimedStep(`Build ${version} ${preset.name} APK`, () => new Apk(versionConfig, android).build(preset));
        } else if (apkStatus) {
          logWarn(`Skip ${version} ${preset.name} APK: ${apkStatus.message}`);
        }
      }
    }

    logDone(`All done in ${formatSeconds(startedAt)}`);
  }
}

export async function buildRelease(config: ThaliaConfig, options: BuildReleaseOptions = {}): Promise<void> {
  await new ReleasePipeline(config).run(options);
}

async function readBuildPresets(defaultPresetName: string, selectedPresetNames?: string[], path?: string): Promise<ReleasePreset[]> {
  const presets = await readReleasePresets(path);
  if (selectedPresetNames?.length) return selectReleasePresets(presets, selectedPresetNames);
  return [...presets.filter(preset => preset.name !== defaultPresetName), ...selectReleasePresets(presets, [defaultPresetName])];
}

function shouldCleanFullRelease(options: BuildReleaseOptions): boolean {
  return !options.versions?.length && !options.presets?.length && !options.targets?.length;
}

async function cleanReleaseOutputs(config: ThaliaConfig): Promise<void> {
  await rm(dirname(resolve(config.paths.output_zip)), { recursive: true, force: true });
  await rm(resolve(config.paths.output_apk_dir), { recursive: true, force: true });
}

function isCI(): boolean {
  return Bun.env.CI === 'true' || Bun.env.GITHUB_ACTIONS === 'true';
}
