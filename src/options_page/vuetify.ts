import { createVuetify } from 'vuetify';
import type { VuetifyOptions } from 'vuetify';
import { aliases, mdi } from 'vuetify/iconsets/mdi-svg';
import { appIcons } from './icons';
import {
  VAlert,
  VApp,
  VAppBar,
  VBtn,
  VCard,
  VCardActions,
  VCardText,
  VCardTitle,
  VContainer,
  VDialog,
  VDivider,
  VExpansionPanel,
  VExpansionPanelText,
  VExpansionPanelTitle,
  VExpansionPanels,
  VIcon,
  VList,
  VListItem,
  VMain,
  VNavigationDrawer,
  VProgressCircular,
  VProgressLinear,
  VSelect,
  VSpacer,
  VSwitch,
  VTextField,
  VToolbar,
  VTooltip
} from 'vuetify/components';

/**
 * Only the components the options page uses, so the bundler can tree-shake the
 * rest of Vuetify (#97). An unregistered tag silently renders as an inert
 * element in production; vuetifyRegistration.spec.js fails if this list
 * doesn't match the `<v-*>` tags in src.
 */
const components = {
  VAlert,
  VApp,
  VAppBar,
  VBtn,
  VCard,
  VCardActions,
  VCardText,
  VCardTitle,
  VContainer,
  VDialog,
  VDivider,
  VExpansionPanel,
  VExpansionPanelText,
  VExpansionPanelTitle,
  VExpansionPanels,
  VIcon,
  VList,
  VListItem,
  VMain,
  VNavigationDrawer,
  VProgressCircular,
  VProgressLinear,
  VSelect,
  VSpacer,
  VSwitch,
  VTextField,
  VToolbar,
  VTooltip
};

// Icons are SVG paths, Vuetify's own and ./icons, rather than the @mdi/font webfont (#128).
const icons = { defaultSet: 'mdi', aliases: { ...aliases, ...appIcons }, sets: { mdi } };

// Vuetify 4's default theme, 'system', follows the OS light/dark preference (#386).
export function createAppVuetify(options?: VuetifyOptions) {
  return createVuetify({ components, icons, ...options });
}
