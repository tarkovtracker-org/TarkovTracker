# TarkovTracker

[![CI][ci-badge]][ci-link]
[![Coverage][coverage-badge]][coverage-link]
[![Latest release][release-badge]][release-link]
[![License: GPL-3.0][license-badge]](LICENSE.md)
[![Translated][crowdin-badge]][crowdin-link]
[![Discord][discord-badge]][discord-link]

[ci-badge]: https://github.com/tarkovtracker-org/TarkovTracker/actions/workflows/ci.yml/badge.svg?branch=main
[ci-link]: https://github.com/tarkovtracker-org/TarkovTracker/actions/workflows/ci.yml?query=branch%3Amain
[coverage-badge]: https://codecov.io/gh/tarkovtracker-org/TarkovTracker/graph/badge.svg
[coverage-link]: https://codecov.io/gh/tarkovtracker-org/TarkovTracker
[release-badge]: https://img.shields.io/github/v/release/tarkovtracker-org/TarkovTracker?label=release
[release-link]: https://github.com/tarkovtracker-org/TarkovTracker/releases/latest
[license-badge]: https://img.shields.io/github/license/tarkovtracker-org/TarkovTracker
[crowdin-badge]: https://badges.crowdin.net/tarkovtrackerorg/localized.svg
[crowdin-link]: https://translate.tarkovtracker.org
[discord-badge]: https://img.shields.io/discord/1433379620648124451?label=discord&logo=discord&logoColor=white&color=5865F2
[discord-link]: https://discord.gg/M8nBgA2sT6

TarkovTracker tracks Escape from Tarkov tasks, hideout upgrades, required items, levels, and team
progress separately for PvP and PvE.

[![TarkovTracker dashboard showing task progress, hideout modules, and team overview](.github/assets/dashboard.png)](https://tarkovtracker.org)

**Try it live at <https://tarkovtracker.org>.**

---

## Using TarkovTracker

You can start tracking your progress immediately — **no account required**. Your progress is saved
in your browser's local storage and stays there between visits.

### What works without an account

- Track task and objective completion (PvP and PvE separately)
- Explore the angled Hideout map, pan or zoom into a station, and track its upgrades and missing parts
- View player level, faction progress, and needed items
- Browse interactive maps with spawn points and objectives
- Customize display preferences and game mode
- All data persists locally in your browser

### What an account enables

Sign in (via Discord, Twitch, Google, or GitHub) when you want to:

- **Sync progress across devices** — your progress follows you to any browser
- **Create or join a team** — share progress with teammates in real time
- **Share your profile** — let others view your progress via a shareable link
- **Use API tokens** — programmatically read your progress via the public API
- **Back up your data** — server-side storage protects against browser data loss

> [!NOTE]
> **What happens to local progress when you sign in:**
>
> - **New account:** your local progress is uploaded on first login.
> - **Same browser, same account:** local and cloud progress are merged.
> - **Existing account on a new browser:** cloud progress wins; local guest progress is not merged.

### Getting help

- **Questions or bugs?** See [`SUPPORT.md`](SUPPORT.md) for where to ask.
- **Found a security issue?** See [`SECURITY.md`](SECURITY.md) for how to report it privately.
- **Community:** Join us on [Discord](https://discord.gg/M8nBgA2sT6).
- **Support the project:** TarkovTracker is free, ad-free, and maintained almost entirely by one
  developer. [Becoming a supporter](https://tarkovtracker.org/supporter) keeps updates coming.
- **Translations:** Help translate at
  [translate.tarkovtracker.org](https://translate.tarkovtracker.org). Available in English,
  Chinese, Czech, French, German, Italian, Japanese, Korean, Polish, Portuguese, Russian, Spanish,
  and Ukrainian.

---

## Development and contributing

Use the Node.js version in [`.nvmrc`](.nvmrc); `pnpm` stops on an older one. With
[fnm](https://github.com/Schniz/fnm):

```bash
fnm install
fnm use
corepack enable
pnpm run setup
pnpm run dev
```

With nvm, run `nvm install` in place of the two `fnm` commands.

Have an idea and an AI coding agent? [Paste this prompt](docs/contributing-with-ai.md) to turn it into a
pull request, even if you don't write code.

See the [contributing guide](docs/contributing.md) for prerequisites, environment setup, and PR
validation. Use the [documentation index](docs/README.md) to find the owner of a system or contract,
and [AGENTS.md](AGENTS.md) for the repository's coding-agent instructions.

### License

GNU General Public License v3.0 — see [`LICENSE.md`](LICENSE.md).
