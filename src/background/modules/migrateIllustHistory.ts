import type HistoryService from '../services/HistoryService';

const PREFIX = '_pouch_';
const DB_NAME = `${PREFIX}illust_histories`;
const ADAPTER_VERSION = 5;

/** A document's entry in `document-store`. */
interface DocumentMetadata {
  id: string;
  winningRev: string;
  /** `'1'` for a deleted or local document. */
  deletedOrLocal: string;
}

/** A revision in `by-sequence`: the document's fields, and its `<id>::<rev>`. */
type RevisionBody = Record<string, unknown> & { _doc_id_rev: string };

interface StoreContents {
  docs: object[];
  /** The ids of live documents whose winning revision has no body. */
  unreadable: string[];
  /** The index databases the store lists, without the prefix. */
  dependentDbs: string[];
}

interface ImportResult {
  imported: number;
  skipped: number;
}

/**
 * Moves the v5 visit history out of the PouchDB `illust_histories` store into
 * the Dexie table the History page reads, then deletes the store. Nothing has
 * written to that store since 6.0.0, so after this runs nothing reads it either.
 *
 * The store is read straight from IndexedDB, so the PouchDB library doesn't
 * have to ship. PouchDB's idb adapter (schema version 5 in the 7.2.2 that v5
 * shipped) keeps each document's metadata, including its `winningRev`, in
 * `document-store`, and revision bodies in `by-sequence`, indexed by
 * `_doc_id_rev` (`<id>::<rev>`). test/fixtures/pouchdbV5 is a real store.
 *
 * Entries that aren't usable history are skipped, and as with any import the
 * maxHistoryItems cap then drops the oldest visits. If reading or importing
 * fails, or a live document has no body, the store is kept and the error
 * logged. It does not retry: the update that runs this still completes, so a
 * failure here can't hold back later migrations.
 *
 * @returns null when reading or importing failed
 */
export default async function migrateIllustHistory(historyService: HistoryService): Promise<ImportResult | null> {
  let contents: StoreContents | null;
  let result: ImportResult;

  try {
    contents = await readStore();

    if (!contents) {
      return { imported: 0, skipped: 0 };
    }

    result = await historyService.importItems({ items: contents.docs });
  } catch (error) {
    console.error('Unable to move the v5 visit history into the History page; the PouchDB store was kept', error);

    return null;
  }

  if (contents.unreadable.length) {
    // PouchDB never drops a live document's body, so the store isn't what this reads.
    result = { ...result, skipped: result.skipped + contents.unreadable.length };
    console.error(
      'Moved the v5 visit history, but kept the PouchDB store: these entries had no body',
      contents.unreadable,
      result
    );

    return result;
  }

  console.info('Moved the v5 visit history into the History page', result);

  try {
    // As PouchDB's destroy() does: the index databases the store lists, then the store.
    await Promise.all(contents.dependentDbs.map(name => deleteDatabase(PREFIX + name)));
    await deleteDatabase(DB_NAME);
  } catch (error) {
    console.error('Moved the v5 visit history, but could not delete the old PouchDB store', error);
  }

  return result;
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/**
 * Opens the store without creating it: an open that would create the
 * database is aborted in `upgradeneeded`.
 *
 * @returns null when there is no store
 */
function openStore(): Promise<IDBDatabase | null> {
  return new Promise((resolve, reject) => {
    let missing = false;
    const open = indexedDB.open(DB_NAME);

    open.onupgradeneeded = () => {
      missing = true;
      // Set during upgradeneeded.
      open.transaction!.abort();
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = event => {
      if (missing) {
        // Stops the abort's AbortError surfacing as an uncaught error.
        event.preventDefault();
        resolve(null);
      } else {
        reject(open.error);
      }
    };
  });
}

/**
 * @returns null when there is no store
 */
async function readStore(): Promise<StoreContents | null> {
  const db = await openStore();

  if (!db) {
    return null;
  }

  try {
    if (db.version !== ADAPTER_VERSION) {
      throw new Error(`Unexpected PouchDB idb schema version ${db.version}`);
    }

    const tx = db.transaction(['document-store', 'by-sequence', 'local-store'], 'readonly');
    const [metadata, revisions, dependents] = await Promise.all([
      request<DocumentMetadata[]>(tx.objectStore('document-store').getAll()),
      request<RevisionBody[]>(tx.objectStore('by-sequence').getAll()),
      request<{ dependentDbs?: Record<string, unknown> } | undefined>(
        tx.objectStore('local-store').get('_local/_pouch_dependentDbs')
      )
    ]);
    const bodies = new Map(revisions.map(body => [body._doc_id_rev, body]));
    const docs: object[] = [];
    const unreadable: string[] = [];

    metadata.forEach(({ id, winningRev, deletedOrLocal }) => {
      // Deleted documents are marked '1'. Design docs hold pouchdb-find's index definition.
      if (deletedOrLocal === '1' || id.startsWith('_design/')) {
        return;
      }

      const body = bodies.get(`${id}::${winningRev}`);

      if (!body) {
        unreadable.push(id);

        return;
      }

      const { _doc_id_rev, ...doc } = body;

      docs.push({ ...doc, _id: id, _rev: winningRev });
    });

    return { docs, unreadable, dependentDbs: Object.keys(dependents?.dependentDbs ?? {}) };
  } finally {
    db.close();
  }
}

/**
 * Resolves once the deletion is queued if another connection holds the
 * database open; it completes when that connection closes.
 */
function deleteDatabase(name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.deleteDatabase(name);

    let queued = false;

    req.onsuccess = () => resolve();
    req.onblocked = () => {
      queued = true;
      resolve();
    };
    req.onerror = () => {
      if (queued) {
        // Nobody is awaiting the promise any more.
        console.error(`Could not delete ${name} once it was unblocked`, req.error);
      }

      reject(req.error);
    };
  });
}
