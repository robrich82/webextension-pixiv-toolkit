import AbstractService from './AbstractService';
import browser from '@/modules/Extension/browser';
import DownloadManager from '../modules/DownloadManager';
import type { StoredSettings } from '@/modules/GlobalSettings';

class SettingService extends AbstractService {
  static instance: SettingService | undefined;

  constructor() {
    super();

    browser.storage.onChanged.addListener((changes, areaName) => {
      for (let key in changes) {
        // Mirrors whatever key changed, setting or not.
        (this.application.settings as Record<string, unknown>)[key] = changes[key].newValue;

        if (key === 'maxProcessDownloadTasks') {
          DownloadManager.getDefault().setMaxDownloadingTasks(changes[key].newValue);
        }
      }
    });
  }

  static getService(): SettingService {
    if (!SettingService.instance) {
      SettingService.instance = new SettingService();
    }

    return SettingService.instance;
  }

  getSettings(): Promise<StoredSettings> {
    return new Promise((resolve, reject) => {
      browser.storage.local.get<StoredSettings>(null, items => {
        resolve(items);
      });
    });
  }

  updateSettings(settings: StoredSettings): Promise<void> {
    return new Promise(resolve => {
      browser.storage.local.set(settings, () => {
        resolve();
      });
    });
  }
}

export default SettingService;
