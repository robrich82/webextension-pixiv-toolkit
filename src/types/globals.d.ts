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
