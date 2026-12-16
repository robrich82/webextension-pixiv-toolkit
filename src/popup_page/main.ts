import '@/core/global';
import App from './App.vue';
import Browser from '@/modules/Browser/Browser';
import I18n from '@/modules/I18n';
import { createApp, h } from 'vue';
import type { ComponentPublicInstance } from 'vue';
import type { StoredSettings } from '@/modules/GlobalSettings';

/** The root component's data, which SuperMixin and the components read through `$root`. */
interface RootData {
  appSettings: StoredSettings;
}

window.browser = Browser.getBrowser();

// Set on the line above, which the global's type can't follow.
browser!.storage.local.get(null, (items: StoredSettings) => {
  const i18n = I18n.i18n(items.language, browser!.i18n.getUILanguage());

  const app = createApp({
    render: () => h(App),

    data(): RootData {
      return {
        appSettings: items
      };
    },

    beforeMount(this: ComponentPublicInstance & RootData) {
      let vm = this;

      browser!.storage.onChanged.addListener(items => {
        for (let key in items) {
          // Mirrors whatever key changed, setting or not.
          (vm.appSettings as Record<string, unknown>)[key] = items[key].newValue;
        }
      });
    }
  });

  app.use(i18n);
  app.mount('#app-mount');
});
