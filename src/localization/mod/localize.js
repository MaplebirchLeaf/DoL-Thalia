(() => {
  const manager = window.modSC2DataManager;
  const storeName = 'rules';

  class RuleCache {
    constructor(db) {
      this.db = db;
    }

    static async open() {
      try {
        const request = indexedDB.open('DoL-Thalia-ModI18N', 1);
        return await new Promise(resolve => {
          let blocked = false;
          request.onupgradeneeded = () => request.result.createObjectStore(storeName);
          request.onerror = () => resolve(undefined);
          request.onblocked = () => {
            blocked = true;
            resolve(undefined);
          };
          request.onsuccess = () => {
            const db = request.result;
            db.onversionchange = () => db.close();
            if (blocked) db.close();
            else resolve(new RuleCache(db));
          };
        });
      } catch {
        return undefined;
      }
    }

    get(key) {
      return new Promise((resolve, reject) => {
        const request = this.db.transaction(storeName).objectStore(storeName).get(key);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    }

    update(write) {
      return new Promise((resolve, reject) => {
        const transaction = this.db.transaction(storeName, 'readwrite');
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(transaction.error);
        write(transaction.objectStore(storeName));
      });
    }

    async read(hash, apply) {
      const ready = await this.get('ready');
      if (ready?.hash !== hash || !Number.isSafeInteger(ready.count) || ready.count < 1) return false;
      const getBatch = index => this.get([ready.generation, index]).catch(() => undefined);
      let next = getBatch(0);
      for (let index = 0; index < ready.count; index++) {
        const batch = await next;
        if (!Array.isArray(batch)) throw new Error('ModI18N: incomplete rule cache');
        if (index + 1 < ready.count) next = getBatch(index + 1);
        apply(batch);
      }
      return true;
    }

    write(generation, index, batch) {
      return this.update(store => store.put(batch, [generation, index]));
    }

    deleteBatches(store, generation) {
      store.delete(IDBKeyRange.bound([generation, 0], [generation, Number.MAX_SAFE_INTEGER]));
    }

    discard(generation) {
      return this.update(store => this.deleteBatches(store, generation));
    }

    publish(hash, generation, count) {
      return this.update(store => {
        const previous = store.get('ready');
        previous.onsuccess = () => {
          // A reader only sees a generation once all its batches are durable.
          if (previous.result?.generation) this.deleteBatches(store, previous.result.generation);
          store.put({ hash, generation, count }, 'ready');
        };
      });
    }
  }

  async function readBatches(file, consume) {
    async function parse(lines) {
      for (const line of lines.split('\n')) {
        if (line) await consume(JSON.parse(line));
      }
    }

    if (typeof file.internalStream !== 'function') {
      await parse(await file.async('string'));
      return;
    }

    return new Promise((resolve, reject) => {
      const stream = file.internalStream('string');
      let rest = '';
      let pending = Promise.resolve();
      let stopped = false;
      function fail(error) {
        stopped = true;
        stream.pause();
        reject(error);
      }
      stream.on('data', chunk => {
        if (stopped) return;
        rest += chunk;
        const end = rest.lastIndexOf('\n');
        if (end < 0) return;
        stream.pause();
        const lines = rest.slice(0, end);
        rest = rest.slice(end + 1);
        pending = parse(lines);
        pending.then(() => {
          if (!stopped) stream.resume();
        }, fail);
      });
      stream.on('error', fail);
      stream.on('end', () => {
        stopped = true;
        pending.then(() => parse(rest)).then(resolve, fail);
      });
      stream.resume();
    });
  }

  async function readArchive(file, storage, hash, apply) {
    let generation = storage && hash ? crypto.getRandomValues(new Uint32Array(4)).join('-') : undefined;
    let count = 0;
    let writing = Promise.resolve();
    async function discard(error) {
      console.warn('ModI18N rule cache unavailable', error);
      if (generation) await storage.discard(generation).catch(() => {});
      generation = undefined;
    }

    try {
      await readBatches(file, async batch => {
        apply(batch);
        await writing;
        if (generation) writing = storage.write(generation, count++, batch).catch(discard);
      });
      await writing;
      if (generation) await storage.publish(hash, generation, count).catch(discard);
    } catch (error) {
      await writing;
      if (generation) await storage.discard(generation).catch(() => {});
      throw error;
    }
  }

  function findUnique(source, text, start = 0) {
    const index = source.indexOf(text, start);
    return index >= 0 && source.indexOf(text, index + 1) < 0 ? index : -1;
  }

  function findWithContext(source, original, [before, after, uniqueBefore, uniqueAfter]) {
    const full = findUnique(source, before + original + after);
    if (full >= 0) return full + before.length;

    // One side may have been edited by a mod. Use it alone only if it identified this occurrence in the original story.
    const prefix = uniqueBefore ? findUnique(source, before + original) : -1;
    const left = prefix >= 0 ? prefix + before.length : -1;
    const right = uniqueAfter ? findUnique(source, original + after) : -1;
    if (left >= 0 && right >= 0 && left !== right) return -1;
    return Math.max(left, right);
  }

  function translate(source, rules, tally) {
    if (!rules) return source;
    const parts = [];
    let cursor = 0;
    let shift = 0;
    for (const [position, original, translation, context] of rules) {
      let offset = position + shift;
      if (context) {
        offset = findWithContext(source, original, context);
      } else if (offset < cursor || !source.startsWith(original, offset)) {
        offset = findUnique(source, original, cursor);
      }
      if (offset < cursor) {
        tally.skipped++;
        continue;
      }
      parts.push(source.slice(cursor, offset), translation);
      cursor = offset + original.length;
      shift = offset - position;
      tally.applied++;
    }
    if (!parts.length) return source;
    parts.push(source.slice(cursor));
    return parts.join('');
  }

  function indexItems(record, normalizePath) {
    if (!normalizePath && record.map.size === record.items.length) return record.map;
    const indexed = new Map();
    for (const item of record.items) {
      const name = normalizePath ? item.name.replace(/[/\\]+/g, '/') : item.name;
      const existing = indexed.get(name);
      if (Array.isArray(existing)) existing.push(item);
      else indexed.set(name, existing ? [existing, item] : item);
    }
    return indexed;
  }

  class StoryTranslation {
    constructor(cache) {
      this.cache = cache;
      this.story = cache.cloneSC2DataInfo();
      this.tally = { applied: 0, skipped: 0 };
      this.targets = {
        scripts: indexItems(this.story.scriptFileItems, true),
        styles: indexItems(this.story.styleFileItems, true),
        passages: indexItems(this.story.passageDataItems, false)
      };
    }

    apply(batch) {
      for (const [kind, name, rules] of batch) {
        const target = this.targets[kind].get(name);
        if (Array.isArray(target)) {
          for (const item of target) item.content = translate(item.content, rules, this.tally);
        } else if (target) {
          target.content = translate(target.content, rules, this.tally);
        }
      }
    }

    commit() {
      this.story.scriptFileItems.fillMap();
      this.story.styleFileItems.fillMap();
      this.story.passageDataItems.fillMap();
      window.modUtils.replaceFollowSC2DataInfo(this.story, this.cache);
    }
  }

  async function apply() {
    const archive = manager.getModLoader().getModZip('ModI18N');
    const file = archive?.zip.file('i18n.jsonl');
    if (!file) throw new Error('ModI18N: missing i18n.jsonl');
    const hash = archive.modZipReaderHash?.toString();
    const cache = manager.getSC2DataInfoAfterPatch();
    let patch = new StoryTranslation(cache);
    const storage = hash ? await RuleCache.open() : undefined;
    let source = 'archive';
    try {
      if (storage) {
        try {
          if (await storage.read(hash, batch => patch.apply(batch))) source = 'indexeddb';
        } catch (error) {
          console.warn('ModI18N could not read its rule cache', error);
          patch = new StoryTranslation(cache);
        }
      }
      if (source === 'archive') await readArchive(file, storage, hash, batch => patch.apply(batch));
      patch.commit();
    } finally {
      storage?.db.close();
    }
    manager.getLanguageManager().mainLanguage = 'zh';
    console.info('ModI18N', { ...patch.tally, source });
  }

  window.modAddonPluginManager.registerAddonPlugin('ModI18N', 'ModI18N', {
    async registerMod() {},
    afterPatchModToGame: apply
  });
})();
