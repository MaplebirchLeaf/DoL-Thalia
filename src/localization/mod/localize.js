(() => {
  const manager = window.modSC2DataManager;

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

  async function apply() {
    const archive = manager.getModLoader().getModZip('ModI18N');
    const translations = archive?.zip.file('i18n.json');
    if (!translations) throw new Error('ModI18N: missing i18n.json');
    const data = JSON.parse(await translations.async('string'));
    const cache = manager.getSC2DataInfoAfterPatch();
    const story = cache.cloneSC2DataInfo();
    const tally = { applied: 0, skipped: 0 };
    for (const [items, rules, normalizePath] of [
      [story.scriptFileItems, data.scripts, true],
      [story.styleFileItems, data.styles, true],
      [story.passageDataItems, data.passages, false]
    ]) {
      for (const item of items.items) {
        const name = normalizePath ? item.name.replace(/[/\\]+/g, '/') : item.name;
        if (Object.hasOwn(rules, name)) item.content = translate(item.content, rules[name], tally);
      }
      items.fillMap();
    }
    window.modUtils.replaceFollowSC2DataInfo(story, cache);
    manager.getLanguageManager().mainLanguage = 'zh';
    console.info('ModI18N', tally);
  }

  window.modAddonPluginManager.registerAddonPlugin('ModI18N', 'ModI18N', {
    async registerMod() {},
    afterPatchModToGame: apply
  });
})();
