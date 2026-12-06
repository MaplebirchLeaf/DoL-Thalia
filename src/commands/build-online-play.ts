import { loadConfig } from '../config';
import { buildOnlinePlay } from '../site/Online';

await buildOnlinePlay(await loadConfig());
