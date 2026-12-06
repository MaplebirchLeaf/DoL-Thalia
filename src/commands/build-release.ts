import { buildRelease } from '../builders/release';
import { loadConfig } from '../core/config';
import { parseReleaseOptions } from './release-options';

const options = parseReleaseOptions(process.argv.slice(2));
await buildRelease(await loadConfig(), options);
