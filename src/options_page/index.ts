import 'vuetify/styles';

import '@/core/global';
import Index from './Index.vue';
import Browser from '@/modules/Browser/Browser';
import I18n from '@/modules/I18n';
import SuperMixin from '@/mixins/SuperMixin';
import { createApp, h } from 'vue';
import { createAppVuetify } from './vuetify';
import moment from 'moment';
import { defineZhCNLocale } from './zhCNLocale';
import router from './router';
import type { ComponentPublicInstance } from 'vue';
import type { StoredSettings } from '@/modules/GlobalSettings';
import type { Locale } from '@/modules/I18n';

/** The root component's data, which SuperMixin and the components read through `$root`. */
interface RootData {
  /** @deprecated Always null. */
  plusVersion: null;
  appSettings: StoredSettings;
  isFirefox_: boolean;
}

try {
  (function (browser) {
    defineZhCNLocale();

    window.browser = browser;

    /**
     * Update browser action badge
     */
    browser.action.getBadgeText({}, function (text) {
      if (text.toLowerCase() === 'new') {
        /**
         * If badge text is 'new', remove the badge text.
         */
        browser.action.setBadgeText({
          text: ''
        });
      }
    });

    browser.storage.local.get(null, (items: StoredSettings) => {
      const i18n = I18n.i18n(items.language, browser.i18n.getUILanguage());

      moment.locale(i18n.global.locale);

      const vuetify = createAppVuetify();

      const app = createApp({
        render: () => h(Index),

        data(): RootData {
          return {
            plusVersion: null,
            appSettings: items,
            isFirefox_: $_browser === 'firefox'
          };
        },

        beforeMount(this: ComponentPublicInstance & RootData) {
          let vm = this;

          browser.storage.onChanged.addListener((items, scope) => {
            for (let key in items) {
              // Mirrors whatever key changed, setting or not.
              (vm.appSettings as Record<string, unknown>)[key] = items[key].newValue;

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

          /**
           * Check if the extension has the downloads permission
           */
          browser.permissions.getAll(permissions => {
            // Always empty, so nothing below runs (#622).
            let settings: StoredSettings = {};

            if (settings.enableExtTakeOverDownloads) {
              if (permissions.permissions!.indexOf('downloads') < 0) {
                (browser as typeof browser & { enableExtTakeOverDownloads?: boolean }).enableExtTakeOverDownloads =
                  false;
                browser.storage.local.set({ enableExtTakeOverDownloads: false });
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
    });
  })(Browser.getBrowser());
} catch (e) {
  console.error(e);
}
