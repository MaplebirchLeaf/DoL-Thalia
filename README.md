# DoL-Thalia

English · [简体中文](README.zh-CN.md) · [Play online](https://maplebirchleaf.github.io/DoL-Thalia/) · [Downloads](https://github.com/MaplebirchLeaf/DoL-Thalia/releases)

An unofficial toolkit for building [Degrees of Lewdity](https://gitgud.io/Vrelnir/degrees-of-lewdity) 0.5.13.8 packages. The release presets include ModLoader, Deadwood Reblooms and its audio pack, Fem Goose, Mysterious, NPC Portraits, and Xrayfork. The Simplified Chinese package includes story localization.

## Play

- **ZIP** Extract the whole package and open the HTML in a browser. Keep its resource folders beside it.
- **APK** Install on Android.
- **Online** Play the base game with bundled mods. The Chinese entry translates the UI.

Export saves from the game before updating, uninstalling, or changing devices. Include the game version, preset, device, and steps when reporting a bug.

## Build

Use Bun 1.4.2 or newer, Git, Node.js, and Corepack.

```sh
git clone --recurse-submodules https://github.com/MaplebirchLeaf/DoL-Thalia.git
cd DoL-Thalia
bun install --frozen-lockfile
bun run build:env
bun run build:html --fast --no-input-mods
```

Place a local game ZIP in `input/game/` if needed. Use `bun run build:zip` for a full release preset. Chinese builds use Python 3 and the configured private translation export. In an existing checkout, run `git submodule update --init --recursive`.

[Build commands](docs/commands.md) · [Releases](docs/release-ready.md) · [Startup tests](docs/runtime-verification.md)

[ModLoader](https://github.com/MaplebirchLeaf/sugarcube-2-ModLoader) · [maplebirchFramework](https://github.com/MaplebirchLeaf/SCML-DOL-maplebirchFramework) · [DoL Chinese localization](https://github.com/Eltirosto/Degrees-of-Lewdity-Chinese-Localization)

Code is available under the [MIT License](LICENSE). Game content, translations, mods, and artwork follow their upstream terms. [Applicable CC BY-NC-SA 4.0 terms](LICENSE-CC-BY-NC-SA-4.0)
