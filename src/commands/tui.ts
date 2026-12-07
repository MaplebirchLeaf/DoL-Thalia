import { loadConfig } from '../config';
import { BuildConsole } from '../tui/BuildConsole';

await new BuildConsole(await loadConfig()).start();
