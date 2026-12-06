import { buildRelease } from '../builders/release';
import { loadConfig } from '../core/config';
import { parseReleaseOptions } from './release-options';

const options = parseReleaseOptions(process.argv.slice(2));
if (options.skipModSources) throw new Error('build:ready requires source synchronization');
await buildRelease(await loadConfig(), {
  ...options,
  presets: options.presets?.length ? options.presets : ['chs-goose-f-mysterious'],
  targets: options.targets?.length ? options.targets : ['zip']
});
