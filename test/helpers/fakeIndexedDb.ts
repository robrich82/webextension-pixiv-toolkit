/**
 * An in-memory IndexedDB for specs that use Dexie or IndexedDB. Import it
 * before anything that loads Dexie. jsdom doesn't expose `structuredClone`,
 * which fake-indexeddb clones every value with, so component specs get it
 * from v8.
 */
import v8 from 'v8';

if (typeof globalThis.structuredClone === 'undefined') {
  globalThis.structuredClone = <T>(value: T): T => v8.deserialize(v8.serialize(value));
}

// After the polyfill: a static import would be hoisted above it.
// @ts-expect-error -- the package types only its main entry.
await import('fake-indexeddb/auto');
