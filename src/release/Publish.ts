import { basename } from 'node:path';

interface Release {
  id: number;
  tag_name: string;
  draft: boolean;
  upload_url: string;
}

interface RemoteAsset {
  id: number;
  name: string;
  size: number;
  digest?: string | null;
  state: string;
}

interface Artifact {
  file: ReturnType<typeof Bun.file>;
  name: string;
  digest: string;
  stagingName: string;
  backupName: string;
}

type Request = (url: string | URL, options: RequestInit) => Promise<Response>;
type Delay = (milliseconds: number) => Promise<unknown>;

class GitHubError extends Error {
  public constructor(
    message: string,
    public readonly status: number,
    public readonly retryable: boolean,
    public readonly retryAfter = 0
  ) {
    super(message);
  }
}

export class ReleasePublisher {
  private readonly releases: string;

  public constructor(
    repository: string,
    private readonly token: string,
    private readonly fetchResponse: Request = fetch,
    private readonly delay: Delay = Bun.sleep
  ) {
    if (!/^[\w.-]+\/[\w.-]+$/.test(repository) || !token) throw new Error('Publishing requires GITHUB_REPOSITORY and GH_TOKEN');
    this.releases = `https://api.github.com/repos/${repository}/releases`;
  }

  public async publish(tag: string, paths: string[]): Promise<void> {
    const artifacts: Artifact[] = [];
    for (const path of paths) artifacts.push(await readArtifact(path));
    if (!artifacts.length || new Set(artifacts.map(artifact => artifact.name)).size !== artifacts.length) throw new Error('Expected unique release artifacts');

    const release = await this.retry(`Create or find Release ${tag}`, async () => {
      for (let page = 1; ; page++) {
        const releases = await this.request<Release[]>(`${this.releases}?per_page=100&page=${page}`);
        const matching = releases.find(item => item.tag_name === tag);
        if (matching) return matching;
        if (releases.length < 100) break;
      }
      return this.request<Release>(this.releases, 'POST', { tag_name: tag, name: tag, draft: true, generate_release_notes: true });
    });

    for (const artifact of artifacts) await this.retry(`Upload ${artifact.name}`, () => this.prepareAsset(release, artifact));
    for (const artifact of artifacts) {
      try {
        await this.retry(`Finalize ${artifact.name}`, () => this.finalizeAsset(release, artifact));
      } catch (error) {
        await this.retry(`Restore ${artifact.name}`, async () => {
          const assets = await this.assets(release);
          const backup = assets.find(asset => asset.name === artifact.backupName);
          if (backup && !assets.some(asset => asset.name === artifact.name)) await this.rename(backup, artifact.name);
        });
        throw error;
      }
    }

    await this.retry(`Publish Release ${tag}`, async () => {
      const assets = await this.assets(release);
      for (const artifact of artifacts) {
        if (
          !matches(
            assets.find(asset => asset.name === artifact.name),
            artifact
          )
        )
          throw new Error(`GitHub did not retain a verified copy of ${artifact.name}`);
      }
      const url = `${this.releases}/${release.id}`;
      if ((await this.request<Release>(url)).draft) await this.request(url, 'PATCH', { draft: false });
    });
    console.log(`Published ${tag} with ${artifacts.length} verified assets.`);
  }

  private assets(release: Release): Promise<RemoteAsset[]> {
    return this.request(`${this.releases}/${release.id}/assets?per_page=100`);
  }

  private async prepareAsset(release: Release, artifact: Artifact): Promise<void> {
    const assets = await this.assets(release);
    const current = assets.find(asset => asset.name === artifact.name);
    const staged = assets.find(asset => asset.name === artifact.stagingName);
    if (matches(current, artifact) || matches(staged, artifact)) return;
    const name = current?.state === 'uploaded' || staged ? artifact.stagingName : artifact.name;
    const existing = assets.find(asset => asset.name === name);
    if (existing) {
      if (existing.state !== 'starter') throw new Error(`Unexpected contents in GitHub asset ${name}`);
      await this.delete(existing);
    }
    const url = new URL(release.upload_url.split('{', 1)[0]);
    if (url.origin !== 'https://uploads.github.com') throw new Error('Unexpected GitHub release upload host');
    url.searchParams.set('name', name);
    const uploaded = await this.request<RemoteAsset>(url, 'POST', artifact.file);
    if (!matches(uploaded, artifact)) throw new Error(`GitHub returned a size or SHA-256 mismatch for ${artifact.name}`);
  }

  private async finalizeAsset(release: Release, artifact: Artifact): Promise<void> {
    const assets = await this.assets(release);
    const current = assets.find(asset => asset.name === artifact.name);
    const staged = assets.find(asset => asset.name === artifact.stagingName);
    let backup = assets.find(asset => asset.name === artifact.backupName);
    if (!matches(current, artifact)) {
      if (!staged || !matches(staged, artifact)) throw new Error(`Missing verified upload for ${artifact.name}`);
      if (current) {
        if (backup) throw new Error(`Conflicting replacement files for ${artifact.name}`);
        await this.rename(current, artifact.backupName);
        backup = current;
      }
      await this.rename(staged, artifact.name);
    }
    if (backup) await this.delete(backup);
  }

  private rename(asset: RemoteAsset, name: string): Promise<RemoteAsset> {
    return this.request(`${this.releases}/assets/${asset.id}`, 'PATCH', { name });
  }

  private async delete(asset: RemoteAsset): Promise<void> {
    try {
      await this.request(`${this.releases}/assets/${asset.id}`, 'DELETE');
    } catch (error) {
      if (!(error instanceof GitHubError) || error.status !== 404) throw error;
    }
  }

  private async request<T>(url: string | URL, method = 'GET', payload?: Blob | Record<string, unknown>): Promise<T> {
    const upload = payload instanceof Blob;
    const headers = new Headers({ Authorization: `Bearer ${this.token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'DoL-Thalia' });
    if (payload) headers.set('Content-Type', upload ? 'application/octet-stream' : 'application/json');
    let response: Response;
    let message: string;
    try {
      response = await this.fetchResponse(url, {
        method,
        headers,
        body: upload ? payload : payload && JSON.stringify(payload),
        redirect: 'error',
        signal: AbortSignal.timeout(upload ? 300_000 : 30_000)
      });
      message = await response.text();
    } catch (cause) {
      throw new GitHubError(`GitHub ${method} ${url}: ${String(cause)}`, 0, true);
    }
    if (!response.ok) {
      const retryAfter = Number(response.headers.get('retry-after')) * 1_000;
      const status = response.status;
      const retryable = status >= 500 || status === 408 || status === 429 || (status === 403 && retryAfter > 0) || (status === 422 && message.includes('already_exists'));
      throw new GitHubError(`GitHub ${method} ${url}: HTTP ${status} ${message.trim().slice(0, 500)}`, status, retryable, retryAfter);
    }
    return (message ? JSON.parse(message) : undefined) as T;
  }

  private async retry<T>(operation: string, work: () => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await work();
      } catch (error) {
        if (!(error instanceof GitHubError) || !error.retryable || attempt === 3 || error.retryAfter > 60_000) throw error;
        const delay = Math.max(error.retryAfter || 0, 2_000 * 2 ** attempt);
        console.warn(`${operation} failed, retrying in ${delay / 1_000}s (${attempt + 1}/3): ${error.message}`);
        await this.delay(delay);
      }
    }
  }
}

async function readArtifact(path: string): Promise<Artifact> {
  const file = Bun.file(path);
  const hasher = new Bun.CryptoHasher('sha256');
  for await (const chunk of file.stream()) hasher.update(chunk);
  const hash = hasher.digest('hex');
  const name = basename(path);
  return { file, name, digest: `sha256:${hash}`, stagingName: `${name}.upload-${hash.slice(0, 16)}`, backupName: `${name}.backup-${hash.slice(0, 16)}` };
}

function matches(asset: RemoteAsset | undefined, artifact: Artifact): boolean {
  return asset?.state === 'uploaded' && asset.size === artifact.file.size && asset.digest === artifact.digest;
}
