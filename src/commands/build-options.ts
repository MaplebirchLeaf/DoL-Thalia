import type { BuildHtmlOptions } from '../builders/html';
import { LOCAL_PREPARE_STEPS, parseSimplePrepareOptions, VANILLA_PREPARE_STEPS, type PrepareLocalBuildOptions } from '../builders/prepare';
import { readOption } from '../core/args';

export interface BuildHtmlCommandOptions {
  html: BuildHtmlOptions;
  prepare: PrepareLocalBuildOptions | 'skip';
  prepareExplicit: boolean;
  preset?: string;
  version?: string;
}

export function parseBuildHtmlCommandOptions(args: string[]): BuildHtmlCommandOptions {
  let prepare = parseSimplePrepareOptions(args);
  const prepareExplicit = args.some(arg => arg.startsWith('--prepare='));
  const html: BuildHtmlOptions = { splitAssets: true };
  if (args.some(arg => arg === '--game' || arg.startsWith('--game='))) throw new Error('--game is no longer supported');
  const preset = readOption(args, ['--preset=', '--config=']);
  const version = readOption(args, ['--version=']);
  if (args.includes('--fast')) html.minify = false;
  if (args.includes('--no-input-mods')) html.embedIndexDBMods = false;

  if (prepare !== 'skip' && !prepare.steps) prepare = { ...prepare, steps: LOCAL_PREPARE_STEPS };

  if (args.includes('--pure') || args.includes('--vanilla')) {
    html.embedIndexDBMods = false;
    html.modloader = false;
    if (prepare !== 'skip') {
      prepare = {
        steps: VANILLA_PREPARE_STEPS,
        storyFormat: {
          i10nHook: false,
          modloaderHook: false
        }
      };
    }
  }

  return { html, prepare, prepareExplicit, preset, version };
}
