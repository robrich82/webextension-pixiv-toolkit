// Globals the extension pages load as classic <script>s from lib/ (scripts/build.mjs) instead of importing.

/**
 * downloads.html loads lib/jszip.min.js; importing jszip would bundle it a second time. Declared
 * here rather than from jszip's types, whose `/// <reference types="node" />` would give every
 * page Node's globals (`Buffer`, `process`, a `setTimeout` that returns a `Timeout`).
 */
declare class JSZip {
  file(name: string): JSZip.JSZipObject | null;
  file(name: string, data: Blob | ArrayBuffer | Uint8Array | string, options?: { date?: Date }): this;
  loadAsync(data: Blob | ArrayBuffer | Uint8Array): Promise<this>;
  generateAsync(options: { type: 'blob' }): Promise<Blob>;
}

declare namespace JSZip {
  interface JSZipObject {
    async(type: 'uint8array'): Promise<Uint8Array>;
  }
}

// TypeScript 7 can't read .vue files; vue-tsc checks them, and this lets .ts files import them meanwhile (#532).
declare module '*.vue' {
  import type { DefineComponent } from 'vue';
  const component: DefineComponent;
  export default component;
}

/**
 * Firefox's extension API, beside the `chrome` it also provides. On Chrome only the extension pages
 * set it (from `chrome`), so the background and the content scripts must not rely on it. Converted
 * code imports `@/modules/Extension/browser` instead of reaching for this.
 */
declare var browser: typeof chrome | undefined;

/**
 * Set by src/core/global.ts from the build's PRESET_BROWSER, in the bundles that import it (the pages
 * and the content scripts). Unset in the background and workers, where reading it throws: use
 * PRESET_BROWSER there.
 */
declare var $_browser: 'firefox' | 'default' | undefined;

interface Window {
  /**
   * The running Application in the content scripts and the download manager. Only what this batch's
   * code reads; the content-script and options batches of #531 widen it (`resource`, say).
   */
  $app?: {
    /** Unset in the content scripts until storage has loaded. */
    settings?: import('@/modules/GlobalSettings').StoredSettings;
  };
}

/** lib/locales.js, built from src/modules/Locales.ts, which the pages load as a classic <script>. */
declare module 'locales' {
  const locales: typeof import('@/modules/Locales').default;
  export default locales;
}
