# DoL-Thalia

[简体中文](README.zh-CN.md) | English

[![Game](https://img.shields.io/badge/Game-Degrees%20of%20Lewdity-purple)](https://gitgud.io/Vrelnir/degrees-of-lewdity)
[![ModLoader](https://img.shields.io/badge/SC2-ModLoader-blue)](https://github.com/MaplebirchLeaf/sugarcube-2-ModLoader)
[![Release](https://img.shields.io/github/v/release/MaplebirchLeaf/DoL-Thalia?label=release)](https://github.com/MaplebirchLeaf/DoL-Thalia/releases/latest)

DoL-Thalia is a build and release toolkit for creating modded [Degrees of Lewdity](https://gitgud.io/Vrelnir/degrees-of-lewdity) packages. It combines the game, SugarCube, a customized ModLoader, localization resources, and optional visual packs into playable HTML, ZIP, and Android APK releases.

This is an unofficial third-party project. It is not maintained or endorsed by the Degrees of Lewdity developers, the Chinese localization team, or the authors of the bundled mods.

## Download and play

Choose a published package from the [DoL-Thalia Hub](https://maplebirchleaf.github.io/DoL-Thalia/) or [GitHub Releases](https://github.com/MaplebirchLeaf/DoL-Thalia/releases).

- **Offline ZIP** Extract the whole ZIP, keep its resource folders beside the HTML, and open the HTML in a browser. The package includes the game and its selected packs.
- **Android APK** Install the APK on Android. Export saves from the game before replacing or uninstalling the app.
- **Online** Open the English or Chinese game in the Hub. Both entries include the base game and 20 bundled mods. The Chinese entry uses Chinese SugarCube UI strings. Story localization comes with the Simplified Chinese release preset.

The repository targets DoL 0.5.13.8. Its English and Simplified Chinese presets include Deadwood Reblooms and its audio pack. Visual packs load in the order Fem Goose, Mysterious, NPC Portraits, and Xrayfork. The Chinese preset builds Thalia’s ModI18N from the configured ParaTranz export.

For builds from this branch, ModLoader combines compatible story writes and BeautySelectorAddon decodes the images requested by the game. The offline HTML embeds the decoder and archives. The startup report includes the mobile viewport and CPU-throttled tests. [Runtime verification](docs/runtime-verification.md)

Saves are stored in browser or app data. Export them before clearing browser data, moving the game to another location, or switching devices.

## Reporting problems

Report issues with the bundled Chinese translation to DoL-Thalia. For an issue specific to an optional mod or visual pack, consult that project’s documentation.

Include the game version, preset, package type, platform, and reproduction steps in the report.

## Development setup

Requirements:

- [Bun](https://bun.sh/) 1.4.2 or later
- Git
- Corepack for the Yarn versions pinned in the submodules
- Node.js 20.17+ or 22.9+ for Cordova and upstream ModLoader build tools
- JDK 17 and Android SDK 35 only when building APKs

Clone the repository and install dependencies:

```bash
git clone --recurse-submodules https://github.com/MaplebirchLeaf/DoL-Thalia.git
cd DoL-Thalia
bun install --frozen-lockfile
```

Prepare the local toolchain once, then build HTML:

```bash
bun run build:env
bun run build:html
```

To use a local vanilla ZIP, place it under `input/game/`. The builder can also fetch the matching official ZIP or compile the upstream tag. Chinese builds use Python 3 and the private ParaTranz export pinned in `[localization_data]`.

## Commands

| Command              | Purpose                                                             |
| -------------------- | ------------------------------------------------------------------- |
| `bun run build:env`  | Prepare SugarCube, ModLoader, story format, tools, and bundled mods |
| `bun run build:html` | Build a compressed HTML package for a selected version and preset   |
| `bun run build:zip`  | Run a complete release build and produce ZIP files                  |
| `bun run build:apk`  | Run a complete release build and produce APK files                  |
| `bun run build:all`  | Build HTML, ZIP, and APK release targets                            |
| `bun run check`      | Run TypeScript, lint, and formatting checks                         |
| `bun run site:dev`   | Start the release site locally                                      |
| `bun run site:data`  | Synchronize preset and published release metadata                   |
| `bun run site:play`  | Explicitly build English and Chinese online game entries            |
| `bun run site:build` | Synchronize metadata and build the site with Vite                   |

Examples:

```bash
bun run build:html --preset=chs-goose-f-mysterious --version=0.5.13.8
bun run build:zip --preset=chs-goose-f-mysterious --version=0.5.13.8
bun run build:apk --preset=chs-goose-f-mysterious --version=0.5.13.8
bun run build:html --pure
```

For an existing checkout, update the nested revisions with `git submodule update --init --recursive`. Ordinary builds use the WASM file checked into BeautySelectorAddon. Rebuilding that file uses Cargo. [Documentation index](docs/README.md)

## Project layout

| Path                 | Responsibility                                                 |
| -------------------- | -------------------------------------------------------------- |
| `src/commands/`      | Command-line entry points and option parsing                   |
| `src/build/`         | HTML, SugarCube story format, and bundled mods                 |
| `src/sources/`       | Game, mod, and upstream source synchronization                 |
| `src/localization/`  | Bundled ModI18N and ParaTranz conversion                       |
| `src/pack/`          | ZIP and Android APK packaging and signing                      |
| `src/release/`       | Release plans, artifact naming, and verification               |
| `input/modList.json` | Release preset definitions                                     |
| `thalia.config.toml` | Game version, sources, outputs, and Android toolchain versions |
| `site/`              | DoL-Thalia Hub source and release metadata                     |

Generated files are written to `dist/`; local caches and generated Cordova projects are stored under `.cache/`.

TypeScript handles configuration and builds. Vue presents release data. Python audits packaged files. Java implements the Cordova downloader and bridge. The ModLoader submodule contains the HTML runtime and the nested BeautySelectorAddon Rust crate.

`site:build` builds the page from metadata and existing public files. To include updated online games, run `site:play` first; the Release workflow performs this step explicitly and audits both entries before deploying Pages.

## Related projects

- [Degrees of Lewdity](https://gitgud.io/Vrelnir/degrees-of-lewdity)
- [Degrees of Lewdity Chinese Localization](https://github.com/Eltirosto/Degrees-of-Lewdity-Chinese-Localization)
- [Thalia ModLoader fork](https://github.com/MaplebirchLeaf/sugarcube-2-ModLoader)
- [maplebirchFramework](https://github.com/MaplebirchLeaf/SCML-DOL-maplebirchFramework)
- [DoL-Lyra](https://github.com/DoL-Lyra/Lyra)

## License

Repository code is available under the [MIT License](LICENSE). Distributed game content, localization data, mods, and visual assets remain subject to their respective upstream licenses and terms. See [LICENSE-CC-BY-NC-SA-4.0](LICENSE-CC-BY-NC-SA-4.0) where applicable.
