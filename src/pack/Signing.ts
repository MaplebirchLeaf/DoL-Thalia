import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { platform } from 'node:process';
import { run } from '../infra/Process';
import { javaHomePath, type Android } from './Apk/Android';

export const APK_KEYSTORE = 'input/signing/DoL-Thalia.keystore';
const APK_KEY_ALIAS = 'dol-thalia';
const APK_KEY_PASSWORD = 'android';

export interface RestoredSigningKeystore {
  encodingLayers: 1 | 2;
  certificateSha256: string;
}

function decodeBase64(encoded: string): Buffer {
  const compact = encoded.replace(/[ \t\r\n]/g, '');
  if (!compact || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(compact)) throw new Error('APK signing secret is not valid Base64.');
  const bytes = Buffer.from(compact, 'base64');
  if (!bytes.length || bytes.toString('base64') !== compact) throw new Error('APK signing secret is not canonical Base64.');
  return bytes;
}

async function signingCertificate(path: string): Promise<string | undefined> {
  const keytool = Bun.env.JAVA_HOME ? join(Bun.env.JAVA_HOME, 'bin', process.platform === 'win32' ? 'keytool.exe' : 'keytool') : 'keytool';
  const child = Bun.spawn([keytool, '-J-Duser.language=en', '-J-Duser.country=US', '-list', '-v', '-keystore', path, '-storepass', APK_KEY_PASSWORD, '-alias', APK_KEY_ALIAS], {
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
    env: { ...Bun.env, THALIA_KEYSTORE_BASE64: undefined }
  });
  const [output] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()]);
  if ((await child.exited) !== 0 || !/Entry type: PrivateKeyEntry/.test(output)) return undefined;
  const fingerprint = output
    .match(/^\s*SHA256:\s*([0-9A-F:]+)\s*$/m)?.[1]
    ?.replaceAll(':', '')
    .toLowerCase();
  if (!fingerprint || !/^[0-9a-f]{64}$/.test(fingerprint)) return undefined;
  // Listing verifies the store password; creating a CSR also verifies access to the private key.
  const request = Bun.spawn([keytool, '-certreq', '-keystore', path, '-storepass', APK_KEY_PASSWORD, '-keypass', APK_KEY_PASSWORD, '-alias', APK_KEY_ALIAS], {
    stdin: 'ignore',
    stdout: 'ignore',
    stderr: 'ignore',
    env: { ...Bun.env, THALIA_KEYSTORE_BASE64: undefined }
  });
  return (await request.exited) === 0 ? fingerprint : undefined;
}

export async function restoreSigningKeystore(encoded: string, destination: string): Promise<RestoredSigningKeystore> {
  let bytes = decodeBase64(encoded);
  const temporaryRoot = await mkdtemp(join(tmpdir(), 'thalia-signing-'));
  const candidate = join(temporaryRoot, 'candidate.keystore');
  let staged: string | undefined;
  try {
    for (const encodingLayers of [1, 2] as const) {
      await writeFile(candidate, bytes, { mode: 0o600 });
      const certificateSha256 = await signingCertificate(candidate);
      if (certificateSha256) {
        await mkdir(dirname(destination), { recursive: true });
        staged = join(dirname(destination), `.thalia-keystore-${randomUUID()}.tmp`);
        await writeFile(staged, bytes, { flag: 'wx', mode: 0o600 });
        await rename(staged, destination);
        return { encodingLayers, certificateSha256 };
      }
      if (encodingLayers === 1) {
        try {
          bytes = decodeBase64(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
        } catch {
          break;
        }
      }
    }
    throw new Error('APK signing secret must contain a readable private key matching the configured signing credentials, wrapped in one or two Base64 layers.');
  } finally {
    if (staged) await rm(staged, { force: true });
    await rm(temporaryRoot, { recursive: true, force: true });
  }
}

/** Aligns and signs Android APK packages using the configured keystore. */
export class ApkSigner {
  public constructor(private readonly android: Android) {}

  public async sign(unsignedApk: string, outputApk: string): Promise<void> {
    const { android } = this;
    const keystore = resolve(APK_KEYSTORE);
    await ensureApkKeystore(keystore);
    const alignedApk = join(dirname(outputApk), `DoL-Thalia.aligned.apk`);
    await run([android.tool('zipalign'), '-f', '-p', '4', unsignedApk, alignedApk], { quiet: true });
    await run(
      [
        android.tool('apksigner'),
        'sign',
        '--ks',
        keystore,
        '--ks-pass',
        `pass:${APK_KEY_PASSWORD}`,
        '--key-pass',
        `pass:${APK_KEY_PASSWORD}`,
        '--ks-key-alias',
        APK_KEY_ALIAS,
        '--out',
        outputApk,
        alignedApk
      ],
      { quiet: true }
    );
    await run([android.tool('apksigner'), 'verify', '--verbose', outputApk], { quiet: true });
    await run([android.tool('zipalign'), '-c', '-p', '4', outputApk], { quiet: true });
    await rm(alignedApk, { force: true });
  }
}

export async function signApk(android: Android, unsignedApk: string, outputApk: string): Promise<void> {
  await new ApkSigner(android).sign(unsignedApk, outputApk);
}

async function ensureApkKeystore(keystore: string): Promise<void> {
  if (existsSync(keystore)) return;
  await mkdir(dirname(keystore), { recursive: true });
  await run(
    [
      findKeytoolBin(),
      '-genkeypair',
      '-v',
      '-keystore',
      keystore,
      '-storepass',
      APK_KEY_PASSWORD,
      '-keypass',
      APK_KEY_PASSWORD,
      '-alias',
      APK_KEY_ALIAS,
      '-keyalg',
      'RSA',
      '-keysize',
      '2048',
      '-validity',
      '10000',
      '-dname',
      'CN=DoL Thalia, OU=Thalia, O=MaplebirchLeaf, L=Hong Kong, ST=Hong Kong, C=CN'
    ],
    { quiet: true }
  );
}

function findKeytoolBin(): string {
  const javaHome = javaHomePath();
  const keytool = platform === 'win32' ? 'keytool.exe' : 'keytool';
  const candidate = javaHome ? join(javaHome, 'bin', keytool) : '';
  return candidate && existsSync(candidate) ? candidate : keytool;
}
