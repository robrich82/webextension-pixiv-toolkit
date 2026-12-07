import History from '@/modules/History';
import Db from '@/modules/Db/Db';
import { toHistoryItem, type HistoryEntry, type HistorySaveItem } from '@/modules/HistoryItem';
import AbstractService from './AbstractService';

/**
 * @class History service
 */
class HistoryService extends AbstractService {
  static instance: HistoryService | undefined;

  history: History;

  constructor() {
    super();

    this.history = new History();
  }

  static getService(): HistoryService {
    if (!HistoryService.instance) {
      HistoryService.instance = new HistoryService();
    }

    return HistoryService.instance;
  }

  /**
   * The settings page stores the raw field value, so this can be a string.
   */
  applyMaxHistoryItems(): void {
    let max = Number(this.application.settings.maxHistoryItems);

    this.history.setMax(Number.isInteger(max) && max > 0 ? max : 10000);
  }

  async saveItem(data: HistorySaveItem): Promise<void> {
    this.applyMaxHistoryItems();

    if (this.application.settings.notSaveNSFWWorkInHistory) {
      if (!data.r) {
        await this.history.saveItem(data);
      }
    } else {
      await this.history.saveItem(data);
    }
  }

  async itemVisit(data: HistorySaveItem): Promise<void> {
    // Unset means the default, on.
    if (data.visited_at && this.application.settings.enableSaveVisitHistory !== false) {
      await this.saveItem(data);
    }
  }

  /**
   * Only 0 ("Disable") stops recording; 2 ("Show in work only") once just hid a download-history menu entry removed in 6.0.0.
   */
  downloadHistoryDisabled(): boolean {
    return this.application.settings.enableSaveDownloadHistory === 0;
  }

  async itemDownload(data: HistorySaveItem): Promise<void> {
    if (data.downloaded_at && !this.downloadHistoryDisabled()) {
      await this.saveItem(data);
    }
  }

  deleteItem(data: { uid?: string }): Promise<void> | undefined {
    if (data.uid) {
      return this.history.deleteItem(data.uid);
    }
  }

  /**
   * Imports entries from an export file or the history backup, in either the
   * current or the v5 shape. NSFW entries are kept even with
   * notSaveNSFWWorkInHistory on: that setting is about recording visits, and
   * an import is the user's own choice.
   *
   * @param param0 `items` can be anything a file held; what isn't an array imports nothing.
   */
  async importItems({ items }: { items: unknown }): Promise<{ imported: number; skipped: number }> {
    let list: unknown[] = Array.isArray(items) ? items : [];
    // filter(Boolean) drops the nulls, which its type doesn't say.
    let valid = list.map(toHistoryItem).filter(Boolean) as HistoryEntry[];

    if (valid.length > 0) {
      this.applyMaxHistoryItems();
      await this.history.importItems(valid);
    }

    return { imported: valid.length, skipped: list.length - valid.length };
  }

  async clear(): Promise<true> {
    await this.history.clear();

    return true;
  }

  /** @returns When the work was downloaded, in Unix seconds, or 0 when it wasn't or download history is off. */
  async checkIfDownloaded({ uid }: { uid: string }): Promise<number> {
    if (this.downloadHistoryDisabled()) {
      return 0;
    }

    let historyRepo = Db.getDb().historyRepo();
    let item = await historyRepo.getItem({ uid });

    if (item && item.downloaded_at) {
      return item.downloaded_at;
    } else {
      return 0;
    }
  }
}

export default HistoryService;
