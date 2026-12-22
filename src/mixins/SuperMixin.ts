import { isNavigationFailure, NavigationFailureType } from 'vue-router';
import type { ComponentPublicInstance } from 'vue';
import type { RouteLocationRaw } from 'vue-router';
import type { StoredSettings } from '@/modules/GlobalSettings';

/** The root component's data the mixin reads; each app's root has its own part of it. */
interface RootData {
  /** The content scripts' settings. */
  globalBrowserItems?: StoredSettings;
  /** The extension pages' settings. */
  appSettings?: StoredSettings;
  isFirefox_?: boolean;
}

interface SuperMixinComputed {
  readonly browserItems: StoredSettings;
  /** Undefined in the popup, whose root doesn't set it. */
  readonly isFirefox: boolean | undefined;
  readonly $_browser: typeof $_browser;
}

interface SuperMixinMethods {
  /** The current locale's message for a `_locales` key. */
  tl(string: string): string;
  /** `content` without its HTML tags; anything but a string comes back as it is. */
  stripTags(content: unknown, replace?: string): unknown;
  routeTo(name: string): void;
  /** Rejects when the navigation fails, other than for being there already. */
  pushRoute(args: RouteLocationRaw): Promise<void>;
}

// Every component has these: the apps install the mixin, except the popup's, whose only component lists it.
declare module 'vue' {
  interface ComponentCustomProperties extends SuperMixinComputed, SuperMixinMethods {}
}

export default {
  computed: {
    browserItems(): StoredSettings {
      // Every root sets one of the two.
      return (this.$root as RootData).globalBrowserItems || (this.$root as RootData).appSettings!;
    },

    isFirefox(): boolean | undefined {
      return (this.$root as RootData).isFirefox_;
    },

    $_browser() {
      return window.$_browser;
    }
  } satisfies { [Key in keyof SuperMixinComputed]: () => SuperMixinComputed[Key] } & ThisType<ComponentPublicInstance>,

  methods: {
    tl(string) {
      return this.$t(`${string}.message`);
    },

    stripTags(content, replace = ' ') {
      if (typeof content !== 'string') {
        return content;
      }

      return content.replace(/<\/?[^>]+(>|$)/g, replace.repeat(2)).trim();
    },

    routeTo(name) {
      this.pushRoute({
        name: name
      });
    },

    pushRoute(args) {
      return this.$router.push(args).then(failure => {
        if (failure && !isNavigationFailure(failure, NavigationFailureType.duplicated)) {
          throw failure;
        }
      });
    }
  } satisfies SuperMixinMethods & ThisType<ComponentPublicInstance>
};
