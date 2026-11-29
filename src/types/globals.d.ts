// Globals the extension pages load as classic <script>s from lib/ (scripts/build.mjs) instead of importing.

/** downloads.html loads lib/jszip.min.js; importing jszip would bundle it a second time. */
declare const JSZip: typeof import('jszip');

// TypeScript 7 can't read .vue files; vue-tsc checks them, and this lets .ts files import them meanwhile (#532).
declare module '*.vue' {
  import type { DefineComponent } from 'vue';
  const component: DefineComponent;
  export default component;
}
