# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Pixiv Toolkit is a Manifest V3 browser extension (Chrome and Firefox) that downloads illustrations, ugoira, manga, novels and Fanbox posts from Pixiv, Pixiv Comic and Fanbox. This repo is the `robrich82` fork of `leoding86/webextension-pixiv-toolkit`. Point links, issues and PRs at the fork, not upstream.

## Commands

pnpm only (`engines.npm` refuses npm, and the `preinstall` hook refuses yarn and bun). Node and pnpm are pinned in `mise.toml` and locked in `mise.lock` (run `mise lock` after changing either); pnpm is also pinned in `packageManager`, and `test/toolchainPins.spec.js` fails when they disagree. CI uses the same pins.

The commands are mise tasks in `mise.toml` (`mise tasks` lists them). `mise run` installs the pinned tools, and the dependencies when they're stale, first. Arguments after the task name are appended to its command, so mise's own flags go before it.

```bash
mise run build             # production build -> dist/chrome
mise run build:firefox     # production build -> dist/firefox
mise run dev               # watch build (dev:firefox); restart it after editing src/statics or reinstalling dependencies
mise run test              # Vitest, unit + components projects, with coverage thresholds
# Subsets need --coverage.enabled=false, or the global coverage thresholds fail the run
mise run test --coverage.enabled=false test/NameFormatter.spec.js
mise run test --coverage.enabled=false --project components
mise run test:e2e          # Playwright; builds dist/chrome first (`mise run --skip-deps test:e2e` tests the build already there)
mise run test:e2e:firefox  # node --test in real Firefox; builds dist/firefox first, prerequisites in docs/testing.md "Firefox"
mise run lint              # Oxlint and the Oxfmt check (`vp check`); a warning or an unformatted file fails it, as in CI
mise run typecheck         # tsc (TypeScript 7) on every tsconfig project, then vue-tsc (TypeScript 6) on src's .vue and .ts files
mise run fmt               # Oxfmt: format the code
```

Oxlint is the linter and Oxfmt the formatter: their configs are the `lint` and `fmt` blocks in `vite.config.mjs`, and `mise run lint` fails on any lint warning or a file Oxfmt would change (`mise run fmt` fixes those). Oxfmt formats code only, not config or prose (JSON, TOML, YAML, Markdown). `eslint` and `eslint-plugin-compat` don't lint the source; they only check the built bundles against the browserslist floor, from `test/build.spec.js`. The code is moving to strict TypeScript a batch at a time (#531): `allowJs` lets the unconverted JavaScript sit unchecked beside it, and `docs/toolchain.md` ("TypeScript") has the tsconfig projects and why `.vue` files go through vue-tsc on TypeScript 6. CI (`.github/workflows/ci.yml`) runs the `audit`, `test`, `lint` and `typecheck` tasks, both builds, the e2e tests and the Renovate config validator, skipping on a PR the jobs whose paths it doesn't touch. A suite that starts reading or importing a file outside its own directory needs a matching rule in `scripts/ciChanges.mjs`.

CI's `renovate` job validates `renovate.json` with a pinned Renovate image (`renovate-config-validator --strict`). To run it from Git Bash, prefix that `docker run` with `MSYS_NO_PATHCONV=1` and mount `"$(pwd -W):/repo:ro"`.

`mise run release:firefox` (`scripts/release-firefox.js`) builds, signs through AMO and publishes a GitHub release with `updates.json`. AMO signs a given version only once, so don't run it without being asked; the task asks for confirmation, but `--yes`, a truthy `CI` or `MISE_YES`, and the mise MCP server's `run_task` all answer it. `mise run package:chrome` (`scripts/package-chrome.mjs`) builds and zips the Chrome Web Store upload into `dist/pixiv-toolkit-chrome-<version>.zip`; the upload itself is manual. Releases go through two user-invoked skills: `/release-bump` opens the version bump PR, and once it has merged, `/release-firefox` (`.claude/skills/release-firefox/SKILL.md`) runs the pre-flight checks and the release. A PreToolUse hook (`.claude/hooks/no-mcp-release.js`) refuses a `run_task` call that would reach any `confirm` prompt; its header lists what it can't see.

## Architecture

`scripts/build.mjs` runs one Vite build per target into `dist/<platform>/`, after emptying it and copying `src/statics`, the `lib/` vendor files and the manifest. The targets:

- **background** (`src/background/`): the MV3 service worker on Chrome and an event page on Firefox.
- **content scripts** (`src/content_scripts/`): the in-page UI that is injected into Pixiv, Pixiv Comic and Fanbox.
- **options page** (`src/options_page/`): two pages, `index.html` for settings and `downloads.html` for the **download manager**.
- **popup**, plus `lib/locales.js`, which only exposes the locales as the `locales` global.

The pages and content scripts read `vue`, `vue-i18n` and `locales` (and Dexie, on the options pages) from globals that `lib/` scripts provide, rather than bundling them. The download manager also uses `JSZip` as a bare global; don't import `jszip`, or it gets bundled a second time. Give a new `lib/` `<script>` tag `vite-ignore`, like the existing ones, or Vite warns that it can't bundle it. The background bundles everything.

Aliases: `@` → `src`, `@@` → `src/options_page`. Both are mirrored in `vite.config.mjs`.

### Download flow

Since 6.0.0, downloads don't run in the content script. They run in the download manager page, which has to be open.

1. In the content script, `Detector` watches for URL changes and `PageAdapters/*` pick the site adapter. The adapter builds a resource from `src/modules/PageResource` using the parsers in `src/modules/Parser` (one folder per site).
2. `content_scripts/components/App.vue` makes sure the download manager tab is open, then sends `download:addDownload` with `resource.unpack()`.
3. The download manager (`DownloadsApplication.js` → `options_page/services/DownloadService.js`) runs the download task. Files are saved one at a time through `browser.downloads`. Ugoira WEBM, MP4, MKV and MOV are encoded through WebCodecs with Mediabunny, GIF with gifenc, and APNG with our own PNG decoder, encoder and muxer; GIF and APNG each in a pool of workers (all in `options_page/modules/UgoiraEncoders/`).

### Messaging convention

`runtime.sendMessage({ to, action: 'service:method', args })`. `to: 'ws'` routes to the background `Application.onMessage`, and anything else with an `action` routes to the download manager. Each side resolves `service` through its own `ServiceProvider`: `history` → `HistoryService`, looked up in that side's `services/index`. Long-lived channels use `runtime.connect`, routed by port name in the background `Application.onConnect` to the background service of that name, if it extends `AbstractPortService`.

Payloads must survive structured clone. Firefox throws `DataCloneError` on Vue reactive proxies, so pass them through a JSON round-trip before sending, as `content_scripts/components/App.vue` does for `download:addDownload`.

### Chrome vs Firefox

`src/statics/manifest.json` is written for Chrome. The minimum browser versions come from `browserslist` in `package.json` (`docs/toolchain.md`, "browserslist"). `scripts/manifest.mjs` rewrites the manifest for Firefox:

- `service_worker` becomes `background.scripts`
- a gecko id, a self-hosted `update_url`, `strict_min_version` and `data_collection_permissions` (none) are added
- `options_page` becomes `options_ui`
- optional permissions are folded into `permissions`, except `downloads.shelf` (unsupported on Firefox)
- `version_name` is dropped

Cross-origin fetches (for example Fanbox) are made from the background, not from content scripts. `src/modules/Extension/browser.ts` returns whichever `browser`/`chrome` global is available.

### Settings and migrations

Default settings live in `src/config/default.ts`, and `SettingService` (one on each side) mirrors `storage.local` through `onChanged`. Renaming, removing or re-shaping a stored setting needs a versioned migration in `src/background/updates/`. The `add-settings-migration` skill has the rules, and a hook points at it after each Edit or Write of `default.ts` (not after a shell edit).

`.claude/agents/` holds project reviewers such as `cross-browser-reviewer` and `settings-storage-reviewer`. Add each to a self-review or PR review whose diff touches the areas its description lists.

UI strings are in `src/statics/_locales`. `src/statics/HISTORY_<locale>` (one per locale in `histories.json`) is the Change History page. Each release adds its user-facing entries to every locale in the version bump PR, and `test/components/ChangeLog.spec.js` fails while the newest entry isn't `package.json`'s version.

## Testing

`docs/testing.md` is the reference. Key points:

- Vitest has two projects: `unit` (node environment, `test/**/*.spec.{js,ts}`) and `components` (jsdom, `test/components/**`). Playwright files are named `*.e2e.{js,ts}` so Vitest doesn't pick them up.
- `@/modules/Extension/browser` is mapped to the in-memory fake in `test/doubles/browser.js`. Its test controls are under `browser._fake` (`reset`, `flush`, `addTab`, …), and it's reset before every test. Specs that open a port need `await browser._fake.flush()`.
- Services are singletons that register listeners in their constructor. Clear `Service.instance = undefined` in `beforeEach` when a spec needs live listeners.
- `coverage.thresholds` in `vite.config.mjs` is a ratchet with per-directory floors. A new untested file can fail `mise run test`, so either cover it or lower the floor in the same PR and say why.
- A PostToolUse hook (`.claude/hooks/related-tests.js`) runs the related Vitest specs after each Edit or Write of a JavaScript, TypeScript, `.vue` or `.json` file under `src/`, `test/` or `scripts/`, or of a file its `READ_BY` table lists (a spec that starts reading a file with fs, rather than importing it, needs a row there), in whichever checkout the file is in, and skips until that checkout has had `pnpm install`. Its failures come back as hook feedback. Fix them rather than treating them as a stray run.

Other docs: `docs/toolchain.md` (build toolchain). Track open work in GitHub issues, not in `docs/`.
