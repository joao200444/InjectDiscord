<div align="center">

# ModDiscord

**A theme and plugin injector for the Discord desktop app, written in Python and compatible with BetterDiscord themes and plugins.**

![License](https://img.shields.io/badge/license-AGPL--3.0-16b195?style=for-the-badge)
![Python](https://img.shields.io/badge/python-3.10%2B-121212?style=for-the-badge&logo=python&logoColor=16b195)
![Platform](https://img.shields.io/badge/platform-Windows-121212?style=for-the-badge&logo=windows&logoColor=16b195)
![Discord](https://img.shields.io/badge/Discord-Electron-121212?style=for-the-badge&logo=discord&logoColor=16b195)

</div>

---

## What it is

ModDiscord injects CSS and JavaScript into the Discord desktop app through its debugging port. It reads BetterDiscord `.theme.css` and `.plugin.js` files, resolves their remote imports, and runs them. You do not need BetterDiscord installed.

Nothing is enabled by default. Themes and plugins only run after you turn them on.

## Features

| Area | What you get |
| --- | --- |
| Themes | One active theme at a time, loaded on demand |
| Theme assets | `@import` files, fonts and background images are downloaded and embedded, so complex themes keep their backgrounds |
| Plugins | BetterDiscord format, including the legacy `//META` format |
| BdApi | `Webpack`, `Patcher`, `React`, `Data`, `UI`, `DOM`, `Plugins`, `Themes` and more |
| Panel | Right-side drawer with Themes and Plugins tabs, search, install by link and plugin settings |
| Downloader | Fetches the official BetterDiscord catalog into the folders without enabling anything |
| Live reload | Saving a theme or plugin file updates Discord within about a second |

## Installation

**Requirements**

- Windows
- Python 3.10 or newer
- Discord desktop installed

**Steps**

```powershell
git clone https://github.com/joao200444/ModDiscord.git
cd ModDiscord
iniciar.bat
```

If Discord is already open without the debugging port, the injector asks before closing and reopening it. Use `iniciar.bat --restart` to skip the question.

## Usage

1. Run `iniciar.bat` and keep its window open.
2. Press **Ctrl+Shift+T** in Discord to open the panel.
3. In **Themes**, click a theme to activate it. Click the active one again to turn it off.
4. In **Plugins**, use the switch to turn a plugin on or off. The gear opens its settings when it has any.
5. Paste a link in the install field to add a theme (`.theme.css`) or a plugin (`.plugin.js`).

## Downloading the catalog

```powershell
baixar.bat
```

| Option | Purpose |
| --- | --- |
| `--temas` | Download only themes |
| `--plugins` | Download only plugins |
| `--limite N` | Download at most N items |

Files that already exist are skipped. Nothing is activated by the download.

You can also list links in `links.txt`, one per line. Themes and plugins are installed from them when the injector starts.

## Structure

| Path | Purpose |
| --- | --- |
| `iniciar.bat` | Installs the dependency and starts the injector |
| `baixar.bat` | Downloads the BetterDiscord catalog |
| `injector.py` | Connects to Discord and injects the payload |
| `links.txt` | Extra theme and plugin links to install |
| `config.json` | Active theme and enabled plugins |
| `themes/` | Theme files |
| `plugins/` | Plugin files, including the panel |
| `core/runtime.js` | Runs inside Discord: themes, plugin lifecycle, toasts |
| `core/bdapi.js` | BetterDiscord compatibility layer |
| `core/bdtheme.py` | Resolves imports, fonts and images of a theme |
| `core/catalog.py` | Catalog downloader |

## Security

- The debugging port listens only on `127.0.0.1`.
- Remote downloads accept only public `https` addresses.
- Plugins are third-party code that runs inside your Discord account with full access. Enable only plugins you trust and have read.

## Limitations

- Plugins that depend on Node modules such as `fs`, or that download their own libraries, will not work as they do in BetterDiscord.
- Plugins that need ZeresPluginLibrary or context menu patching may work only in part.
- Discord updates can change internal names and break themes or plugins.
- Discord's terms of service forbid client modifications. Themes rarely cause problems, but the risk exists.

## Turning it off

Close the injector window and restart Discord. It goes back to normal.

## Disclaimer

Fan project, not affiliated with Discord Inc. or BetterDiscord. Discord is a trademark of Discord Inc.

## License

Distributed under the **AGPL-3.0** license. See the `LICENSE` file.
