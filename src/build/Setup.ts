import type { ThaliaConfig } from '../config';
import { runStep } from '../infra/Steps';
import { syncModSources } from '../sources/Mods';
import { syncGitRepository } from '../sources/Vendor';
import { buildBuiltinMods } from './BuiltinMods';
import { buildModLoaderTools } from './ModLoader';
import { buildStory, type StoryOptions } from './Story';

export type SetupStep = 'sugarcube' | 'modloader' | 'mod-sources' | 'story-format' | 'modloader-tools' | 'builtin-mods';

export interface SetupOptions {
  steps?: SetupStep[];
  formats?: StoryOptions[];
}

export const DEFAULT_STEPS: SetupStep[] = ['sugarcube', 'modloader', 'mod-sources', 'story-format', 'modloader-tools', 'builtin-mods'];

export const VANILLA_STEPS: SetupStep[] = ['sugarcube', 'modloader', 'story-format', 'modloader-tools'];
export const LOCAL_STEPS: SetupStep[] = [...VANILLA_STEPS, 'builtin-mods'];

/** Coordinates upstream sync, story format compilation, and builtin mod preparation. */
export class SetupManager {
  public constructor(
    private readonly config: ThaliaConfig,
    private readonly step = runStep
  ) {}

  public async prepare(options: SetupOptions = {}): Promise<void> {
    const { config, step } = this;
    const selectedSteps = new Set<SetupStep>(options.steps ?? DEFAULT_STEPS);

    if (selectedSteps.has('sugarcube')) await step('Sync SugarCube', () => syncGitRepository(config.upstreams.sugarcube_vrelnir));
    if (selectedSteps.has('modloader')) await step('Sync ModLoader', () => syncGitRepository(config.upstreams.modloader));
    if (selectedSteps.has('mod-sources')) await step(`Sync ${config.game.version} mod sources`, () => syncModSources(config));
    if (selectedSteps.has('story-format')) {
      for (const format of options.formats ?? [{}]) await step(`Build ${format.i10nHook ? 'Chinese' : 'English'} Story Format`, () => buildStory(config, format));
    }
    if (selectedSteps.has('modloader-tools')) await step('Build ModLoader tools', () => buildModLoaderTools(config));
    if (selectedSteps.has('builtin-mods')) await step('Build bundled ModLoader mods', () => buildBuiltinMods(config));
  }
}

export async function prepare(config: ThaliaConfig, options: SetupOptions = {}, step = runStep): Promise<void> {
  await new SetupManager(config, step).prepare(options);
}
