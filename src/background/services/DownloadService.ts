/*
 * @Author: Leo Ding <leoding86@msn.com>
 * @Date: 2024-08-11 11:09:14
 * @LastEditors: Leo Ding <leoding86@msn.com>
 * @LastEditTime: 2024-09-22 13:13:08
 * @FilePath: \webextension-pixiv-toolkit\src\background\services\DownloadService.ts
 */
import browser from '@/modules/Extension/browser';
import AbstractService from './AbstractService';
import SettingService from './SettingService';
import Db from '@/modules/Db/Db';
import moment from 'moment';
import FileSystem from '@/options_page/modules/FileSystem';
import type { DownloadManagerMessage, DownloadManagerResult } from '@/options_page/messages';

class DownloadService extends AbstractService {
  static instance: DownloadService | undefined;

  /** Prevent listen the event multiple times */
  declare static onDeterminingFilenameListenered: boolean;

  openingDownloadManager = false;

  /** The filename to suggest for each download, by URL. */
  cachedDownloadIdFilenameMap: Map<string, string> = new Map();

  constructor() {
    super();
    this.listenOnDeterminingFilename();
  }

  listenOnDeterminingFilename(): void {
    if (DownloadService.onDeterminingFilenameListenered === true) return;

    /**
     * Firefox doesn't implement downloads.onDeterminingFilename. Skip
     * cleanly instead of throwing, and leave the flag false so this is
     * re-checked (cheaply — this only runs once per background context)
     * rather than latched on a browser that never had the event.
     */
    if (!browser.downloads?.onDeterminingFilename) {
      console.warn('downloads.onDeterminingFilename is not supported by this browser; filename suggestions disabled');
      return;
    }

    browser.downloads.onDeterminingFilename.addListener((downloadItem, suggest) => {
      // The filename is set on either branch below.
      const filenameSuggestion = {
        conflictAction: 'uniquify'
      } as chrome.downloads.FilenameSuggestion;

      if (this.cachedDownloadIdFilenameMap.has(downloadItem.url)) {
        // has() just said so.
        filenameSuggestion.filename = this.cachedDownloadIdFilenameMap.get(downloadItem.url)!;
        this.cachedDownloadIdFilenameMap.delete(downloadItem.url);
      } else {
        filenameSuggestion.filename = downloadItem.filename;
      }

      suggest(filenameSuggestion);
    });

    DownloadService.onDeterminingFilenameListenered = true;
  }

  static getService(): DownloadService {
    if (!DownloadService.instance) {
      DownloadService.instance = new DownloadService();
    }

    return DownloadService.instance;
  }

  async getDownloadManagerTab(): Promise<chrome.tabs.Tab | undefined> {
    const setting = await SettingService.getService().getSetting('_download_manager_tab');

    if (
      setting._download_manager_tab &&
      setting._download_manager_tab.tabId &&
      setting._download_manager_tab.windowId
    ) {
      try {
        const tab = await browser.tabs.get(setting._download_manager_tab.tabId);
        return tab;
      } catch (error) {
        Db.getDb()
          .trackedErrorRepo()
          .addItem({ error, created_at: moment.now() })
          .catch(e => console.warn('Could not record the tracked error', e));
      }
    }
  }

  /** Undefined when the download manager threw; rejects when none is listening. */
  async checkDownloadManagerReady(): Promise<boolean | undefined> {
    const response: DownloadManagerResult<'download:checkReady'> = await browser.runtime.sendMessage({
      to: 'op',
      action: 'download:checkReady'
    } satisfies DownloadManagerMessage);

    return response;
  }

  /**
   * A manager tab that is still booting has no listener, so the check rejects
   * instead of answering false; keep asking until it answers or time runs out.
   */
  async waitForDownloadManagerReady(timeout = 15000, interval = 200): Promise<boolean> {
    const deadline = Date.now() + timeout;

    while (!(await this.checkDownloadManagerReady().catch(() => false))) {
      if (Date.now() >= deadline) {
        return false;
      }

      await new Promise(resolve => setTimeout(resolve, interval));
    }

    return true;
  }

  /** @returns Whether the manager answered in time; undefined when the tab couldn't be opened. */
  async ensureDownloadManagerOpen(): Promise<boolean | undefined> {
    const tab = await this.getDownloadManagerTab();

    if (tab || this.openingDownloadManager) {
      return this.waitForDownloadManagerReady();
    }

    this.openingDownloadManager = true;

    const openedDownloadManagetTab = await browser.tabs.create({
      url: browser.runtime.getURL('/options_page/downloads.html#/'),
      active: false
    });

    if (openedDownloadManagetTab) {
      await SettingService.getService().updateSettings({
        _download_manager_tab: {
          tabId: openedDownloadManagetTab.id,
          windowId: openedDownloadManagetTab.windowId
        }
      });

      this.openingDownloadManager = false;

      return this.waitForDownloadManagerReady();
    } else {
      this.openingDownloadManager = false;
    }
  }

  cacheDownloadIdFilename(url: string, filename: string): void {
    this.cachedDownloadIdFilenameMap.set(url, filename);
  }

  /** @returns The download id */
  async saveFile({ url, filename }: { url: string; filename: string }): Promise<number> {
    this.cacheDownloadIdFilename(url, filename);
    const downloadId = await FileSystem.getDefault().saveFile({ url, filename });
    return downloadId;
  }
}

DownloadService.onDeterminingFilenameListenered = false;

export default DownloadService;
