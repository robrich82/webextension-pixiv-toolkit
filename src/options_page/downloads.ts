import 'vuetify/styles';

import '@/core/global';
import Application from './DownloadsApplication';
import Bootstrap from './DownloadsBootstrap';
import browser from '@/modules/Extension/browser';
import I18n from '@/modules/I18n';
import Downloads from './Downloads.vue';
import moment from 'moment';
import { defineZhCNLocale } from './zhCNLocale';
import router from './router';
import SuperMixin from '@/mixins/SuperMixin';
import { createApp, h } from 'vue';
import { createAppVuetify } from './vuetify';
import type { ComponentPublicInstance } from 'vue';
import type { StoredSettings } from '@/modules/GlobalSettings';
import type { Locale } from '@/modules/I18n';
import type { DownloadManagerMessage, DownloadManagerResult } from './messages';

/** The root component's data, which SuperMixin and the components read through `$root`. */
export interface RootData {
  appSettings: StoredSettings;
  isFirefox_: boolean;
  /** The active download manager tab's, if it answered within the boot window; 0 if none did. */
  openedTabId: number;
  openedWindowId: number;
}

/**
 * Make sure there is only one downloads page open. When the page first opened
 * get the previous opened tab id, if there isn't a previous downloads page
 * opened, then load the application and ui. If a previous downloads page tab id
 * is exists, then check if the page is still opening. Exit the process if the
 * page is still open otherwise save the current tab id to storage and contiune
 * the process.
 */
(async () => {
  window.__CURRENT_ACTIVE_DM__ = false;

  let openedTabId = 0;
  let openedWindowId = 0;

  /**
   * The codes below MUST be in async function or it will halt up the process
   * if there isn't any download manager opened.
   */
  (async () => {
    let response: DownloadManagerResult<'download:checkIfDownloadManagerOpened'> = await browser.runtime
      .sendMessage({
        to: 'op',
        action: 'download:checkIfDownloadManagerOpened'
      } satisfies DownloadManagerMessage)
      .catch(() => undefined);

    if (response && response.result) {
      openedTabId = response.data.tabId;
      openedWindowId = response.data.windowId;
    }
  })();

  setTimeout(() => {
    /**
     * If there is response returned that means the download manger is
     * already opened, otherwise update the download manager tabId and open
     * the download manager.
     */
    if (openedTabId <= 0) {
      window.__CURRENT_ACTIVE_DM__ = true;
    }

    bootApplication();
  }, 600);

  async function bootApplication() {
    /**
     * Boot the application.
     */
    Bootstrap.__main__();

    window.application = window.$app = Application.app();

    /**
     * Boot the UI
     */
    defineZhCNLocale();

    window.browser = browser;

    /**
     * Update browser action badge
     */
    const textNew = await browser.action.getBadgeText({});

    if (textNew.toLowerCase() === 'new') {
      browser.action.setBadgeText({ text: '' });
    }

    let items = await browser.storage.local.get<StoredSettings>(null);

    const i18n = I18n.i18n(items.language, browser.i18n.getUILanguage());

    moment.locale(i18n.global.locale);

    const vuetify = createAppVuetify();

    const app = createApp({
      render: () => h(Downloads),

      data(): RootData {
        return {
          appSettings: items,
          isFirefox_: $_browser === 'firefox',
          openedTabId,
          openedWindowId
        };
      },

      beforeMount(this: ComponentPublicInstance & RootData) {
        browser.storage.onChanged.addListener((items, scope) => {
          for (let key in items) {
            // Mirrors whatever key changed, setting or not.
            (this.appSettings as Record<string, unknown>)[key] = items[key].newValue;

            if (key === 'language') {
              if (items[key].newValue === 'default') {
                i18n.global.locale = chrome.i18n.getUILanguage().replace('-', '_') as Locale;
              } else {
                i18n.global.locale = items[key].newValue as Locale;
              }

              moment.locale(i18n.global.locale);
            } else if (key === 'disableDownloadsShelf') {
              browser.downloads.setShelfEnabled(!items[key].newValue);
            }
          }
        });
      }
    });

    app.mixin(SuperMixin);
    app.use(router);
    app.use(i18n);
    app.use(vuetify);
    app.mount('#app-mount');
  }
})();
