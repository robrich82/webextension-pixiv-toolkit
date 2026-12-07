import AbstractService from './AbstractService';
import browser from '@/modules/Extension/browser';
import type { StoredSettings } from '@/modules/GlobalSettings';

/** What storage holds under each key: a setting's type, or unknown for a key no setting has any more. */
type StoredItems<Key extends string> = {
  [K in Key]?: K extends keyof StoredSettings ? StoredSettings[K] : unknown;
};

class SettingService extends AbstractService {
  static instance: SettingService | undefined;

  constructor() {
    super();

    browser.storage.onChanged.addListener((changes, areaName) => {
      for (let key in changes) {
        // Mirrors whatever key changed, setting or not.
        (this.application.settings as Record<string, unknown>)[key] = changes[key].newValue;
      }
    });
  }

  static getService(): SettingService {
    if (!SettingService.instance) {
      SettingService.instance = new SettingService();
    }

    return SettingService.instance;
  }

  /** Takes any key, so a migration can read one that has left the defaults (as `unknown`). */
  getSetting<Key extends string>(keys: Key | Key[]): Promise<StoredItems<Key>> {
    return new Promise(resolve => {
      browser.storage.local.get<StoredItems<Key>>(keys, items => {
        resolve(items);
      });
    });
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

  /**
   * Drop settings entirely, rather than writing them back as undefined.
   */
  removeSettings(keys: string | string[]): Promise<void> {
    return new Promise(resolve => {
      browser.storage.local.remove(keys, () => {
        resolve();
      });
    });
  }
}

export default SettingService;
