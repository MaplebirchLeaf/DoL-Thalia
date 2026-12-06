import { existsSync } from 'node:fs';
import { chmod } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { platform } from 'node:process';
import type { ThaliaConfig } from '../../config';
import { downloadFile } from '../../infra/Download';
import { logInfo } from '../../infra/Log';
import { extractZipSafe } from '../../infra/Zip';

interface ApkBuildStatus {
  canBuild: boolean;
  message?: string;
}

export class Android {
  private readonly gradleHome: string;

  public constructor(private readonly settings: ThaliaConfig['apk']['toolchain']) {
    this.gradleHome = resolve('.cache/android-toolchain', `gradle-${settings.gradle}`);
  }

  public tool(tool: 'apksigner' | 'zipalign'): string {
    const suffix = platform === 'win32' ? (tool === 'apksigner' ? '.bat' : '.exe') : '';
    const name = `${tool}${suffix}`;
    const buildToolsDir = join(findAndroidSdk(), 'build-tools');
    return join(buildToolsDir, this.settings.build_tools, name);
  }

  public async prepare(): Promise<void> {
    const executable = join(this.gradleHome, 'bin', platform === 'win32' ? 'gradle.bat' : 'gradle');
    if (existsSync(executable)) return;

    const version = this.settings.gradle;
    const archive = resolve('.cache/android-toolchain/downloads', `gradle-${version}-bin.zip`);
    const downloadUrl = `https://services.gradle.org/distributions/gradle-${version}-bin.zip`;
    logInfo(`Downloading Gradle ${version}`);
    await downloadFile(downloadUrl, archive);

    await extractZipSafe(archive, '.cache/android-toolchain', 'Gradle distribution');
    if (platform !== 'win32') await chmod(executable, 0o755);
  }

  public status(): ApkBuildStatus {
    const javaMajor = detectJavaMajorVersion();
    if (javaMajor !== this.settings.java) {
      return {
        canBuild: false,
        message: `JDK ${this.settings.java} is required, found ${javaMajor ?? 'none'}. Set JAVA_HOME to a JDK ${this.settings.java} installation.`
      };
    }
    const sdkPath = findAndroidSdk();
    if (!existsSync(sdkPath)) {
      return {
        canBuild: false,
        message: `Android SDK not found: ${sdkPath}. Set ANDROID_HOME or ANDROID_SDK_ROOT.`
      };
    }
    const platformPackage = `platforms;android-${this.settings.sdk}`;
    if (!existsSync(join(sdkPath, 'platforms', `android-${this.settings.sdk}`))) return missingSdkPackage(platformPackage);
    const buildToolsPackage = `build-tools;${this.settings.build_tools}`;
    if (!existsSync(join(sdkPath, 'build-tools', this.settings.build_tools))) return missingSdkPackage(buildToolsPackage);
    return { canBuild: true };
  }

  public env(): Record<string, string | undefined> {
    const sdkPath = findAndroidSdk();
    const javaHome = javaHomePath();
    const pathAdditions = [join(sdkPath, 'cmdline-tools/latest/bin'), join(sdkPath, 'platform-tools'), join(this.gradleHome, 'bin'), join(javaHome ?? '', 'bin')].filter(path => existsSync(path));

    return {
      ANDROID_HOME: sdkPath,
      ANDROID_SDK_ROOT: sdkPath,
      GRADLE_USER_HOME: resolve('.cache/gradle-user-home'),
      JAVA_HOME: javaHome,
      PATH: prependPathEntries(pathAdditions),
      Path: prependPathEntries(pathAdditions)
    };
  }
}

function missingSdkPackage(packageName: string): ApkBuildStatus {
  return {
    canBuild: false,
    message: `Android SDK package not found: ${packageName}. Install it with sdkmanager "${packageName}".`
  };
}

function detectJavaMajorVersion(): number | undefined {
  const javaHome = javaHomePath();
  const java = javaHome ? join(javaHome, 'bin', platform === 'win32' ? 'java.exe' : 'java') : 'java';
  const result = Bun.spawnSync([java, '-version'], { stderr: 'pipe', stdout: 'pipe' });
  if (result.exitCode !== 0) return undefined;
  const output = `${result.stdout.toString()}${result.stderr.toString()}`;
  const version = output.match(/version "(?:1\.)?(\d+)/)?.[1];
  return version ? Number(version) : undefined;
}

function prependPathEntries(additions: string[]): string {
  const delimiter = platform === 'win32' ? ';' : ':';
  return `${additions.join(delimiter)}${delimiter}${Bun.env.PATH ?? Bun.env.Path ?? ''}`;
}

function findAndroidSdk(): string {
  if (Bun.env.ANDROID_HOME) return Bun.env.ANDROID_HOME;
  if (Bun.env.ANDROID_SDK_ROOT) return Bun.env.ANDROID_SDK_ROOT;
  if (platform === 'win32') return join(Bun.env.LOCALAPPDATA ?? homedir(), 'Android/Sdk');
  if (platform === 'darwin') return join(homedir(), 'Library/Android/sdk');
  return join(homedir(), 'Android/Sdk');
}

export function javaHomePath(): string | undefined {
  if (Bun.env.JAVA_HOME) return Bun.env.JAVA_HOME;
  const androidStudioJbr = 'C:\\Program Files\\Android\\Android Studio\\jbr';
  return existsSync(androidStudioJbr) ? androidStudioJbr : undefined;
}
