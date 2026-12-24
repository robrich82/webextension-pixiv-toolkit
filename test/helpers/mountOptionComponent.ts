/**
 * Every options-page component reads `this.browserItems` (from SuperMixin,
 * which resolves `this.$root.globalBrowserItems`) and calls `this.tl(...)`
 * (SuperMixin again, wrapping `this.$t`). Neither is available on a bare
 * mount(): `@vue/test-utils` 2 mounts the component under an internal host,
 * so `$root` is NOT the mounted instance itself (confirmed empirically —
 * unlike a real `createApp(Component).mount()`, where a parentless
 * component is its own root), and `$root` has no setter, so
 * `global.mocks.$root` fails ("trap returned falsish"). A *global mixin*'s
 * `data()`, though, is applied app-wide — including to that internal host —
 * so seeding `globalBrowserItems` through a mixin reaches `$root` the same
 * way it would in the real app. mocks.$t is a plain passthrough stub rather
 * than a real vue-i18n instance, since these specs assert behaviour, not
 * translated text.
 *
 * Plugins, mixins and mocks go under `global`. The Vuetify instance is
 * created once at module scope, since nothing registers globally.
 */
import { mount, shallowMount } from '@vue/test-utils';
import { createAppVuetify } from '@/options_page/vuetify';
import SuperMixin from '@/mixins/SuperMixin';
import type { ComponentMountingOptions } from '@vue/test-utils';
import type { StoredSettings } from '@/modules/GlobalSettings';

type GlobalMountOptions = NonNullable<ComponentMountingOptions<object>['global']>;

/** What `mount` takes for `T`. Its props depend on `T`, so the generic helpers below cast to it. */
type MountArgument<T> = Parameters<typeof mount<T>>[1];

/** The test-utils mounting options the specs use, plus the two these helpers add. */
interface MountOptionOptions extends Pick<ComponentMountingOptions<object>, 'slots'> {
  /** The settings the component reads as `this.browserItems`. */
  browserItems?: StoredSettings;
  /** Shorthand for `global.mocks`. */
  mocks?: Record<string, unknown>;
  global?: GlobalMountOptions;
  props?: Record<string, unknown>;
  attachTo?: Element | string;
}

const vuetify = createAppVuetify();

function buildMountOptions({
  browserItems = {},
  mocks = {},
  global: globalOverrides = {},
  ...options
}: MountOptionOptions = {}) {
  const browserItemsMixin = {
    data() {
      return { globalBrowserItems: browserItems };
    }
  };

  // Merged rather than spread wholesale: a caller passing `global.stubs` or
  // `global.provide` (the normal VTU2 way to reach them) would otherwise
  // silently replace this whole block and lose vuetify/SuperMixin/$t.
  const {
    plugins: extraPlugins = [],
    mixins: extraMixins = [],
    mocks: extraMocks = {},
    ...restGlobal
  } = globalOverrides;

  return {
    global: {
      plugins: [vuetify, ...extraPlugins],
      mixins: [SuperMixin, browserItemsMixin, ...extraMixins],
      mocks: {
        $t: (key: string) => key,
        ...mocks,
        ...extraMocks
      },
      ...restGlobal
    },
    ...options
  };
}

export function shallowMountOption<T>(Component: T, options?: MountOptionOptions): ReturnType<typeof mount<T>> {
  const built = buildMountOptions(options);

  return shallowMount<T>(Component, {
    ...built,
    global: {
      // Vuetify layout components (v-card, v-list, ...) are registered, so
      // shallowMount stubs them and their default slot would
      // otherwise swallow every descendant a spec needs to find. Caveat:
      // this also renders stubbed dialogs/menus regardless of visibility, so
      // a future "X is not visible" assertion needs a real mount, not this.
      renderStubDefaultSlot: true,
      ...built.global,
      stubs: withRealTextField(built.global.stubs)
    }
  } as MountArgument<T>);
}

// A stub renders its props as attributes, and Vue warns setting `prefix`, which
// is read-only on a DOM element. v-select and v-textarea have the same prop, but
// no spec renders their stubs yet.
const realTextField = { VTextField: false, VInput: false, VField: false };
const pascal = (name: string) => name.replace(/(^|-)(\w)/g, (_, dash: string, c: string) => c.toUpperCase());

// A caller's own entry for these wins, in either casing.
function withRealTextField(stubs: GlobalMountOptions['stubs'] = {}): GlobalMountOptions['stubs'] {
  if (Array.isArray(stubs)) {
    stubs = Object.fromEntries(stubs.map(name => [name, true]));
  }

  const named = new Set(Object.keys(stubs).map(pascal));
  const defaults = Object.entries(realTextField).filter(([name]) => !named.has(name));

  return { ...Object.fromEntries(defaults), ...stubs };
}

/**
 * A real (non-shallow) mount, for the rare spec that needs to assert on
 * actual Vuetify-rendered output rather than component state -- e.g. pinning
 * that a named slot (`#title`/`#subtitle`/`#append`) or an `item-title`/
 * `item-value` prop mapping actually reaches the DOM, which `shallowMount`
 * can't see (its stub only ever renders the *default* slot).
 */
export function mountOption<T>(Component: T, options?: MountOptionOptions): ReturnType<typeof mount<T>> {
  return mount<T>(Component, buildMountOptions(options) as MountArgument<T>);
}
