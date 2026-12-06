import type { HtmlOptions } from '../build/Html';
import { DEFAULT_STEPS, LOCAL_STEPS, VANILLA_STEPS, type SetupOptions, type SetupStep } from '../build/Setup';
import type { StoryOptions } from '../build/Story';
import type { BuildReleaseOptions, ReleaseTarget } from '../release/Release';
import { readListOption, readOption } from './Args';

export interface HtmlCommand {
  html: HtmlOptions;
  prepare: SetupOptions | 'skip';
  prepareExplicit: boolean;
  preset?: string;
  version?: string;
}

export function htmlOptions(args: string[]): HtmlCommand {
  let prepare = htmlSetup(args);
  const prepareExplicit = args.some(arg => arg.startsWith('--prepare='));
  const html: HtmlOptions = { splitAssets: true };
  if (args.some(arg => arg === '--game' || arg.startsWith('--game='))) throw new Error('--game is no longer supported');
  const preset = readOption(args, ['--preset=', '--config=']);
  const version = readOption(args, ['--version=']);
  if (args.includes('--fast')) html.minify = false;
  if (args.includes('--no-input-mods')) html.embedIndexDBMods = false;

  if (prepare !== 'skip' && !prepare.steps) prepare = { ...prepare, steps: LOCAL_STEPS };

  if (args.includes('--pure') || args.includes('--vanilla')) {
    html.embedIndexDBMods = false;
    html.modloader = false;
    if (prepare !== 'skip') {
      prepare = {
        steps: VANILLA_STEPS,
        formats: [{ i10nHook: false, modloaderHook: false }]
      };
    }
  }

  return { html, prepare, prepareExplicit, preset, version };
}

const STEP_ALIASES: Record<string, SetupStep> = {
  sugarcube: 'sugarcube',
  'sync-sugarcube': 'sugarcube',
  modloader: 'modloader',
  'sync-modloader': 'modloader',
  mods: 'mod-sources',
  'mod-sources': 'mod-sources',
  'sync-mods': 'mod-sources',
  story: 'story-format',
  'story-format': 'story-format',
  'build-story-format': 'story-format',
  tools: 'modloader-tools',
  'modloader-tools': 'modloader-tools',
  'build-modloader-tools': 'modloader-tools',
  builtin: 'builtin-mods',
  'builtin-mods': 'builtin-mods',
  'build-builtin-mods': 'builtin-mods'
};

export function setupOptions(args: string[]): SetupOptions {
  const steps: SetupStep[] = [];
  const storyFormat: StoryOptions = {};

  for (const arg of args) {
    if (arg === 'all') return { formats: [storyFormat] };
    if (arg === 'pure' || arg === 'vanilla') {
      return {
        steps: VANILLA_STEPS,
        formats: [{ i10nHook: false, modloaderHook: false }]
      };
    }

    const step = STEP_ALIASES[arg];
    if (step) {
      steps.push(step);
      continue;
    }

    switch (arg) {
      case '--no-modloader':
        storyFormat.modloaderHook = false;
        break;
      case '--no-i10n':
        storyFormat.i10nHook = false;
        break;
      case '--modloader-only':
        storyFormat.modloaderHook = true;
        storyFormat.i10nHook = false;
        break;
      case '--i10n-only':
        storyFormat.modloaderHook = false;
        storyFormat.i10nHook = true;
        break;
      case '--plain':
        storyFormat.modloaderHook = false;
        storyFormat.i10nHook = false;
        break;
      default:
        throw new Error(`Unknown prepare argument: ${arg}`);
    }
  }

  return {
    steps: steps.length > 0 ? [...new Set(steps)] : undefined,
    formats: [storyFormat]
  };
}

const RELEASE_TARGETS: ReleaseTarget[] = ['html', 'zip', 'apk'];

export function releaseOptions(args: string[]): BuildReleaseOptions {
  if (args.some(arg => arg === '--game' || arg.startsWith('--game='))) throw new Error('--game is no longer supported');
  const versions = readListOption(args, ['--version=', '--versions=']);
  const presets = readListOption(args, ['--preset=', '--presets=', '--config=', '--configs=']);
  const targets = [
    ...readListOption(args, ['--target=', '--targets=']),
    ...(args.includes('--html') ? ['html'] : []),
    ...(args.includes('--zip') ? ['zip'] : []),
    ...(args.includes('--apk') ? ['apk'] : [])
  ];

  for (const target of targets) {
    if (!RELEASE_TARGETS.includes(target as ReleaseTarget)) throw new Error(`Unknown release target: ${target}. Available targets: ${RELEASE_TARGETS.join(', ')}`);
  }

  return {
    fast: args.includes('--fast'),
    presets,
    skipModSources: args.includes('--skip-mod-sources'),
    skipPrepare: args.includes('--skip-prepare'),
    targets: targets as ReleaseTarget[],
    versions
  };
}

function htmlSetup(args: string[]): SetupOptions | 'skip' {
  if (args.includes('--skip-prepare')) return 'skip';

  const prepareArg = args.find(arg => arg.startsWith('--prepare='));
  if (!prepareArg) return {};

  const stepsValue = prepareArg.slice('--prepare='.length);
  if (stepsValue === '') return {};

  const steps = stepsValue
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);

  for (const step of steps) if (!DEFAULT_STEPS.includes(step as SetupStep)) throw new Error(`Unknown prepare step: ${step}. Available steps: ${DEFAULT_STEPS.join(', ')}`);

  return { steps: steps as SetupStep[] };
}
