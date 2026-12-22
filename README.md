# My fork of T3 Code

This is my personal fork of T3 Code. It isn't the official app. For the full README, docs and downloads, see the original repo: [pingdotgg/t3code](https://github.com/pingdotgg/t3code).

This branch is the official v0.1.17 release plus a few sidebar changes.

<img src="./.github/readme/fork-overview.png" width="100%" alt="The fork's sidebar with callouts for usage limits, Pin to top, project folders and Pin to project" />

<sub>Mockup with example projects.</sub>

## What's different

- **Boring sidebar: Arthur's version.** The Labs boring sidebar, renamed. Pinned threads sit at the top of their own project folder. Drag a pin onto another pin in the same folder to reorder them.
- **Pin to top or Pin to project.** The thread menu offers both. Which pins go on top is saved in this device's browser storage.
- **Usage limits card.** At the top of the sidebar: Claude 5h/Week or Codex usage, one line per connected machine. It refreshes every 15 minutes, when you click refresh, and right after a window resets.

## Use it

1. Open Settings → Labs and turn on **Boring sidebar: Arthur's version**.
2. Set Settings → **Project order** to **Manual**.
3. Open a thread's menu and choose **Pin to top** or **Pin to project**.

## Build the desktop app (macOS)

You need Node 26.14.0 and pnpm 12.26.0, the versions pinned in `package.json`, plus Rust. [Vite+](https://viteplus.dev/guide/) installs the pinned Node and pnpm for you.

If `node --version` or `pnpm --version` print something else, put Vite+'s versions first in your PATH:

```sh
export PATH="$HOME/.local/share/vite-plus/js_runtime/node/26.14.0/bin:$HOME/.local/share/vite-plus/fallback-bin:$HOME/.local/share/vite-plus/bin:$PATH"
```

Then build:

```sh
vp i
rm -rf release
node scripts/build-desktop-artifact.ts --platform mac --target dmg --build-version 0.1.17
open release
```

Keep `--build-version 0.1.17`. Without it the app reports 0.1.16.

Before you open it:

- **Quit the official T3 Code app first.** Both apps share `~/.t3/userdata`, so don't run them at the same time.
- **The app is unsigned.** The first time macOS blocks it, open System Settings → Privacy & Security and click **Open Anyway**.
