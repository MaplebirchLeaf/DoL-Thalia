"""Bind a private ParaTranz export to passages and files in the vanilla HTML."""

import argparse
from bisect import bisect_left
from collections import Counter, defaultdict
from html.parser import HTMLParser
import json
from pathlib import Path, PurePosixPath
import re
import subprocess
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

EXCLUDED = {"失效词条", "移除文件", "更新日志"}
PASSAGE = re.compile(r"(?m)^::[ \t]+((?:\\.|[^\[\{\n])+)")
TWINE_FILE = re.compile(r'/\* twine-user-(?:script|stylesheet) #\d+: "([^"\n]+)" \*/')
LINK_TARGET = re.compile(r"\[\[[^\[\]\n]+(?:\||->)([^\[\]\n]+)\]\]|\[\[([^\[\]\n]+)<-[^\[\]\n]+\]\]")
STRING_LIST_ITEM = re.compile(r'''(?:"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*')\s*,''')
NPC_CLOTHES_SCRIPT = "game/base-clothing/init.js"
NPC_CLOTHES_DESCRIPTION = re.compile(r'desc:\s*"(?:[^"\\\r\n]|\\.)*"')
CONTEXT_WIDTH = 48
BATCH_BYTES = 512 * 1024


def read_translations(archive, name, counts):
    entries = json.loads(archive.read(name))
    if name == "raw/base-combat/man-combat.csv.json":
        # This exported entry is bound to two identical lines in 0.5.13.8.
        anchor = "<<set $speechAnusImminent to 1>>"
        closing = "<</if>>"
        for entry in entries:
            translation = entry["translation"]
            if (entry["key"] == "3605_5_13_5|" and closing + anchor in entry["original"]
                    and closing not in translation and translation.count(anchor) == 1):
                entry["translation"] = translation.replace(anchor, closing + anchor, 1)
                counts["repaired_missing_if"] += 1
    elif name == "raw/base-clothing/init.js.csv.json":
        for entry in entries:
            if entry["key"] != "687_5_6_4|" or "T._ohno_ohno_ohnonono" not in entry["translation"]:
                continue
            # Keep the label without the export's code that closes the outfit array early.
            description = NPC_CLOTHES_DESCRIPTION.search(entry["translation"])
            if description:
                entry["translation"] = NPC_CLOTHES_DESCRIPTION.sub(lambda _: description[0], entry["original"], count=1)
                counts["repaired_npc_clothes_init"] += 1
    elif name == "raw/base-system/widgets.js.csv.json":
        # The mirror's clothing label was retired in ParaTranz without a replacement entry.
        item = "setup.clothes[slot][clothesIndex(slot, clothingArticle)]"
        original = f"{item}.name_cap,"
        translation = f"{item}.cn_name_cap ?? {item}.name_cap,"
        matching = next((entry for entry in entries if entry["original"].strip() == original), None)
        if matching is None:
            entries.append({"original": original, "translation": translation})
        elif matching["translation"].strip() in {"", original}:
            matching["translation"] = translation
    elif name == "raw/base-system/overlays/cheats.csv.json":
        # The options rule can bind even when its separate listbox initializer cannot.
        options = next((entry for entry in entries
                        if entry["original"].strip() == "<<optionsfrom setup.clothingLayer.body>>"
                        and entry["translation"].strip() == "<<optionsfrom _clothingLayerBodyCN>>"), None)
        if options:
            options["translation"] = options["original"]
            for entry in entries:
                labels = re.search(r"<<set _clothingLayerBodyCNMapping to (\{[^}\n]+\})>>", entry["translation"])
                if labels:
                    options["translation"] = (
                        "<<optionsfrom (labels => Object.fromEntries(setup.clothingLayer.body"
                        f".map(slot => [labels[slot] ?? slot, slot])))({labels[1]})>>"
                    )
                    entry["translation"] = entry["original"]
                    break
            counts["repaired_cheat_clothing_options"] += 1
    elif name == "raw/base-system/overlays/journal.csv.json":
        # Use one lookup, as in the found-items branch. Repeating the nested index
        # makes the extra closing brackets look like a changed Twee link delimiter.
        item = "_museumAntiqueText[_museumKeys[_i]]"
        for entry in entries:
            if entry["key"] == "375_5_13_5|":
                entry["translation"] = entry["translation"].replace(
                    f"{item}.cn_name || {item}.name.toLowerCase()",
                    f"(item => item.cn_name || item.name.toLowerCase())({item})",
                    1,
                )
    elif name == "raw/overworld-forest/loc-forestshop/gwylan-clothes.csv.json":
        # Keep the gem's saved value and evaluate the display expression as Twee.
        display = ('$mine.heldGem.replace("small","小").replace("medium","中").replace("large","大")'
                   '.replace("gem","宝石").replace("crystal","水晶")')
        localized = display.replace('"small"', '"small "').replace('"medium"', '"medium "').replace('"large"', '"large "')
        for entry in entries:
            if entry["key"] == "1681_5_13_5|":
                entry["translation"] = entry["translation"].replace(f"一颗{display}", f"一颗<<= {localized}>>", 1)
    for entry in entries:
        if "setup.T.npcClothesItems[" in entry["translation"]:
            entry["translation"] = entry["translation"].replace("setup.T.npcClothesItems[", "setup.npcClothesItems?.[")
            counts["updated_npc_clothes_lookup"] += 1
    return entries


def publish_npc_clothes_items(scripts, source):
    anchor = "\tsetup.npcClothesSets = ["
    position = source.index(anchor)
    offset = len(source[:position].encode("utf-16-le")) // 2
    # Keep the localized garment descriptions available after SugarCube resets T.
    replacement = "\tsetup.npcClothesItems = T.npcClothesItems;\n" + anchor
    scripts[NPC_CLOTHES_SCRIPT].append((offset, anchor, replacement))
    scripts[NPC_CLOTHES_SCRIPT].sort(key=lambda rule: rule[0])


class Story(HTMLParser):
    def __init__(self, html):
        super().__init__(convert_charrefs=True)
        self.passages = {}
        self.files = {}
        self.section = None
        self.name = None
        self.content = []
        self.feed(html)
        self.close()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "tw-passagedata":
            self.section, self.name = tag, attrs["name"]
        elif attrs.get("id") in {"twine-user-script", "twine-user-stylesheet"}:
            self.section, self.name = tag, None

    def handle_data(self, data):
        if self.section:
            self.content.append(data)

    def handle_endtag(self, tag):
        if self.section != tag:
            return
        text = "".join(self.content)
        if self.name is not None:
            self.passages[self.name] = text
        else:
            parts = TWINE_FILE.split(text)
            for name, content in zip(parts[1::2], parts[2::2]):
                name = re.sub(r"[/\\]+", "/", name)
                if name in self.files:
                    self.files[name] = None
                else:
                    self.files[name] = content
        self.section = self.name = None
        self.content.clear()


def valid_translation(source, translation, suffix):
    if suffix == ".js":
        return True
    if suffix == ".css":
        return source.count("{") - source.count("}") == translation.count("{") - translation.count("}")
    if STRING_LIST_ITEM.fullmatch(source):
        return bool(STRING_LIST_ITEM.fullmatch(translation))
    return (
        all(source.count(left) - source.count(right) == translation.count(left) - translation.count(right)
            for left, right in (("<<", ">>"), ("[[", "]]")))
        and all(target in LINK_TARGET.findall(translation) for target in LINK_TARGET.findall(source))
    )


def positions(original, targets):
    matches = []
    lines = []
    for name, text in targets.items():
        start = 0
        while (offset := text.find(original, start)) >= 0:
            end = offset + len(original)
            start = offset + 1
            matches.append((name, offset))
            line_end = text.find("\n", end)
            if not text[text.rfind("\n", 0, offset) + 1:offset].strip() and not text[end:line_end if line_end >= 0 else len(text)].strip():
                lines.append((name, offset))
    return matches, lines


def unique_at(text, anchor, offset):
    return text.find(anchor) == offset and text.find(anchor, offset + 1) < 0


def translation_context(text, original, offset):
    end = offset + len(original)
    before = text[max(0, offset - CONTEXT_WIDTH):offset]
    after = text[end:end + CONTEXT_WIDTH]
    start = offset - len(before)
    unique_before = bool(before) and unique_at(text, before + original, start)
    unique_after = bool(after) and unique_at(text, original + after, offset)
    if unique_before or unique_after or unique_at(text, before + original + after, start):
        return before, after, unique_before, unique_after
    return None


def bind(entries, targets, suffix, counts):
    by_source = defaultdict(list)
    for entry in entries:
        if source := entry["original"].strip():
            by_source[source].append(entry)
    bound = defaultdict(list)
    for source, occurrences in by_source.items():
        live = [entry for entry in occurrences if entry["translation"].strip() not in {"", source}]
        if not live:
            continue
        locations, whole_lines = positions(source, targets)
        matches = whole_lines or locations
        if not matches:
            counts["no_anchor"] += len(live)
            continue
        if len(matches) == len(occurrences):
            pairs = zip(matches, occurrences)
        elif (whole_lines or len(matches) == 1) and len(live) == len(occurrences) and len({entry["translation"].strip() for entry in live}) == 1:
            pairs = ((match, live[0]) for match in matches)
        else:
            counts["ambiguous_anchor"] += len(live)
            continue
        counts_by_target = Counter(name for name, _ in locations) if len(locations) > 1 else {}
        for (name, offset), entry in pairs:
            translation = entry["translation"].strip()
            if translation in {"", source}:
                continue
            if not valid_translation(source, translation, suffix):
                counts["invalid_structure"] += 1
                continue
            context = translation_context(targets[name], source, offset) if counts_by_target.get(name, 0) > 1 else None
            bound[name].append((offset, source, translation, context))
    for name, matches in bound.items():
        astral = [i for i, char in enumerate(targets[name]) if ord(char) > 0xFFFF]
        end = 0
        for offset, source, translation, context in sorted(matches, key=lambda row: (row[0], -len(row[1]))):
            if offset < end:
                counts["overlap"] += 1
                continue
            rule = (offset + bisect_left(astral, offset), source, translation)
            yield name, rule + (context,) if context else rule
            counts["bound"] += 1
            end = offset + len(source)


def build(raw_path, source_root, html_path, output):
    story = Story(html_path.read_text(encoding="utf-8"))
    tables = {"passages": defaultdict(list), "scripts": defaultdict(list), "styles": defaultdict(list)}
    counts = Counter()
    with ZipFile(raw_path) as archive:
        for name in sorted(archive.namelist()):
            path = PurePosixPath(name)
            if not name.startswith("raw/") or not name.endswith(".csv.json") or EXCLUDED.intersection(path.parts):
                continue
            relative = PurePosixPath(name.removeprefix("raw/").removesuffix(".csv.json"))
            if relative.is_absolute() or ".." in relative.parts:
                raise ValueError(f"Unsafe localization path: {name}")
            if relative.suffix not in {".twee", ".js", ".css"}:
                relative = PurePosixPath(f"{relative}.twee")
            source = source_root / relative
            if not source.is_file():
                counts["missing_source_files"] += 1
                continue
            if relative.suffix == ".twee":
                names = [re.sub(r"\\(.)", r"\1", name.strip()) for name in PASSAGE.findall(source.read_text(encoding="utf-8-sig"))]
                targets = {name: story.passages[name] for name in names if name in story.passages}
                table = tables["passages"]
            else:
                key = f"game/{relative}"
                text = story.files.get(key)
                if text is None:
                    key = relative.name
                    text = story.files.get(key)
                targets = {key: text} if text is not None else {}
                table = tables["scripts" if relative.suffix == ".js" else "styles"]
            if not targets:
                counts["missing_html_files"] += 1
                continue
            for key, rule in bind(read_translations(archive, name, counts), targets, relative.suffix, counts):
                table[key].append(rule)

    scripts = tables["scripts"]
    if counts["updated_npc_clothes_lookup"]:
        publish_npc_clothes_items(scripts, story.files[NPC_CLOTHES_SCRIPT])
    for name in check_scripts(story.files, scripts):
        discarded = len(scripts.pop(name))
        counts["invalid_script_rules"] += discarded
        counts["bound"] -= discarded
        print(f"ModI18N uses original script after syntax check: {name}")
    if not tables["passages"] or not scripts:
        raise ValueError(f"Expected passage and script translations, found {len(tables['passages'])} passages and {len(scripts)} scripts")
    with ZipFile(output, "w", ZIP_DEFLATED, compresslevel=6) as mod:
        with mod.open("i18n.jsonl", "w") as stream:
            write_batches(stream, tables)
        loader = Path(__file__).resolve().parent / "mod"
        for filename in ("boot.json", "localize.js"):
            mod.writestr(ZipInfo(filename), (loader / filename).read_bytes(), ZIP_DEFLATED, 6)
    print("ModI18N", json.dumps(dict(sorted(counts.items()))))


def write_batches(stream, tables):
    rows = []
    size = 2
    for kind, rules_by_name in tables.items():
        for name, rules in rules_by_name.items():
            # Keep each target's ordered rules together when reading a batch.
            row = json.dumps((kind, name, rules), ensure_ascii=False, separators=(",", ":")).encode("utf-8")
            if rows and size + len(row) + 1 > BATCH_BYTES:
                stream.write(b"[" + b",".join(rows) + b"]\n")
                rows.clear()
                size = 2
            rows.append(row)
            size += len(row) + 1
    if rows:
        stream.write(b"[" + b",".join(rows) + b"]\n")


def check_scripts(files, table):
    translated = {}
    for name, rules in table.items():
        # The offsets used by the player are UTF-16 code units.
        source = files[name].encode("utf-16-le")
        parts = []
        cursor = 0
        for offset, original, translation, *_ in rules:
            start = offset * 2
            end = start + len(original.encode("utf-16-le"))
            parts.extend((source[cursor:start], translation.encode("utf-16-le")))
            cursor = end
        parts.append(source[cursor:])
        translated[name] = b"".join(parts).decode("utf-16-le")
    result = subprocess.run(["node", "-e", """
        const vm = require('node:vm');
        const files = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
        const invalid = [];
        for (const [name, source] of Object.entries(files)) {
          try { new vm.Script(source); } catch { invalid.push(name); }
        }
        process.stdout.write(JSON.stringify(invalid));
    """], input=json.dumps(translated), text=True, capture_output=True, check=True)
    return json.loads(result.stdout)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ("raw", "source", "html", "output"):
        parser.add_argument(f"--{arg}", type=Path, required=True)
    args = parser.parse_args()
    build(args.raw, args.source, args.html, args.output)
