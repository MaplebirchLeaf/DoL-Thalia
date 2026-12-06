(() => {
  const manager = window.modSC2DataManager;

  function translate(source, rules, tally) {
    if (!rules) return source;
    const parts = [];
    let cursor = 0;
    let shift = 0;
    for (const [position, original, translation] of rules) {
      let offset = position + shift;
      if (offset < cursor || !source.startsWith(original, offset)) {
        offset = source.indexOf(original, cursor);
        if (offset < 0 || source.indexOf(original, offset + 1) >= 0) {
          tally.skipped++;
          continue;
        }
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
