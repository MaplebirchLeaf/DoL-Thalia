import { randomUUID } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

export interface DownloadOptions {
  headers?: Record<string, string>;
  label?: string;
  githubAuth?: boolean;
  signal?: AbortSignal;
}

export function defaultHeaders(): Record<string, string> {
  return { 'User-Agent': 'DoL-Thalia' };
}

export function githubHeaders(): Record<string, string> {
  return {
    Accept: 'application/vnd.github+json',
    ...defaultHeaders(),
    ...(Bun.env.GITHUB_TOKEN ? { Authorization: `Bearer ${Bun.env.GITHUB_TOKEN}` } : {})
  };
}

export async function fetchOk(url: string, options: DownloadOptions = {}): Promise<Response> {
  const response = await fetch(url, {
    headers: {
      ...defaultHeaders(),
      ...(options.githubAuth ? githubHeaders() : {}),
      ...options.headers
    },
    signal: options.signal
  });
  if (!response.ok) throw new Error(`Download failed (${response.status}): ${options.label ?? url}`);
  return response;
}

export async function downloadFile(url: string, output: string, options: DownloadOptions = {}): Promise<void> {
  await mkdir(dirname(output), { recursive: true });
  const response = await fetchOk(url, options);
  const temporary = `${output}.${randomUUID()}.part`;
  try {
    if (response.body) await writeFile(temporary, response.body);
    else await writeFile(temporary, new Uint8Array(await response.arrayBuffer()));
    await rename(temporary, output);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}
