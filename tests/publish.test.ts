import { expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { ReleasePublisher } from '../src/release/Publish';

interface Asset {
  id: number;
  name: string;
  state: string;
  size: number;
  digest: string;
}

const tag = 'v0.5.13.8-20261211';
const route = '/repos/Owner/Repo/releases';
const digest = (bytes: string | ArrayBuffer) => `sha256:${new Bun.CryptoHasher('sha256').update(bytes).digest('hex')}`;

async function withFiles(testBody: (paths: string[]) => Promise<void>): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), 'thalia-publish-'));
  try {
    const names = ['game.zip', 'game.apk'];
    const paths = names.map(name => join(directory, name));
    for (const path of paths) await Bun.write(path, basename(path));
    await testBody(paths);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

class GitHub {
  public draft = { id: 7, tag_name: tag, draft: true, upload_url: `https://uploads.github.com${route}/7/assets{?name,label}` };
  public created = false;
  public releasesCreated = 0;
  public publishCount = 0;
  public createFailures = false;
  public failedUpload?: string;
  public failedRename?: string;
  public assets = new Map<number, Asset>();
  public uploads: string[] = [];
  public delays: number[] = [];

  public publisher(): ReleasePublisher {
    return new ReleasePublisher('Owner/Repo', 'test-token', this.fetch.bind(this), async ms => {
      this.delays.push(ms);
    });
  }

  private async fetch(input: string | URL, request: RequestInit): Promise<Response> {
    const url = new URL(input);
    const method = request.method;
    if (url.host === 'uploads.github.com') {
      const name = url.searchParams.get('name')!;
      this.uploads.push(name);
      const bytes = await (request.body as Blob).arrayBuffer();
      const id = this.uploads.length + 100;
      const failed = this.failedUpload === name;
      const asset = { id, name, state: failed ? 'starter' : 'uploaded', size: failed ? 0 : bytes.byteLength, digest: failed ? '' : digest(bytes) };
      this.assets.set(id, asset);
      if (failed) {
        this.failedUpload = undefined;
        return new Response('Upload gateway failed', { status: 502 });
      }
      return Response.json(asset, { status: 201 });
    }
    if (url.pathname === route && method === 'GET') return Response.json(this.created ? [this.draft] : []);
    if (url.pathname === route && method === 'POST') {
      this.releasesCreated++;
      if (this.createFailures && this.releasesCreated === 1) return new Response('Create Release failed', { status: 500 });
      this.created = true;
      if (this.createFailures && this.releasesCreated === 2) return new Response('Create succeeded but the response failed', { status: 500 });
      return Response.json(this.draft, { status: 201 });
    }
    if (url.pathname === `${route}/7` && method === 'GET') return Response.json(this.draft);
    if (url.pathname === `${route}/7` && method === 'PATCH') {
      this.publishCount++;
      this.draft.draft = false;
      return Response.json(this.draft);
    }
    if (url.pathname === `${route}/7/assets` && method === 'GET') return Response.json([...this.assets.values()]);
    const match = url.pathname.match(/\/releases\/assets\/(\d+)$/);
    if (match) {
      const id = Number(match[1]);
      const asset = this.assets.get(id);
      if (!asset) return new Response('Not Found', { status: 404 });
      if (method === 'DELETE') {
        this.assets.delete(id);
        return new Response(null, { status: 204 });
      }
      const { name } = JSON.parse(String(request.body));
      if (name === this.failedRename) {
        this.failedRename = undefined;
        return new Response('Rename failed', { status: 503 });
      }
      if ([...this.assets.values()].some(entry => entry.name === name)) return new Response('already_exists', { status: 422 });
      asset.name = name;
      return Response.json(asset);
    }
    throw new Error(`Unexpected request: ${method} ${url}`);
  }
}

test('recovers the draft after HTTP 500 and resumes a partial upload', async () => {
  await withFiles(async paths => {
    const api = new GitHub();
    api.createFailures = true;
    api.failedUpload = 'game.apk';
    const publisher = api.publisher();
    await publisher.publish(tag, paths);
    await publisher.publish(tag, paths);

    expect(api.releasesCreated).toBe(2);
    expect(api.uploads).toEqual(['game.zip', 'game.apk', 'game.apk']);
    expect(api.delays).toEqual([2000, 4000, 2000]);
    expect(api.publishCount).toBe(1);
    expect([...api.assets.values()].map(asset => [asset.name, asset.state])).toEqual([
      ['game.zip', 'uploaded'],
      ['game.apk', 'uploaded']
    ]);
  });
});

test('stages a same-tag replacement and resumes after a failed rename', async () => {
  await withFiles(async paths => {
    const api = new GitHub();
    api.created = true;
    api.draft.draft = false;
    api.failedRename = 'game.zip';
    api.assets.set(50, { id: 50, name: 'game.zip', state: 'uploaded', size: 11, digest: digest('old release') });
    await api.publisher().publish(tag, paths);

    expect(api.delays).toEqual([2000]);
    expect(api.publishCount).toBe(0);
    expect(api.uploads[0]).toMatch(/^game\.zip\.upload-/);
    expect([...api.assets.values()].map(asset => [asset.name, asset.digest])).toEqual([
      ['game.zip', digest('game.zip')],
      ['game.apk', digest('game.apk')]
    ]);
  });
});
