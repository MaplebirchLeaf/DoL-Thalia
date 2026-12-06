import { prepare } from '../build/Setup';
import { loadConfig } from '../config';
import { setupOptions } from './Options';

await prepare(await loadConfig(), setupOptions(process.argv.slice(2)));
