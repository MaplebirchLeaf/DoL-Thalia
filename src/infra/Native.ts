import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { platform } from 'node:process';
import { run } from './Process';

const NATIVE_MANIFEST = resolve('src/native/Cargo.toml');
const NATIVE_LOCK = resolve('src/native/Cargo.lock');
const NATIVE_SOURCE = resolve('src/native/src/main.rs');
const NATIVE_TARGET_DIR = resolve('.cache/native-target');
const NATIVE_BIN = resolve(NATIVE_TARGET_DIR, 'release', platform === 'win32' ? 'thalia-native.exe' : 'thalia-native');

/** Manages optional Rust native binary acceleration with automatic fallback to JS. */
export class NativeAccelerator {
  private static resolved: Promise<string | undefined> | undefined;

  public static binary(): Promise<string | undefined> {
    if (!NativeAccelerator.resolved) {
      NativeAccelerator.resolved = ensureNativeBinary();
    }
    return NativeAccelerator.resolved;
  }

  public static async zipDirectory(sourceDir: string, outputZip: string, folderName: string, htmlName: string): Promise<boolean> {
    const bin = await NativeAccelerator.binary();
    if (!bin) return false;
    await run([bin, 'zip', sourceDir, outputZip, folderName, htmlName], { quiet: true });
    return true;
  }

  public static async modDigests(files: string[]): Promise<Array<{ hash: string; base64: string }> | undefined> {
    if (files.length === 0) return [];
    const bin = await NativeAccelerator.binary();
    if (!bin) return undefined;
    const result = Bun.spawnSync([bin, 'mod-digest', ...files], { stdout: 'pipe', stderr: 'pipe' });
    if (result.exitCode !== 0) return undefined;
    const lines = result.stdout
      .toString('utf8')
      .replace(/\r?\n$/, '')
      .split(/\r?\n/);
    if (lines.length !== files.length) return undefined;
    return lines.map(line => {
      const tab = line.indexOf('\t');
      return { hash: line.slice(0, tab), base64: line.slice(tab + 1) };
    });
  }
}

async function ensureNativeBinary(): Promise<string | undefined> {
  if (!existsSync(NATIVE_MANIFEST)) return undefined;
  if (existsSync(NATIVE_BIN)) {
    const builtAt = statSync(NATIVE_BIN).mtimeMs;
    if ([NATIVE_MANIFEST, NATIVE_LOCK, NATIVE_SOURCE].every(path => existsSync(path) && statSync(path).mtimeMs <= builtAt)) return NATIVE_BIN;
  }
  if (!Bun.which('cargo')) return undefined;
  try {
    await run(['cargo', 'build', '--release', '--locked', '--manifest-path', NATIVE_MANIFEST, '--target-dir', NATIVE_TARGET_DIR], { quiet: true });
    return existsSync(NATIVE_BIN) ? NATIVE_BIN : undefined;
  } catch {
    return undefined;
  }
}
