import '@/core/global';
import App from './components/App.vue';
import browser from '@/modules/Extension/browser';
import I18n from '@/modules/I18n';
import SuperMixin from '@/mixins/SuperMixin';
import { createApp, h } from 'vue';
import { createEventBus } from './eventBus';
import type { App as VueApp, ComponentPublicInstance } from 'vue';
import type { StoredSettings } from '@/modules/GlobalSettings';
import type { PageData } from './modules/PageFilter';

/** The root component's data, which SuperMixin and the components read through `$root`. */
interface RootData {
  globalBrowserItems: StoredSettings;
  isFirefox_: boolean;
}

interface RootMethods {
  loadData(data: PageData): void;
  unload(): void;
  showRestricted(): void;
  getItem<Key extends keyof StoredSettings>(offset: Key): StoredSettings[Key];
}

/** The mounted root component's public instance; `$browser` is the app's global property. */
export interface RootInstance extends ComponentPublicInstance, RootData, RootMethods {
  $browser: typeof chrome;
}

/** The locales with messages; any other is cast to one, and `I18n.i18n`'s `fallbackLocale: 'en'` covers it. */
type Locale = ReturnType<typeof I18n.i18n>['global']['locale'];

class UIApplication {
  /**
   * The mounted root component's public instance.
   */
  app!: RootInstance;

  /**
   * The Vue App instance, kept separately because `unmount()` lives on it,
   * not on the mounted component instance.
   */
  vueApp!: VueApp;

  container!: HTMLElement;

  createComponent(): Promise<void> {
    return new Promise(resolve => {
      /**
       * Load settings
       */
      browser.storage.local.get(null, (items: StoredSettings) => {
        let i18n = I18n.i18n(items.language, browser.i18n.getUILanguage());

        /**
         * Create app mount point
         */
        let container = document.createElement('div');

        container.id = '__ptk-app';
        container.style.position = 'fixed';
        container.style.left = '0';
        container.style.bottom = '0';
        container.style.width = '100%';
        container.style.height = '0';
        container.style.overflow = 'visible';
        // container.style.display = 'none';

        document.body.appendChild(container);

        // Vue 3 instances have no $on, so the bus is its own small module.
        window.$eventBus = createEventBus();

        const vueApp = createApp({
          data(): RootData {
            return {
              globalBrowserItems: items,
              isFirefox_: navigator.userAgent.toLowerCase().indexOf('firefox') > -1
            };
          },

          beforeMount(this: RootInstance) {
            let vm = this;

            this.$browser.storage.onChanged.addListener(changes => {
              for (let key in changes) {
                // Mirrors whatever key changed, setting or not.
                (vm.globalBrowserItems as Record<string, unknown>)[key] = changes[key].newValue;

                if (key === 'language') {
                  if (changes[key].newValue === 'default') {
                    i18n.global.locale = chrome.i18n.getUILanguage().replace('-', '_') as Locale;
                  } else {
                    i18n.global.locale = changes[key].newValue as Locale;
                  }
                }
              }
            });
          },

          render: () => h(App),

          methods: {
            /**
             * Load data
             */
            loadData(data: PageData): void {
              window.$eventBus!.$emit('pagechange', { url: data.url, type: data.type });
            },

            /**
             * Unload
             */
            unload(): void {
              window.$eventBus!.$emit('pagechange', null);
            },

            showRestricted(): void {
              window.$eventBus!.$emit('pagerestricted');
            },

            /**
             * Get item
             */
            getItem<Key extends keyof StoredSettings>(offset: Key) {
              return this.globalBrowserItems[offset];
            }
          } satisfies RootMethods & ThisType<RootInstance>
        });

        vueApp.config.globalProperties.$browser = browser;
        vueApp.mixin(SuperMixin);
        vueApp.use(i18n);

        window.$extension = this.app = vueApp.mount(container) as RootInstance;
        this.vueApp = vueApp;
        this.container = container;

        resolve();
      });
    });
  }

  /**
   * Create ui application
   */
  static async createApp(): Promise<UIApplication> {
    let app = new UIApplication();
    await app.createComponent();
    return app;
  }

  /**
   * Load filtered data
   */
  loadData(data: PageData): void {
    this.app.loadData(data);
  }

  /**
   * Show the panel with a "post is locked" message instead of download buttons
   */
  showRestricted(): void {
    this.app.showRestricted();
  }

  unload(): void {
    const $el = this.container;
    this.vueApp.unmount();
    $el.parentElement!.removeChild($el);
  }
}

export default UIApplication;
