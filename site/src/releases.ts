import type { SiteVersion } from './types';
import { buildReleaseAssetUrl, parseStoredReleaseVersion } from '../../src/release/Protocol';

const REPOSITORY = 'MaplebirchLeaf/DoL-Thalia';

export function releaseTag(version: SiteVersion): string {
  return parseStoredReleaseVersion(version).tag;
}

export function releaseAssetUrl(version: SiteVersion, presetName: string, extension: 'apk' | 'zip'): string {
  return buildReleaseAssetUrl(REPOSITORY, version, presetName, extension);
}
