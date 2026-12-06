import { buildRelease } from '../release/Release';
import { loadConfig } from '../config';
import { releaseOptions } from './Options';

const options = releaseOptions(process.argv.slice(2));
await buildRelease(await loadConfig(), options);
