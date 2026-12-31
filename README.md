# Norisk-client-offline

An unofficial fork of the [NoRisk Client launcher](https://github.com/NoRiskClient/noriskclient-launcher)
(based on the upstream `v0.6.33` source) that adds **offline (username-only) accounts**,
so you can launch the game without a Microsoft account.

> **Modification notice:** This is a modified version of the NoRisk Client source code,
> modified on 2026-12-31 to add offline account support (see
> [Offline Accounts](#offline-accounts) and [`docs/OFFLINE_ACCOUNTS.md`](docs/OFFLINE_ACCOUNTS.md)).
> It is licensed under the GNU GPL v3.0, like the original.
> This fork is not affiliated with NoRisk Client, Mojang, or Microsoft.
> Minecraft is a trademark of Mojang AB; this project is not endorsed by or connected to Mojang or Microsoft.

## Table of contents

- [What this fork adds](#what-this-fork-adds)
- [Offline accounts](#offline-accounts)
- [Account types](#account-types)
- [Features](#features)
- [Getting started](#getting-started)
  - [Prerequisites](#prerequisites)
  - [Clone and install](#clone-and-install)
  - [Run in development mode](#run-in-development-mode)
  - [Build for production](#build-for-production)
  - [Running the tests](#running-the-tests)
- [Project structure](#project-structure)
- [Local backend (development)](#local-backend-development)
- [Skipping the first-start questions](#skipping-the-first-start-questions)
- [Documentation](#documentation)
- [Contributing](#contributing)
- [License](#license)

## What this fork adds

Upstream NoRisk Client only supports Microsoft accounts: without one you can browse
profiles and mods, but you cannot launch the game.

This fork adds a first-class **offline account** type:

- Add an account with nothing but a Minecraft username — no Microsoft sign-in, no password.
- Offline accounts sit in the same account list as Microsoft accounts, can be set
  active, reordered, used as a profile's preferred account, and removed like any other.
- They are marked with a small **Offline** badge so they are easy to tell apart
  (e.g. from a premium account with the same name).
- The "Sign in to play" launch prompt gains a discreet **Use offline account** option,
  so a first launch without a Microsoft account can create one and continue straight
  into the game.

Everything else — UI, profiles, mod loaders, modpacks, skins/capes for premium
accounts, friends/chat — is unchanged upstream behavior.

## Offline accounts

### How to add one

1. Open the account dropdown (your avatar/name in the header) or the Account Manager.
2. Click **Offline Account** under the regular **Add Account** button.
3. Type a username (3–16 characters: letters, numbers and `_`) and confirm.

The account becomes active immediately. It also appears as a choice in
*Profile settings → Preferred account*, like any Microsoft account.

### How it works

Offline accounts store no tokens. The launcher derives the account UUID exactly the
way vanilla Minecraft derives it for offline players —
`UUID.nameUUIDFromBytes("OfflinePlayer:<username>")` (MD5 with the version-3 bits set) —
and launches the game with that UUID and username. See
[`docs/OFFLINE_ACCOUNTS.md`](docs/OFFLINE_ACCOUNTS.md) for the full technical write-up.

### What works and what does not

| | Microsoft account | Offline account |
| --- | --- | --- |
| Launch singleplayer | ✅ | ✅ |
| Join offline-mode (`online-mode=false`) servers | ✅ | ✅ |
| Join premium (online-mode) servers | ✅ | ❌ (rejected by the server — expected) |
| Multiple accounts, switching, per-profile account | ✅ | ✅ |
| NoRisk friends, chat and voice | ✅ | ❌ (needs a NoRisk sign-in) |
| Skins & capes management | ✅ | ❌ (needs a premium account) |
| NoRisk packs / cosmetics assets | ✅ | ⚠️ Mods load from the local cache; no NoRisk token is passed to the game |

> **Security note:** an offline username is not authenticated — on an offline-mode
> server, anyone can claim any name, including yours. Only use offline accounts on
> servers you trust, and never rely on an offline name for identity.

## Account types

| Type | Sign-in | Stored secrets | Token refresh |
| --- | --- | --- | --- |
| Microsoft (`Sisu` / `Direct`) | Microsoft OAuth (in-app window or browser) | Minecraft + Microsoft refresh tokens, NoRisk token | Automatic |
| Review | Review code against the NoRisk staging backend | NoRisk token only | Automatic |
| Offline (new in this fork) | None — username only | None | Never (nothing to refresh) |

All types share the same account list, switching, and per-profile selection.
Existing `accounts.json` files from upstream load unchanged; offline accounts are
stored in the same file with `auth_flow: "Offline"`.

## Features

Everything from upstream NoRisk Client v0.6.33, including:

- Profiles with Fabric, Forge, NeoForge, Quilt and vanilla support
- One-click mod/modpack installation (Modrinth & CurseForge) with updates
- FPS-boosting performance mods and NoRisk packs/cosmetics for signed-in accounts
- Skin and cape management, friends, chat and voice for signed-in accounts
- Sandboxed launching for untrusted mods, crash reporting, and more

## Getting started

### Prerequisites

- **Node.js** v20.19 or higher — [Download here](https://nodejs.org/en/download)
- **Yarn** package manager — `npm install -g yarn`
- **Rust** (latest stable) — [Install here](https://www.rust-lang.org/tools/install)
- Your platform's [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/)
  (WebView2 on Windows, Xcode tools on macOS, the usual `webkit2gtk` stack on Linux)

### Clone and install

```bash
git clone https://github.com/behindofficial/Norisk-client-offline.git
cd Norisk-client-offline
yarn install
```

### Run in development mode

```bash
yarn tauri dev
```

### Build for production

```bash
yarn tauri build
```

### Running the tests

Frontend (node test runner):

```bash
yarn test:ui
```

Backend (Rust). The `minecraft` suite includes the offline-account tests
(`tests/minecraft/offline_account.rs`):

```bash
cd src-tauri
cargo test --test minecraft
cargo test            # full Rust test suite
```

## Project structure

```text
src/                    React + TypeScript frontend (UI, stores, services)
src/components/account/ Account UI — Microsoft flow, account manager,
                        username setup, and the offline account modal
src-tauri/src/          Rust backend (Tauri commands, auth, launcher)
src-tauri/src/minecraft/auth/  Account model & sign-in flows
                        (Microsoft SISU/Direct, Review, Offline)
src-tauri/crates/       Internal crates (ipc, logging, voice, capture, …)
src-tauri/tests/        Rust integration tests, grouped by area
tests/                  Frontend unit tests (node --test)
docs/                   Project documentation (see below)
packaging/              Platform packaging (e.g. Flatpak)
scripts/                Build helper scripts (icons, native deps)
changelogs/             Upstream release changelogs
```

## Local backend (development)

Debug builds can talk to a locally running backend instead of production/staging:

```bash
NRC_API_BASE=http://127.0.0.1:47180/api/v1 yarn tauri dev
```

`NRC_API_BASE_<SERVICE>` points a single service (first path segment, e.g. `LAUNCHER`,
`MCREAL`, `COSMETICS`, `CORE`, `FRIENDS`, `PAYBACK`) at another base and wins over
`NRC_API_BASE`; every other service stays on production/staging:

```bash
NRC_API_BASE_COSMETICS=http://127.0.0.1:8083/api/v1 NRC_API_BASE_LAUNCHER=http://127.0.0.1:<port>/api/v1 yarn tauri dev
```

Each environment signs device tokens with its own `DEVICE_JWT_SECRET`, so a service
you run locally only accepts tokens from a local launcher-backend: override `LAUNCHER`
together with the service you test. Authenticated calls to the remaining prod services
will then return 401, public ones keep working.

`NRC_WS_BASE` sets the live websocket base (default: derived from the resolved HTTP
base of the `launcher`/`mobile` service). Active overrides are logged at startup.
Release builds ignore these variables.

*(Inherited unchanged from upstream.)*

## Skipping the first-start questions

Automated tests in a fresh installation can start without the terms, analytics,
welcome and ads questions:

```bash
NRC_LAUNCHER_DIR=/tmp/nrc-launcher NRC_SKIP_FIRST_RUN=1 yarn tauri dev
```

Nothing is accepted or stored, so analytics and ads stay off. It only works together
with an absolute `NRC_LAUNCHER_DIR`; release builds ignore both variables.

*(Inherited unchanged from upstream.)*

## Documentation

- [`docs/OFFLINE_ACCOUNTS.md`](docs/OFFLINE_ACCOUNTS.md) — offline accounts in depth:
  user guide, how the UUID is derived, data model, launch flow, feature matrix,
  security notes, and troubleshooting.
- [`THIRD_PARTY_ICONS.md`](THIRD_PARTY_ICONS.md) — third-party icon attribution.

## Contributing

Found a bug or want to improve this fork? Open an issue or pull request in this
repository. For upstream bugs/features unrelated to offline accounts, please use the
[upstream issue tracker](https://norisk.gg/issues) so the original team sees them.

When contributing code, please keep changes consistent with the surrounding style —
reuse existing UI components (`Modal`, `Button`, `SearchStyleInput`, …) rather than
introducing parallel ones, and add tests next to the existing test suites
(`src-tauri/tests/…`, `tests/…`).

## License

This code is originally forked and still uses a small amount of code from
[LiquidLauncher](https://github.com/CCBlueX/LiquidLauncher), and is a fork of
[NoRiskClient/noriskclient-launcher](https://github.com/NoRiskClient/noriskclient-launcher).

Therefore, this project is subject to the
[GNU General Public License v3.0](LICENSE). This only applies to source code located
directly in this repository. During the development and compilation process, additional
source code may be used to which we have obtained no rights; such code is not covered
by the GPL license.

You may use this project entirely or partially for free and even commercially.
However, please consider the following:

- **You must disclose the source code of your modified work and the source code you
  took from this project. This means you are not allowed to use code from this
  project (even partially) in a closed-source (or even obfuscated) application.**
- **Your modified application must also be licensed under the GPL.**

Do the above and share your source code with everyone; just like we do.
