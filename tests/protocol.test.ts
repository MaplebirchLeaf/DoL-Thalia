import { describe, expect, test } from 'bun:test';
import { buildReleaseAssetName, parseReleaseTag } from '../src/release/Protocol';

describe('release protocol', () => {
  test('parses release tags with optional date suffix', () => {
    expect(parseReleaseTag('v0.5.13.8-20261207')).toEqual({
      tag: 'v0.5.13.8-20261207',
      storedVersion: '0.5.13.8-20261207',
      gameVersion: '0.5.13.8',
      releaseDate: '20261207'
    });
    expect(parseReleaseTag('v0.5.13.8')).toEqual({
      tag: 'v0.5.13.8',
      storedVersion: '0.5.13.8',
      gameVersion: '0.5.13.8',
      releaseDate: undefined
    });
    expect(() => parseReleaseTag('0.5.13.8')).toThrow();
  });

  test('builds sanitized release asset names', () => {
    expect(buildReleaseAssetName('DoL-Thalia', '0.5.13.8', 'goose-f-mysterious', '20261207')).toBe('DoL-Thalia-0.5.13.8-goose-f-mysterious-20261207');
  });
});
