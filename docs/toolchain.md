# Build toolchain

## Requirements

- [mise](https://mise.jdx.dev), which installs the pinned Node and pnpm and
  runs the commands (see "Tasks"); `test/miseTasks.spec.js` needs it on the PATH
- Node and pnpm within the `engines` ranges in `package.json`
- `mise.toml` pins the exact Node and pnpm versions, for local development and
  CI, and `mise.lock` pins their downloads by checksum
- `packageManager` pins the same pnpm, integrity hash included; Renovate bumps
  both pnpm pins in one PR and relocks `mise.lock` there, and
  `test/toolchainPins.spec.js` fails if the pins and the lock disagree
- `pnpm install --frozen-lockfile` to install — `pnpm-lock.yaml` is committed
  and CI installs from it. `mise deps` runs it when its inputs changed or
  `node_modules` is missing, and `mise exec` and `mise run` run it first too

Any other pnpm fetches and runs the `packageManager` version instead (pnpm's
default `pmOnFail: download`), so a stray global pnpm does no harm.

## Toolchain pinning

Every engine range carries a **lower and an upper bound**. An open-ended `>=`
would admit an untested future major silently, and the strict-engines check
could then only enforce a floor.

- **`engines.node`** — one major, the one `mise.toml` pins and CI runs. A
  wider range is a claim nothing tests, and dependencies narrow it without
  notice.
  `test/engines.spec.js` fails when a locked package's own `engines.node` stops
  admitting the whole range, since with `engineStrict` that package would fail
  the install there.
- **`engines.pnpm`** — the floor is v11, because the settings in
  `pnpm-workspace.yaml` are pnpm v11 semantics. pnpm v10 would apply a
  *different* security posture from the same file — `minimumReleaseAge`
  defaults to `0` there rather than `1440`, and `strictDepBuilds` defaults to
  `false` rather than `true`, so an undeclared build script degrades to a
  silent warning instead of failing the install. The ceiling sits below the
  next unvalidated major, as for Node.
- **`packageManager`** — the exact version plus integrity hash. Exact by
  construction, so it is the effective upper *and* lower bound wherever pnpm runs.
- `engineStrict: true` in `pnpm-workspace.yaml` extends the same check to
  dependencies. `engines.pnpm` is enforced unconditionally either way, but
  `engines.node` is only enforced *because* this is set — drop the flag
  thinking it only governs dependencies, and the Node ceiling silently stops
  being checked too, since it is the same setting doing both jobs.

**Raise a ceiling deliberately, after a green CI run on the new major — never
to get unblocked.** Deleting a ceiling converts a loud, early failure into a
silent, late one.

This is also why CI needs no step asserting its Node pin sits *inside*
`engines.node`: pnpm enforces `engines` on every install, so a `mise.toml` pin
outside the range fails the install step outright. That only catches the pin
drifting out of the range, though — it does not catch the range being widened
around an untested pin. Raising the ceiling to admit a new major while leaving
the Node pin where it is passes this check having never run on that major,
which is exactly the case the rule above asks a human to gate deliberately.
Renovate is kept out of it: `renovate.json` disables `engines` updates, so its
major bump of an exact pin fails install until someone raises the ceiling.

**`engines.npm` is `please-use-pnpm`**, a range no npm satisfies, so with
`engine-strict=true` in `.npmrc` npm refuses the install before it extracts or
runs anything.
`scripts/only-pnpm.js` can't stop npm: npm runs the root `preinstall` after
every dependency's install script, the scripts `allowBuilds` exists to gate.
It still refuses yarn and bun. pnpm ignores `engines.npm`.

## Lockfile

`pnpm-lock.yaml` is committed. Keep it out of `.gitignore`: without it every
install silently re-resolves the whole tree, and CI builds from a dependency set
nobody reviewed.

`pnpm install --frozen-lockfile` is the `npm ci` equivalent and what CI runs: it
installs exactly the locked tree and fails when `package.json` and
`pnpm-lock.yaml` disagree, so an edited range cannot quietly reach a build. It
also re-checks the locked versions against the supply-chain policies below, so
those still apply on a run that resolves nothing.

## Supply chain

`pnpm-workspace.yaml` carries the install-time security settings, and each is
set explicitly rather than inherited, so a change to a pnpm default cannot
quietly move the project's posture.

**`minimumReleaseAge: 1440`** — refuse packages published less than one day
ago. This closes the gap the caret ranges leave open: caret cannot cross a
major, but it happily takes a malicious patch the hour it lands, which is the
shape almost every compromised-maintainer incident has had. Renovate uses the
same cooldown, and `renovate.json` restores it for security-update PRs, which
Renovate otherwise exempts, so its PRs install without the exclusion below.

> **A deliberate urgent security bump will appear to fail against this**, which
> is exactly when someone is least inclined to read the docs. The fix is
> `minimumReleaseAgeExclude`, scoped to the package and version being pulled in:
>
> ```yaml
> minimumReleaseAgeExclude:
>   - 'somepkg@1.2.4'
> ```
>
> Remove the entry once the window has passed. Do **not** lower
> `minimumReleaseAge` further to get an install through — that silently drops
> the protection for every other package in the tree, and a rushed patch is the
> single worst moment to do that.

**`allowBuilds`** — dependency lifecycle scripts are denied by default in pnpm,
and the install *fails* if a package wants to build and is not named in this
map. So the map is a decision log rather than a list of exceptions: both
packages in the tree that declare install scripts are named, and both are
denied.

| Package | Why it is denied |
| --- | --- |
| `@parcel/watcher` | native file watching for `sass --watch`. Unreachable — Vite does the watching here. |
| `fsevents` | macOS-only file watching for Vite's dev server, which `vitest run` never starts. The tarball ships a prebuilt binary, so its `node-gyp rebuild` is redundant anyway. Skipped on Windows and Linux, so only a Mac install would fail without the entry. |

It applies to local installs and CI alike. Adding a `true` here is a security
decision, not a way to clear a failed install — it means a dependency
has started wanting to execute code on every machine that installs this project.

**`blockExoticSubdeps: true`** — transitive dependencies must come from the
registry, never a git repository or a tarball URL. This is pnpm's default,
pinned so it survives a default flip.

**`trustPolicy: no-downgrade`** — fail the install when a package's trust level
drops relative to earlier releases, which is what a maintainer takeover tends to
look like. Add an exclusion only for a confirmed false positive, pinned to the
exact version. The one there now is `tsrs`, the exact version vite-plus pins,
which pnpm calls a possible takeover. Every tsrs release since 0.12 is
trusted-published with provenance (from maschwenk/tsrs up to 0.15, and
oxc-project/tsrs since 0.16), but the name's 2024 versions came from another npm
account. Remove the entry when vite-plus moves to
another tsrs, and check that version's provenance before excluding it too.

`namedRegistries` is not used: everything here comes from the public npm
registry, so there is nothing to pin to a *different* one, and the setting is
deprecated as of pnpm 11.23.0 in favour of a `prefix` under `registries`.

pnpm's strict, non-flat `node_modules` also removes phantom-dependency
reachability — code can only import what is actually declared — which is a
guarantee npm's flat tree cannot offer at all.

## Version ranges

Almost every dependency sits on a caret range, and that is deliberate: caret
never crosses a major, so a plain `pnpm install` cannot pull in a breaking
release on its own. The `0.x` pins are tighter still — caret on a `0.x`
version locks the *minor*, so `fflate: ^0.8.3` resolves
`>=0.8.3 <0.9.0`.

`typescript` is exact-pinned: a new release can report new errors from
`mise run typecheck`, so each bump is its own Renovate PR ("TypeScript" below).

The committed lockfile is the second layer, and `minimumReleaseAge` is the
third: caret bounds *which* versions are admissible, the lockfile fixes which
one is actually installed, and the cooldown keeps a brand-new release out of the
resolution step in the first place.

That leaves ordinary drift *inside* the ranges, which is what `pnpm update` is
for: it moves the lockfile and nothing else. `pnpm audit --fix` is the
advisory-driven equivalent; note it edits `overrides` in `pnpm-workspace.yaml`
rather than bumping ranges, so read its diff before committing it.

The one thing to avoid is `pnpm add <pkg>` with no version specifier. That
resolves to latest and rewrites `package.json` to the new major's caret,
updating the lockfile in the same step, so `--frozen-lockfile` will not catch
it — the two files agree, they are just both wrong. No setting prevents this:
`save-exact` only changes the notation, writing `8.0.1` where the caret would
have gone. Name the version you want, and let the `package.json` diff carry the
decision.

## Tasks

The commands are `[tasks]` in `mise.toml`, and `mise tasks` lists them.
`test/miseTasks.spec.js` checks them through the real mise.

## TypeScript

`mise run typecheck` checks without emitting anything: Vite strips the types
when it builds. Every project is `strict`, and `erasableSyntaxOnly` keeps to
syntax that stripping removes whole (no enums, namespaces or parameter
properties). `allowJs` with `checkJs` off lets JavaScript that hasn't been
converted yet (#531) import and be imported unchecked.

`tsconfig.json` only lists the projects, one per runtime; each extends
`tsconfig.base.json`, and editors find the `@`/`@@` aliases through them:

| Project | Covers | Globals |
| --- | --- | --- |
| `tsconfig.app.json` | `src`, except `src/statics` and the workers | DOM, `chrome` (`@types/chrome`), `src/types` |
| `tsconfig.worker.json` | `src/**/*.worker.*` | WebWorker, the build defines |
| `tsconfig.test.json` | `test`, except the worker specs | DOM, `chrome`, Node, `src/types` |
| `tsconfig.test-worker.json` | `test/**/*Worker.spec.*`, which import a worker | WebWorker, Node, the build defines |
| `tsconfig.node.json` | `scripts`, `e2e-firefox` | Node |
| `tsconfig.e2e.json` | `e2e`, the root `*.config.*` | DOM (for `page.evaluate`), Node |

No `@types` package loads unless a project's `types` names it. `@types/node`
stays on the major of the Node in `mise.toml`, which `test/toolchainPins.spec.js`
checks; Renovate leaves its majors to the PR that bumps Node. Vitest's globals
join the test projects with the batch that converts the specs.

tsc checks each file a spec imports under the spec's project as well as its
own, so the test projects carry the globals of the projects they import from,
plus Node's. Node's `setTimeout` and `setInterval` overloads then win, and
return a `Timeout`: type a timer id in `src` as `ReturnType<typeof setTimeout>`,
not `number`. A spec that imports a worker goes in `tsconfig.test-worker.json`,
by its `*Worker.spec.*` name, so its helpers can't use the DOM's globals.

`tsconfig.node.json` is `nodenext`, and with no `"type"` in `package.json` a
`.ts` there is CommonJS, which `verbatimModuleSyntax` won't let use
`import`/`export`. Convert the scripts and the Firefox suite to `.mts`.
`tsconfig.e2e.json` is `module: preserve`, since Playwright and Vite load those
files through their own transforms, so `.ts` works there, except in a file the
Firefox suite imports too (`e2e/fakePixivRoutes`, the `test/helpers/probe*`
files): Node loads those, so they are `.mts` and do without the DOM's globals.

`src/types` declares what the build or the pages provide without an import:
the `define`s from `scripts/build.mjs`, the `lib/` globals and `.vue` modules.
`JSZip` is declared by hand: jszip's own types reference Node's, which would
give every page `Buffer` and `process`; `src/types/noNodeGlobals.ts` fails
the check if anything does.

TypeScript 7, the `typescript` devDependency, runs `tsc -b` and the editors'
language server (`tsc --lsp`). It has no JavaScript compiler API, so vue-tsc
can't run on it: the `.vue` files go through vue-tsc on TypeScript 6
(`@typescript/typescript6`), started by `scripts/vue-tsc.mjs` because
vue-tsc otherwise loads the project's own `typescript`. A pnpm override can't
change that: vue-tsc takes `typescript` as a peer dependency. #532 moves the
`.vue` files to TypeScript 7 once Vue Language Tools' content mappers are
stable. A typescript-language-server setup needs a TypeScript 6 of its own,
since TypeScript 7 ships no tsserver.

`tsc -b --force` rebuilds every project on each run. With `noEmit`, its
up-to-date check looks only at a project's root files, so a change to a module
a worker imports could pass unchecked.

## Vite+

Builds and tests run on [Vite+](https://viteplus.dev) (`vite-plus`, the `vp`
CLI). `vite.config.mjs` is its config, and holds the Vitest config. The
`catalog` in `pnpm-workspace.yaml` pins `vite-plus` with the `vite`
(`@voidzero-dev/vite-plus-core`), `vitest` and `@vitest/coverage-v8` versions
it ships, and the `vite@*` and `vitest@*` overrides make every dependency
resolve to those, so there is one copy of each. Renovate bumps only
`vite-plus`; copy the versions it pins into the catalog in that PR, which
`test/toolchainPins.spec.js` fails without. Code imports `vite-plus`, not `vite`
or `vitest`.

The `test` task is `vp test run`. The build stays a script: `vp build` builds
one config, and `scripts/build.mjs` builds five targets with different
externals into one directory, after copying the statics and the manifest. It
calls Vite+'s `build()` the way it called Vite's.

mise owns Node and pnpm, so `vp env` and `vp`'s package-manager commands go
unused, and `vp migrate` ran with `--no-hooks --no-agent --no-editor`. It also
added `minimumReleaseAgeExclude` entries for the Vite+, Oxc and Vitest
packages; those were removed, so the one-day cooldown applies to them too.

Vite+ has no telemetry. Its network use is the package registry, a preview
registry used only for unreleased `0.0.0-*` builds, and `vp run`'s remote task
cache, which is off unless `VP_REMOTE_CACHE`, `VP_REMOTE_CACHE_URL` or a
`run.cache.remote.url` config sets it (`vp run` isn't used here).

`mise run lint` is `vp check --deny-warnings`: Oxlint, configured by the
`lint` block in `vite.config.mjs`, with Oxlint's default rules plus the
exceptions commented there. Every warning fails it, locally and in CI's `lint`
job. It skips what any `.gitignore` lists, so `scripts/ciChanges.mjs` runs
`lint` for a `.gitignore` change.

`vp check` also fails on any file Oxfmt would reformat, and `mise run fmt`
(`vp fmt`) rewrites them. The `fmt` block in `vite.config.mjs` keeps the
existing style (single quotes, no trailing commas, 120 columns) and formats code
only; its `ignorePatterns` list what it skips. Indentation and line endings come
from `.editorconfig`, so `scripts/ciChanges.mjs` runs `lint` for a change to it.
`git blame --ignore-revs-file .git-blame-ignore-revs` skips the reformat commit,
as GitHub's blame does on its own.

`eslint` and `eslint-plugin-compat` are not a source linter. They drive the
bundle API floor check (`test/helpers/bundleApiFloor.js`) over the built
bundles. Oxlint can load eslint-plugin-compat as a JS plugin (`jsPlugins`), and
it reports the same APIs in a file it reads, but it can't replace ESLint here:

- Oxlint never lints a file whose name contains `.min.`, `-min.` or `_min.`,
  even one named on the command line, and has no option to turn that off. The
  vendor files in `lib/` (`dexie.min.js`, `jszip.min.js`) are the ones Vite
  doesn't lower, and Dexie's `navigator.userAgentData` (Firefox 130) is the
  check's only current report.
- ESLint parses at `ecmaVersion: 2023` and reports a file with newer syntax
  (such as a `/v` regex) as a parse error. Oxlint parses the latest syntax and
  reports nothing.

Dropping `eslint` wouldn't remove it from the install anyway: `web-ext` brings
its own through `addons-linter`.

## Build

`scripts/build.mjs` builds each target with Vite+. Vite lowers syntax to its
`build.target`, in dependencies too, but adds no language polyfills (only its
own modulepreload one).

## browserslist

Targets are `chrome >= 111` / `firefox >= 130`. Chrome's is set by Vuetify
(#347, #354), and Firefox's by WebCodecs' `VideoEncoder` (Firefox 130), which
converts ugoira to video. Below Chrome 110 / Firefox 115 the options page and download manager
don't load, because @vuetify/v0 calls `Array.prototype.toSorted` at startup.
Chrome 110 loads them without Vuetify's `color-mix()` colours. Firefox below 121
rejects the `:has()` selector Vuetify finds focusable elements with, and below
128 it lacks the `@property` registrations its progress animations use.

Change them in `package.json`'s `browserslist`: `scripts/build.mjs` derives
Vite's `build.target`, the Lightning CSS targets that add vendor prefixes, and
the manifests' minimum versions from it. `test/build.spec.js` checks the
built JS and CSS against the floors (`test/helpers/bundleApiFloor.js`, whose
header lists what it can't see), so a dependency bump that uses a newer API it
knows fails `mise run test`.
Either raise the floor, or add the use to `GUARDED`/`GUARDED_COMPAT` (behind a
feature check) or `ACCEPTED` (degrades acceptably, with an issue) in that spec.

## Dependency `overrides`

These live in `pnpm-workspace.yaml`, not `package.json`. **pnpm does not read
npm's top-level `overrides` field** — if these are ever moved back there they
stop applying silently, with no error, and the advisories return.

Each entry is commented in place there. Renovate never proposes a major for
any of them (`renovate.json` disables major updates of the
`pnpm-workspace.overrides` dependency type). Each one is an advisory floor or a
compatibility pin on a deliberately chosen major, and a bot bump to the next
major hands consumers an API they never declared. Same-major updates stay
enabled, so a Renovate vulnerability alert can still raise a floor. One needs
more explanation than fits in a comment:

- **`minimatch` → `^11.0.1`, `multimatch` → `^8.0.0`.** The minimatch floor
  (GHSA-g3hv-75wg-m249) also reaches web-ext's `multimatch@6`, which does
  `import minimatch from 'minimatch'`. v11 has no default export, so
  `web-ext build` and `web-ext lint` crash on import. multimatch 8 uses the
  named export, but minimatch 11 also reads the backslashes in web-ext's
  Windows ignore patterns as escapes, so nothing is ignored and dotfiles,
  `.amo-upload-uuid` and stray zips get packed; `patches/multimatch.patch`
  restores minimatch 3's separator handling on Windows. CI never runs web-ext
  (and is Linux), so a bump that breaks either passes CI. The same default
  import makes the ESM entries of `@eslint/eslintrc` and `@eslint/config-array`
  fail to load; web-ext's eslint 9 `require()`s them, so only a future `FlatCompat`
  config would hit it.

## CI

`.github/workflows/ci.yml` is the main pipeline, running on every pull request
and on pushes to `main`. It needs no third-party signup, so it covers forks
too, and it is what puts a status check on a PR and backs the readme badge.
`.github/workflows/renovate-config.yml` runs only when `renovate.json` (or the
workflow itself) changes, and validates the config with the digest-pinned
Renovate image.

`jdx/mise-action` installs Node and pnpm exactly as local mise does, so CI runs
the same versions as local development. Because `mise.lock` exists it installs
with `--locked`, failing on a version or checksum the lock doesn't have. CI
caches mise's downloads, keyed on `mise.lock`. The pnpm store is cached with
`actions/cache`, keyed on `pnpm-lock.yaml`.

To relock by hand, run `mise lock`; it keeps the platforms already in the lock.

Each of the jobs below starts with `.github/actions/setup`, which does the
above and installs the dependencies with `mise deps`. The build, test and E2E
steps then run mise tasks:

- `test` runs the `audit` and `test` tasks.
- `build` builds for Chrome and Firefox and uploads each `dist/` directory as an
  artifact.
- `e2e-chrome` and `e2e-firefox` wait for `build`, download its artifact and run
  the Playwright and Firefox E2E suites against it with `--skip-deps`, so
  they don't rebuild (see `docs/testing.md`).

On a pull request into `main`, the `changes` job first runs
`scripts/ciChanges.mjs`, which skips the jobs whose inputs the PR doesn't
touch; a docs-only PR runs none of them. A path no rule matches runs
everything, and so does any change to the rules or to `ci.yml`, as do pushes
and PRs stacked on another branch.

When a suite starts reading a file outside its own directory, add a rule for
it. `test/ciChanges.spec.js` follows each suite's relative imports and
`path.join`/`path.resolve(__dirname, …)` reads, transitively, and fails on one
no rule covers. It can't see a path built from a variable or relative to the
working directory.

`ci` fails when any job in its `needs` failed or was cancelled; a skipped job
passes. It is the one check the `main` ruleset requires, so a job can be added
or renamed without touching the ruleset, as long as `ci`'s `needs` lists it.

The audit step reports at `moderate` but does not fail the job
(`continue-on-error`). It audits dev dependencies too, so an advisory published
overnight against a build tool would otherwise block every merge, regardless of
whether anything vulnerable ships (`pnpm audit -P` checks only what does).

A red audit step still needs clearing: `pnpm update`, an `overrides` floor, or
— when the package is abandoned and there is no fixed version —
`auditConfig.ignoreGhsas` in `pnpm-workspace.yaml`, with the reason beside it.

The `test` task is the Vitest suite; see `docs/testing.md` for how it is
configured and for the extension API double the specs run against.
