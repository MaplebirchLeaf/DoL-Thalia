import type { ThaliaConfig } from '../core/config';
import { parseReleaseVersion } from '../release/utils';

export function withGameVersion(config: ThaliaConfig, version: string): ThaliaConfig {
  const releaseVersion = parseReleaseVersion(version);
  return {
    ...config,
    game: {
      ...config.game,
      release_date: releaseVersion.releaseDate,
      version: releaseVersion.gameVersion
    }
  };
}
