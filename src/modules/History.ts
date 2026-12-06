import Db from '@/modules/Db/Db';
import type HistoryRepo from '@/modules/Db/Repository/HistoryRepo';
import type { HistoryEntry, HistorySaveItem } from '@/modules/HistoryItem';

class History {
  db: Db;

  historyRepo: HistoryRepo;

  constructor({ max }: { max: number } = { max: 10000 }) {
    this.db = Db.getDb();
    this.historyRepo = this.db.historyRepo();
    this.setMax(max);
  }

  setMax(max: number): void {
    this.historyRepo.setMax(max);
  }

  async saveItem(data: HistorySaveItem): Promise<void> {
    await this.historyRepo.saveItem(data);
  }

  async deleteItem(uid: string): Promise<void> {
    let item = await this.historyRepo.getItem({ uid });

    if (item) {
      await this.historyRepo.deleteItem(item.id);
    }
  }

  async importItems(items: HistoryEntry[]): Promise<void> {
    await this.historyRepo.importItems(items);
  }

  clear(): Promise<void> {
    return this.historyRepo.clear();
  }
}

export default History;
