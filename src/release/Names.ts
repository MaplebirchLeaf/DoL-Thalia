import type { ThaliaConfig } from '../config';
import { buildReleaseAssetName, parseReleaseVersion } from './Protocol';

export function artifactName(config: ThaliaConfig, preset: string): string {
  return buildReleaseAssetName(config.project.name, config.game.version, preset, releaseDate(config.game.release_date ?? config.game.version));
}

function releaseDate(value?: string): string | undefined {
  const envDate = Bun.env.THALIA_RELEASE_DATE?.trim();
  if (envDate) return envDate;
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  if (/^\d{4}(?:\d{4})?$/.test(trimmed)) return trimmed;
  return parseReleaseVersion(trimmed).releaseDate;
}
