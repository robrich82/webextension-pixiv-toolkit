import Dexie, { type Table } from 'dexie';
import type { HistoryEntry } from '@/modules/HistoryItem';
import HistoryRepo from './Repository/HistoryRepo';
import TrackedErrorRepo from './Repository/TrackedErrorRepo';

/** A `histories` row: the entry and the id Dexie gave it. */
export type StoredHistoryEntry = HistoryEntry & { id: number };

/** A `tracked_errors` row. */
export interface TrackedError {
  id: number;
  /** What was caught, as IndexedDB cloned it: an Error keeps its `name` and `message`. */
  error: unknown;
  /** Milliseconds since the epoch. */
  created_at: number;
}

export type HistoryTable = Table<StoredHistoryEntry, number, HistoryEntry>;

export type TrackedErrorTable = Table<TrackedError, number, Omit<TrackedError, 'id'>>;

type Database = Dexie & { histories: HistoryTable; tracked_errors: TrackedErrorTable };

class Db {
  static instance?: Db;

  database: Database;

  constructor() {
    this.database = new Dexie('PixivToolkitDatabase') as Database;
    this.database.version(1).stores({
      histories: '++id,&uid,title,userName,cover,url,type,r,downloaded_at,visited_at',
      tracked_errors: '++id,error,created_at'
    });
  }

  static getDb(): Db {
    if (!Db.instance) {
      Db.instance = new Db();
    }

    return Db.instance;
  }

  historyRepo(): HistoryRepo {
    return HistoryRepo.getDefault(this.database.histories);
  }

  trackedErrorRepo(): TrackedErrorRepo {
    return TrackedErrorRepo.getDefault(this.database.tracked_errors);
  }
}

export default Db;
