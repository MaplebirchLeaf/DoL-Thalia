import { ReleasePipeline } from '../release/Release';
import { loadConfig } from '../config';
import { releaseOptions } from './Options';

const options = releaseOptions(process.argv.slice(2));
if (options.skipModSources) throw new Error('build:ready requires source synchronization');
await new ReleasePipeline(await loadConfig()).run({
  ...options,
  presets: options.presets?.length ? options.presets : ['chs-goose-f-mysterious'],
  targets: options.targets?.length ? options.targets : ['zip']
});
