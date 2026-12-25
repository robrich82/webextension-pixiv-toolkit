# Tests

`mise run test` runs Vitest over every `*.spec.{js,ts}` under `test/`, with coverage
collected from `src/**/*.{js,mjs,ts,mts,vue}` (declaration files aside). `vite.config.mjs` defines two projects:
`unit` (everything under `test/` except `test/components/`, in the `node`
environment, see below for why; two specs, `Downloader` and `decrypteImage`, opt into jsdom) and `components` (`test/components/**/*.spec.{js,ts}`,
under `jsdom`, covered in its own section further down). Vite transforms both
specs and sources, so everything is ESM.

`resolve.alias` mirrors the build's aliases (`scripts/build.mjs`), so a spec can
import source files by the same `@/` and `@@/` paths the source itself uses. It
also stands in for the build's `locales` global, and `define` sets
`PRESET_BROWSER` to `chrome` and, as the build does, `__THIRD_PARTY_VERSIONS__`
from `scripts/thirdPartyVersions.mjs`.

To run a subset, use `pnpm exec vp test run <spec>` or `--project components`.
Coverage is always on, and a subset run fails the floors below, so add
`--coverage.enabled=false`.

## The coverage floor

`coverage.thresholds` in `vite.config.mjs` fails the run — and so CI, which just
calls `mise run test` — when coverage drops below where it already is. It is a
ratchet, not a target: the numbers are set a hair under the current ones, so
nothing can quietly regress, and they get raised whenever a change clears them
by a useful margin.

The tested parts of `src` each get their own glob, because one global number
would let a well-tested directory pay for an untested one; the config lists
them. A glob pools its files into one number unless it sets `perFile: true`,
and its files still count toward the global floor, so the global floor is the
whole-repo number. A key that matches no file passes silently, so rename the
key when you move or rename the file it names.

A PR that adds a large untested file will trip the global floor. That is the
mechanism working: either cover the file or, if the change genuinely cannot be
tested yet, lower the floor in the same PR and say why.

## The extension API double

`src/modules/Extension/browser.ts` hands back whichever `chrome`/`browser`
global the extension is running against. Under test there is no such global, so
anything touching `browser.storage`, `browser.runtime`, `browser.downloads` or
`browser.tabs` was untestable.

`test/doubles/browser.ts` is an in-memory stand-in, and `resolve.alias` in
`vite.config.mjs` points `@/modules/Extension/browser` at it. A spec gets it
just by importing the code under test — there is no per-spec `vi.mock` call:

```js
import browser from './doubles/browser';
import FileSystem from '@/options_page/modules/FileSystem';

test('downloads under the formatted name', async () => {
  await FileSystem.getDefault().saveFile({ url, filename: '12345_sunset.png' });

  expect(browser._fake.lastDownload()).toMatchObject({ filename: '12345_sunset.png' });
});
```

What it covers: `storage.local` with working `onChanged` events, `runtime`
messaging (`sendMessage`/`onMessage`) and ports (`connect`/`onConnect`),
`downloads` including `onDeterminingFilename`, `onChanged`, `onErased`,
`search` and `erase`, `tabs`, `i18n`, `action`,
`permissions`, `notifications`, `windows.update`, `cookies.getAll` and
`declarativeNetRequest`'s session rules. `webRequest` is absent
because nothing in `src` uses it.

Two behaviours of the real APIs are reproduced on purpose, because the codebase
depends on both:

- Every async call returns a promise **and** invokes an optional trailing
  callback. `SettingService` wraps callbacks in promises while `DownloadService`
  awaits the same kind of call directly.
- `runtime.onConnect`, port messages and disconnects are dispatched on a later
  tick, in order, as the browser does, so a port that posts immediately cannot
  out-run the listeners the other side attaches in `onConnect`. Specs that use
  a port need `await browser._fake.flush()` before asserting, or
  `await vi.advanceTimersByTimeAsync(0)` under fake timers, where `flush()` hangs.

Every API is a `vi.fn`, so calls can be asserted with the usual matchers, and
the stored state — `storage.local.items`, `downloads.items`, `tabs.items`,
`runtime.ports`, `cookies.items`, `declarativeNetRequest.sessionRules` — is
readable directly.

### Setting up and driving the fake

Test-only controls live under `browser._fake`, away from the real API surface:
`reset()`, `flush()`, `addTab()`, `setCurrentTab()`, `setUILanguage()`,
`setManifest()`, `setLastError()`, `determineFilename()`, `lastDownload()`,
and `changeDownload()`, which sets a download's fields and fires
`downloads.onChanged`. `finishDownload()`, `pauseDownload()` (the Firefox
shape: `interrupted` and `paused`) and `resumeDownload()` are built on it.
`state` is the fake's own internal store (manifest, granted permissions, tab
and window counters); a few specs reach into it directly — e.g.
`browser._fake.state.grantedPermissions = {...}` — where no dedicated setter
exists yet.

`test/setup/extensionGlobals.ts` runs `reset()` before every test, so a spec
starts with empty stores, no listeners and no recorded calls. That file also
assigns the same fake to the `chrome`, `browser`, `self` and `window` globals,
for the code that reaches for them directly — `chrome.i18n.getUILanguage()` in
`UIApplication.ts` and `downloads.ts`, `window.chrome` in
`modules/Browser/Browser.ts`.

### Singletons

Most services are singletons that register their listeners in the constructor,
and `reset()` clears those listeners. A spec that needs a live listener should
clear the instance first:

```js
beforeEach(() => {
  SettingService.instance = undefined;
  service = SettingService.getService();
});
```

### Why not an off-the-shelf mock

Both candidates were installed and probed against what this codebase actually
needs. Results, `jest-webextension-mock` 4.2.0 and `sinon-chrome` 3.0.1 via its
`sinon-chrome/webextensions` entry:

| | `jest-webextension-mock` | `sinon-chrome/webextensions` |
| --- | --- | --- |
| `get` after `set` | returns what was stored | `undefined` — no state |
| promise **and** callback on one call | one or the other: a callback makes the call return `undefined` | neither; stubs return `undefined` |
| `storage.onChanged` fires on a write | no — spy only, and no trigger helper | no — but `.trigger()` fires it by hand |
| `runtime.connect` port pairs | port object, but unpaired: `onConnect` never fires and `postMessage` delivers nothing | `connect()` returns `undefined` |
| `runtime.sendMessage` reaches `onMessage` | yes | no |
| `downloads.download` | spy, records the request | stub, records the request |
| `tabs.get` | yields `{}` — no tab store | `undefined` |

`sinon-chrome` is a stub library by design: you script each call with
`.returns`/`.yields` and fire events with `.trigger()`, so an assertion mostly
checks what the stub was told to say.

`jest-webextension-mock` gets further — its storage is genuinely stateful and
`sendMessage` is routed — but the three things this codebase leans on hardest
are the ones it does not do. `SettingService` mirrors settings into the
application through a live `onChanged` listener; `AbstractPortService` needs
a connected port pair; and `SettingService` passes
callbacks where `DownloadService` awaits the same kind of call, so both
conventions have to work on one call. Adding those on top means re-implementing
most of this file anyway, over a storage implementation we would then be half
overriding — so the fake is hand-rolled and adds no dependency.

## The v5 PouchDB store

`src/background/modules/migrateIllustHistory.ts` reads v5's PouchDB store
straight from IndexedDB; the library is not a dependency. Its specs write the store
into fake-indexeddb with `test/helpers/pouchdbV5Store.ts`: `restoreDatabases()`
recreates a real store dumped from PouchDB 7.2.2
(`test/fixtures/pouchdbV5/illustHistories.json`, regenerated by `generate.js`
beside it), and `writeStore(docs)` builds simpler ones in the same layout.
Delete them in `afterEach` with `deletePouchDatabases()`.

## Dexie repositories

Specs that touch Dexie or IndexedDB import `test/helpers/fakeIndexedDb.ts` before anything
that loads it, so they run against a real in-memory IndexedDB. The helper also
gives jsdom the `structuredClone` that fake-indexeddb needs. `Db` and each repo
are singletons: clear `Db.instance` and the repo's `instance` in `beforeEach`,
and call `Db.getDb().database.delete()` in `afterEach`.

## Downloads

Two helpers stand in for the ends of the download pipeline:

- `test/helpers/downloadFileBackground.ts` plays the background's end of the
  `DownloadFile` ports. Use it for specs about tasks and the manager. It also
  answers the manager's `download:saveFile` (`answerSaves()`, exported on its
  own too) with a real download in the fake, left `in_progress` until
  `finishDownload()`, or with nothing for a save picked by `failSaves()`. A
  spec with its own `download:saveFile` listener, the real background app
  included, must hand those saves over with `leaveSaves()`, or two answers
  race. A blob url is revoked after a `downloads.search`, so flush before
  asserting on it.
- `test/helpers/fileServer.ts` replaces `fetch` under the real background
  (`DownloadFileService` → `Download`). Use it for specs about the transfer
  itself. Its responses are real `Response`s, and an abort rejects with an
  AbortError, as the fetch spec says.

The background reads each finished file with `FileReader`, which Node lacks, so
`test/Downloader.spec.ts` stays in the `unit` project but opts into jsdom with a
`// @vitest-environment jsdom` docblock.

WEBM, MP4, MKV and MOV are encoded through WebCodecs, which Node lacks. `test/UgoiraDownloadTask.spec.ts`
fakes `encodeVideo`, `test/ugoiraVideoEncoder.spec.ts` covers the codec choice and frame
times with `canEncodeVideo` faked, and the e2e tests encode for real, reading the saved
video back with `test/helpers/probeVideo.mjs`.

GIF is encoded with gifenc in workers, which Node lacks. `test/UgoiraDownloadTask.spec.ts`
fakes `encodeGif`, `test/ugoiraGifEncoder.spec.ts` runs the real gifenc and the worker pool over
fake workers, `test/ugoiraGifWorker.spec.ts` runs `gif.worker.ts` over stubbed worker globals, and
the e2e tests read the saved GIF back with `test/helpers/probeGif.mjs`.

APNG works the same way: `test/ugoiraApngEncoder.spec.ts` runs the real filters, Node's own
`CompressionStream` and the muxer, and the worker pool over fake workers,
`test/ugoiraApngWorker.spec.ts` runs `apng.worker.ts` over stubbed worker globals, and
`test/helpers/probeApng.mjs` reads the saved APNG back, checking its CRCs and sequence numbers.
`test/ugoiraPngDecoder.spec.ts` checks `png.ts`, the worker's PNG frame decoder, against
`test/fixtures/png/decoder-suite.zip`. The zip holds ImageMagick-written PNGs in every colour type
and bit depth, with and without tRNS and interlacing, each beside ImageMagick's RGBA decode of it.
Node's `DecompressionStream` hands over all the output before refusing bytes after the zlib
stream, a missing checksum or a stream with no final block, and png.ts has stopped reading by
then, so the spec stubs one that refuses up front to reach the fflate fallback.
`test/ugoiraPngInflateBound.spec.ts` mocks fflate to count what the fallback pushes.
The e2e tests' `moving` fixture has a square moving over a still background, so each frame after
the first holds only the area that changed.

## DOM code, without jsdom

The `unit` project runs under the `node` test environment. `CopyStr`, the one module
in `src/modules/Util` that reaches for the DOM, is covered with a small
`document` double declared in its own spec, assigned to `globalThis` in
`beforeEach` and deleted again afterwards.

jsdom was considered and skipped for it: `execCommand('copy')` is absent there,
so a jsdom run would still be asserting against a stub, only one someone else
wrote. Component specs are a different case — see "Component tests" below,
which does use jsdom, deliberately, for the `components` project.

So the spec asserts the sequence rather than the result: that the copy node is
still in the document when `execCommand` runs. That is a real regression this
codebase could suffer, and it needs no browser to catch.

## Component tests

`test/components/**/*.spec.{js,ts}` covers the `.vue` components of the options page,
the download manager and the content scripts' in-page UI. It's the `components`
project (see above): the `jsdom` environment,
`.vue` files compiled by `@vitejs/plugin-vue`, and `@vue/test-utils@2` (the
Vue 3 major). Vuetify's components each import their own stylesheet, which
Node can't load, so `server.deps.inline` has Vite transform Vuetify instead of
handing it to Node. `test/setup/jsdomGlobals.ts` supplies the globals Vuetify
reads at import or mount time that jsdom lacks (`CSS`, `ResizeObserver`,
`visualViewport`); its comments say where each is used. It also fails any
test that raises a Vue warning, so fix the warning's cause rather than
silencing it.

### Mounting: `test/helpers/mountOptionComponent.ts`

Every options-page component reads `this.browserItems` and calls
`this.tl(...)`, both added by the global `SuperMixin` (`browserItems` resolves
`this.$root.globalBrowserItems`; `tl` wraps `this.$t`). `mountOptionComponent`
supplies both:

- `global: { plugins: [vuetify], mixins: [SuperMixin, browserItemsMixin] }` —
  a component mounted with no parent is *not* its own `$root` under
  `@vue/test-utils@2`. A global mixin's `data()` does reach that internal root,
  so `browserItemsMixin` (built fresh per `shallowMountOption()` call, closing
  over that call's `browserItems`) is what seeds it — see the comment in
  `mountOptionComponent.ts` for the full reasoning.
- `global.mocks: { $t: key => key }` — a passthrough, not a real vue-i18n
  instance, since these specs assert behaviour, not translated copy.
- `createAppVuetify()` (the same factory the two production entry points use,
  in `src/options_page/vuetify.ts`) is built once at module load and reused for
  every mount in the file. It registers Vuetify's real components, which is
  why the stubbing below matters.

`shallowMountOption` auto-stubs every Vuetify component except `v-text-field`
and the `VInput`/`VField` it is built from. A stub renders its props as
attributes, and Vue warns when one sets `prefix`, a read-only DOM property;
`v-select` and `v-textarea` have that prop too. With the real components
registered, this stubbing is what makes testing these components tractable — a
real `v-select` needs a full DOM layout pass to open, and these specs only
care about the surrounding component's own logic (`computed`, `watch`,
`created`/`beforeMount`, methods), not Vuetify's rendering. It also sets
`global.renderStubDefaultSlot: true`, because a stub's *default* slot would
otherwise swallow any descendant component nested inside a Vuetify layout tag
(e.g. a custom component inside `<v-list>`), making it unreachable via
`find`/`findComponent`. That option only reaches the default slot, though — a
component's `#title`/`#subtitle`/`#append` *named* slots (see
`option-items/*.vue`) never render under `shallowMount`, stub or not, so a
`shallowMount` spec cannot assert on that component's actual rendered markup.
Prefer `wrapper.vm.*` state for behavior, but pin a template's slot names and prop mappings (e.g. `v-select`'s `item-title`) with
one real `mountOption()` (also exported by `mountOptionComponent.ts`) per
established pattern — see `DownloadSaveMode.spec.js` for the shape. One
caveat of `renderStubDefaultSlot`: it also renders a stubbed dialog/menu's
body regardless of visibility, so a future "X is not visible" assertion needs
a real mount too, not a shallow one. That mount also needs `attachTo:
document.body`: jsdom computes no styles for a detached element, so
`isVisible()` is always true there (see `App.spec.js`).

The extension API double (`test/doubles/browser.ts`, see above) is reused
as-is: a spec imports it directly and the component's own
`@/modules/Extension/browser` import resolves to the same instance through
the alias.

jsdom does no layout and applies no real CSS, so a styling regression passes
every spec here. Check options-page styling by loading the built extension.

## End-to-end tests

`mise run test:e2e` builds `dist/chrome`, then runs Playwright over
`e2e/*.e2e.{js,ts}` (not `.spec.*`, which Vitest would claim). Each test launches
Playwright's full Chromium with `dist/chrome` loaded. `mise run --skip-deps
test:e2e` skips the build and tests whatever is in `dist/chrome`, stale or
not. The `channel: 'chromium'` in `e2e/fixtures.js` is load-bearing: without
it Playwright runs its headless shell, which can't load extensions, and
branded Chrome ignores `--load-extension`.

Pixiv is never contacted. `mockPixiv()` in `e2e/fixtures.js` answers
`www.pixiv.net`, `i.pximg.net` and the two Fanbox hosts from the route table in
`e2e/fakePixivRoutes.js`, which the Firefox suite shares, and aborts all other
http(s) requests. The table serves mapped `/ajax/...` paths from
`test/fixtures` and 404s the rest, returns a blank document for every other
`www.pixiv.net` page and a 1x1 PNG for unmapped `i.pximg.net` paths. For
Fanbox, it serves mapped `api.fanbox.cc` paths and 404s the rest, and returns
a blank document for every `www.fanbox.cc` page, setting the test's
`fanboxCookies`, which only the Firefox suite's proxy, `fakePixiv.mjs`, serves:
`mockPixiv()` refuses them, and a test that needs them overrides the `fakeSite`
fixture, as the `route` limit below describes. The fixtures also expose the extension's `serviceWorker`, for reading
`chrome.downloads` state, and its `extensionId`, for opening extension pages.

Limits worth knowing before adding a test:

- Downloads made through `chrome.downloads` fire no Playwright `download`
  event and are saved under Playwright's artifact ids, so the filename on
  disk is not the one the extension asked for. `recordSaveNames()` wraps
  `chrome.downloads.download` in the service worker to record the requested
  names, and `savedFiles()` pairs them with the files on disk.
  `decodeMedia()` loads a saved image or video in a page to prove it decodes.
- `route` sees a request before `declarativeNetRequest` changes it, so it
  can't check a header a rule adds. A test that must, overrides the `fakeSite`
  fixture to send every request through the Firefox suite's proxy, which
  records each request's Cookie header and needs `openssl`, as
  `e2e/fanbox.e2e.js` does.
- Firefox is not covered here: Playwright cannot load an extension into
  Firefox. See the next section.

### Firefox

`mise run test:e2e:firefox` builds `dist/firefox`, then runs
`e2e-firefox/*.test.{mjs,mts,ts}` against it with `node --test`. It needs
Firefox 148 or later and `openssl` 1.1.1 or later on the PATH; on Linux, the
MP4 decode checks also need the system libavcodec (`libavcodec-extra`). Firefox is
looked up at its default install location on Windows and macOS and on the PATH
on Linux; `FIREFOX=<path>` overrides. A snap Firefox can't see the temp
profile, so use the deb or a tarball. Set `HEADED=1` to watch, or
`E2E_DEBUG=1` to log the launch steps and Firefox's stderr.

- `firefox.mjs` `launch()` starts Firefox on a throwaway profile, installs the
  build as a temporary add-on over WebDriver BiDi (`bidi.mjs`, no geckodriver
  or web-ext) and drives it. A test that times out mid-launch still has its
  Firefox closed, by `closeAll()`. A Firefox that can't start child processes
  (#365) or hangs before answering BiDi (#374), both of which happen now and
  then on Windows, is replaced once.
- `fakePixiv.mjs` is an HTTPS proxy that Firefox sends every request through.
  It answers the hosts in `e2e/fakePixivRoutes.js` from its route table,
  with a throwaway self-signed certificate that `acceptInsecureCerts` lets
  Firefox accept, and refuses every other host. A proxy, because the download manager
  page fetches the images, not the tab BiDi navigates.
- Firefox saves to a temp folder under the requested names, subfolders
  included, so a test checks real filenames and bytes. The Firefox harness's
  `savedFiles()` fails if a file lands anywhere else, a download is
  interrupted, or an extra download follows within a second.
