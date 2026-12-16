import Adapter from '@/content_scripts/modules/Adapter';
import Detector from './modules/Detector';
import PageFilter from './modules/PageFilter';
import UIApplication from './UIApplication';
import browser from '@/modules/Extension/browser';
import { RestrictedPostError } from '@/errors';
import type { BackgroundMessage } from '@/background/messages';
import type { StoredSettings } from '@/modules/GlobalSettings';
import type { PageResource } from '@/modules/PageResource';

class Application {
  static instance: Application | undefined;

  // detector, pageFilter and settings are unset until storage has loaded.
  detector: Detector | undefined;

  pageFilter: PageFilter | undefined;

  UIApp: UIApplication | null | undefined;

  /** Current page's resource; null or unset when it has none. */
  resource: PageResource | null | undefined;

  settings: StoredSettings | undefined;

  /**
   * Bumped per url change, so a reply for a page the user has left is dropped
   */
  navigationId = 0;

  constructor() {
    browser.storage.local.get(null, (items: StoredSettings) => {
      this.settings = items;
      this.pageFilter = new PageFilter();
      this.detector = new Detector();
      this.detector.addListener('urlchange', this.urlchangeHandler, this);
      this.detector.observeUrl();

      /**
       * Call the urlchangeHandler at the application has been initailizatied
       */
      this.urlchangeHandler(window.location.href, null);
    });

    browser.storage.onChanged.addListener(changes => {
      for (let key in changes) {
        // Mirrors whatever key changed, setting or not. Throws if a change lands before storage has loaded (#621).
        (this.settings! as Record<string, unknown>)[key] = changes[key].newValue;
      }
    });
  }

  static app(): Application {
    if (!Application.instance) {
      Application.instance = new Application();
    }

    return Application.instance;
  }

  async urlchangeHandler(newUrl: string, oldUrl: string | null): Promise<void> {
    const navigationId = ++this.navigationId;

    try {
      let data = this.pageFilter!.getData(newUrl);

      const adapter = new Adapter();
      const resource = await adapter.getResource(data.type, data.url);

      if (navigationId !== this.navigationId) {
        return;
      }

      this.resource = resource;

      if (!this.UIApp) {
        this.UIApp = await UIApplication.createApp();
      }

      if (navigationId !== this.navigationId) {
        return;
      }

      this.UIApp.loadData(data);

      browser.runtime.sendMessage({ to: 'ws', action: 'badge:activeIcon' } satisfies BackgroundMessage);
    } catch (error) {
      if (navigationId !== this.navigationId) {
        return;
      }

      browser.runtime.sendMessage({ to: 'ws', action: 'badge:deactiveAction' } satisfies BackgroundMessage);

      this.resource = null;

      // Keep the panel up so the user sees why there's nothing to download (#204).
      if (error instanceof RestrictedPostError) {
        console.warn(error.message);

        if (!this.UIApp) {
          this.UIApp = await UIApplication.createApp();
        }

        if (navigationId === this.navigationId) {
          this.UIApp.showRestricted();
        }

        return;
      }

      if (this.UIApp) {
        this.UIApp.unload();
        this.UIApp = null;
      }

      console.error(error);
    }
  }
}

export default Application;

export function app(): Application {
  return Application.app();
}
