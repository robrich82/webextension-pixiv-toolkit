import type { IndexableType, Table } from 'dexie';

class AbstractRepo<T, TKey extends IndexableType, TInsert = T> {
  max: number;

  table: Table<T, TKey, TInsert>;

  constructor(table: Table<T, TKey, TInsert>, { max }: { max: number }) {
    this.table = table;
    this.max = max;
  }

  setMax(max: number): void {
    this.max = max;
  }

  async addItem(data: TInsert): Promise<void> {
    // One transaction, so a failed add keeps the rows it trimmed and
    // concurrent adds can't overshoot the cap.
    await this.table.db.transaction('rw', this.table, async () => {
      const count = await this.table.count();

      // Make room first, so the table holds at most max entries after the add.
      if (count >= this.max) {
        await this.table.limit(count - this.max + 1).delete();
      }

      await this.table.add(data);
    });
  }

  async getItem(equals: { [key: string]: IndexableType }): Promise<T | undefined> {
    return await this.table.get(equals);
  }

  deleteItem(id: TKey): Promise<number> {
    return this.table.where('id').equals(id).delete();
  }

  clear(): Promise<void> {
    return this.table.clear();
  }
}

export default AbstractRepo;
