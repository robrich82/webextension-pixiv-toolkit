/*
 * @Author: Leo Ding <leoding86@msn.com>
 * @Date: 2024-08-01 01:14:07
 * @LastEditors: Leo Ding <leoding86@msn.com>
 * @LastEditTime: 2024-08-11 13:58:22
 * @FilePath: \webextension-pixiv-toolkit\src\modules\Db\Repository\TrackedErrorRepo.ts
 */
import type { TrackedError, TrackedErrorTable } from '@/modules/Db/Db';
import AbstractRepo from './AbstractRepo';

class TrackedErrorRepo extends AbstractRepo<TrackedError, number, Omit<TrackedError, 'id'>> {
  static instance?: TrackedErrorRepo;

  constructor(table: TrackedErrorTable, { max }: { max: number } = { max: 500 }) {
    super(table, { max });
  }

  static getDefault(table: TrackedErrorTable): TrackedErrorRepo {
    if (!TrackedErrorRepo.instance) {
      TrackedErrorRepo.instance = new TrackedErrorRepo(table);
    }

    return TrackedErrorRepo.instance;
  }

  async addItem({ error, created_at }: Omit<TrackedError, 'id'>): Promise<void> {
    await super.addItem({ error, created_at });
  }

  /**
   * Every entry, oldest first.
   */
  getItems(): Promise<TrackedError[]> {
    return this.table.toArray();
  }
}

export default TrackedErrorRepo;
