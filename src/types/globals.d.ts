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
    async(type: 'uint8array'): Promise<Uint8Array<ArrayBuffer>>;
  }
}

// TypeScript 7 can't read .vue files; vue-tsc checks them, and this lets .ts files import them meanwhile (#532).
// The instance is `any`, so a spec can read what a component declares through `wrapper.vm`.
declare module '*.vue' {
  import type { DefineComponent } from 'vue';
  const component: DefineComponent<{}, {}, any>;
  export default component;
}

/** Stylesheets, imported for their side effect: Vite bundles them. */
declare module '*.scss' {}
declare module '*.css' {}

/** An image import is a URL: a `data:` one when Vite inlines it. */
declare module '*.png' {
  const url: string;
  export default url;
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
   * The running Application in the content scripts and the download manager. Only what the
   * code reads.
   */
  $app?: {
    /** Unset in the content scripts until storage has loaded. */
    settings?: import('@/modules/GlobalSettings').StoredSettings;
    /** The content scripts' current page's resource; null or unset when the page has none. */
    resource?: import('@/modules/PageResource').PageResource | null;
  };
  /** @deprecated Always unset: Bootstrap copies `$app.settings` before storage has loaded. Nothing reads it (#622). */
  $settings?: import('@/modules/GlobalSettings').StoredSettings;
  /** The content scripts' event bus, replaced each time their UI is created. */
  $eventBus?: import('@/content_scripts/eventBus').EventBus;
  /** The content scripts' last mounted root component; not cleared on unload. */
  $extension?: import('@/content_scripts/UIApplication').RootInstance;
  /** The download manager's Application, which `downloads.ts` also sets as `$app`. Nothing reads it. */
  application?: import('@/options_page/DownloadsApplication').default;
  /** In the download manager: false at load, and true 600 ms later unless the active manager tab answered by then (#625). */
  __CURRENT_ACTIVE_DM__?: boolean;
}

/** lib/locales.js, built from src/modules/Locales.ts, which the pages load as a classic <script>. */
declare module 'locales' {
  const locales: typeof import('@/modules/Locales').default;
  export default locales;
}
