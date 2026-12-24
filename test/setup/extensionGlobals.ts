/**
 * Puts the extension API fake where non-module code expects to find it, and
 * hands every test a clean copy of it.
 *
 * Most of the source imports `@/modules/Extension/browser`, which
 * `resolve.alias` in `vite.config.mjs` already points at the fake. The rest reaches for the
 * globals directly — `chrome.i18n.getUILanguage()` in `UIApplication.ts` and
 * `downloads.ts`, `window.chrome` in `modules/Browser/Browser.ts` — and the
 * real `browser.ts` itself dereferences `self`. Under the `node` test
 * environment none of those exist, so they are defined here against the same
 * fake instance the aliased imports get.
 */
import browser from '../doubles/browser';

globalThis.chrome = browser as unknown as typeof chrome;
globalThis.browser = globalThis.chrome;
globalThis.self = globalThis as typeof self;
globalThis.window = globalThis as typeof window;

beforeEach(() => {
  browser._fake.reset();
});
