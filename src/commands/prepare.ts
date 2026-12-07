import { SetupManager } from '../build/Setup';
import { loadConfig } from '../config';
import { setupOptions } from './Options';

await new SetupManager(await loadConfig()).prepare(setupOptions(process.argv.slice(2)));
