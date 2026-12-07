import type { Collection } from 'dexie';
import type { HistoryTable, StoredHistoryEntry } from '@/modules/Db/Db';
import type { HistoryEntry, HistorySaveItem } from '@/modules/HistoryItem';
import AbstractRepo from './AbstractRepo';

/** An entry, with its database id once it has one. */
type Entry = HistoryEntry & { id?: number };

/**
 * One entry from two records of the same work: the later visit's details
 * where it has them, and the later of each timestamp. Keeps the stored
 * record's `id`.
 */
function mergeEntries(a: Entry, b: Entry): Entry {
  let [older, newer] = (b.visited_at || 0) >= (a.visited_at || 0) ? [a, b] : [b, a];
  let merged: Entry = Object.assign({}, older, { id: a.id ?? b.id });

  (Object.keys(newer) as (keyof Entry)[]).forEach(key => {
    if (newer[key] !== undefined && newer[key] !== '') {
      (merged as Record<keyof Entry, unknown>)[key] = newer[key];
    }
  });
  let downloaded_at = Math.max(a.downloaded_at || 0, b.downloaded_at || 0);

  merged.visited_at = Math.max(a.visited_at || 0, b.visited_at || 0);

  if (merged.id === undefined) {
    delete merged.id;
  }

  if (downloaded_at) {
    merged.downloaded_at = downloaded_at;
  } else {
    delete merged.downloaded_at;
  }

  return merged;
}

class HistoryRepo extends AbstractRepo<StoredHistoryEntry, number, HistoryEntry> {
  static instance?: HistoryRepo;

  constructor(table: HistoryTable, { max }: { max: number } = { max: 10000 }) {
    super(table, { max });
  }

  static getDefault(table: HistoryTable): HistoryRepo {
    if (!HistoryRepo.instance) {
      HistoryRepo.instance = new HistoryRepo(table);
    }

    return HistoryRepo.instance;
  }

  /**
   * Newest visit first. Insertion order would list a revisited or imported
   * entry by when it was stored, not when it was visited.
   */
  byLatestVisit(): Collection<StoredHistoryEntry, number, HistoryEntry> {
    return this.table.orderBy('visited_at').reverse();
  }

  async paginate(
    collection: Collection<StoredHistoryEntry, number, HistoryEntry>,
    page: number,
    count: number
  ): Promise<StoredHistoryEntry[]> {
    let offset = (page - 1) * count;

    if (offset > 0) {
      collection = collection.offset(offset);
    }

    return await collection.limit(count).toArray();
  }

  async getItems({ page, count = 20 }: { page: number; count?: number }): Promise<StoredHistoryEntry[]> {
    return await this.paginate(this.byLatestVisit(), page, count);
  }

  async searchItems({
    query,
    page,
    count = 20
  }: {
    query: string;
    page: number;
    count?: number;
  }): Promise<StoredHistoryEntry[]> {
    let collection = this.byLatestVisit().filter(item => {
      return (item.title.indexOf(query) > -1 || (item.userName && item.userName.indexOf(query) > -1)) as boolean;
    });

    return await this.paginate(collection, page, count);
  }

  /**
   * Adds, then drops the least recently visited entries over the cap.
   */
  async addItem(data: HistoryEntry): Promise<void> {
    await this.table.add(data);
    await this.trim();
  }

  /**
   * Deletes everything after the newest `max` rather than counting an excess,
   * so two trims racing each other can't both delete the same overflow.
   */
  async trim(): Promise<void> {
    await this.byLatestVisit().offset(this.max).delete();
  }

  /**
   * Every entry, newest visit first, without the database id, in the shape
   * importItems reads back.
   */
  async exportItems(): Promise<HistoryEntry[]> {
    return (await this.byLatestVisit().toArray()).map(({ id, ...item }) => item);
  }

  /**
   * Writes already-converted entries in one transaction. An entry whose work
   * is already stored, or that appears twice, is merged rather than
   * duplicated (`uid` is unique). Trims to the cap afterwards.
   */
  async importItems(items: HistoryEntry[]): Promise<void> {
    let byUid = new Map<string, Entry>();

    items.forEach(item => {
      let seen = byUid.get(item.uid);
      byUid.set(item.uid, seen ? mergeEntries(seen, item) : item);
    });

    await this.table.db.transaction('rw', this.table, async () => {
      let stored = await this.table
        .where('uid')
        .anyOf([...byUid.keys()])
        .toArray();

      stored.forEach(entry => byUid.set(entry.uid, mergeEntries(entry, byUid.get(entry.uid)!)));

      await this.table.bulkPut([...byUid.values()]);
    });

    await this.trim();
  }

  async saveItem(item: HistorySaveItem): Promise<void> {
    let data: Omit<HistoryEntry, 'visited_at'> & { visited_at?: number } = {
      uid: item.uid,
      title: item.title,
      url: item.url,
      cover: item.cover,
      userName: item.userName,
      type: item.type,
      r: item.r
    };

    if (item.visited_at) {
      data.visited_at = item.visited_at;
    }

    if (item.downloaded_at) {
      data.downloaded_at = item.downloaded_at;
    }

    let foundItem = await this.getItem({ uid: item.uid });

    if (!foundItem) {
      if (data.downloaded_at) {
        data.visited_at = data.downloaded_at;
      }

      await this.addItem(data as HistoryEntry);
    } else {
      await this.table.update(foundItem.id, data);
    }
  }
}

export default HistoryRepo;
