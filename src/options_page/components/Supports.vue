<template>
  <div id="supports">
    <v-btn
      size="small"
      rounded="pill"
      variant="flat"
      theme="light"
      class="support-btn"
      @click="openInNewTab('https://github.com/leoding86/webextension-pixiv-toolkit')"
    >
      <img src="../assets/github.svg" />
      <span class="button-text" v-show="largeWindow">{{ tl('_star_it') }}</span>
      <v-icon end>$openInNew</v-icon>
    </v-btn>

    <v-btn
      v-if="reviewInfo !== null"
      size="small"
      rounded="pill"
      variant="flat"
      theme="light"
      class="support-btn"
      @click="openInNewTab(reviewInfo.url)"
    >
      <img :src="reviewInfo.icon" />
      <span class="button-text" v-show="largeWindow">{{ tl('_give_5_stars') }}</span>
      <v-icon end>$openInNew</v-icon>
    </v-btn>

    <!-- <v-btn
      size="small"
      rounded="pill"
      variant="flat"
      v-if="showPatreon" class="support-btn" @click="openInNewTab('https://www.patreon.com/leoding')">
      <img src="../assets/patreon.png">
      <span class="button-text" v-show="largeWindow">{{ tl('_support_me') }}</span>
      <v-icon end>$openInNew</v-icon>
    </v-btn> -->

    <v-btn
      v-if="showInlineSponsorsLink"
      size="small"
      variant="flat"
      rounded="pill"
      theme="light"
      class="support-btn"
      @click="openSponsorsInNew ? openInNewTab(sponsorsURL) : routeTo('Sponsors')"
    >
      😍<span class="button-text" v-show="largeWindow">{{ tl('Sponsors') }}</span>
      <v-icon v-if="openSponsorsInNew">$openInNew</v-icon>
      <v-icon v-else>$next</v-icon>
    </v-btn>
  </div>
</template>

<script lang="ts">
import browser from '@/modules/Extension/browser';
import common from '@@/modules/common';
import chromeEsIcon from '../assets/chrome-es.png';
import firefoxAmoIcon from '../assets/firefox-amo.png';
import { defineComponent } from 'vue';

export default defineComponent({
  props: {
    showSponsorsLink: {
      type: Boolean,
      default: true
    },

    showInlineSponsorsLink: {
      type: Boolean,
      default: false
    },

    showPatreon: {
      type: Boolean,
      default: true
    },

    openSponsorsInNew: {
      type: Boolean,
      default: false
    }
  },

  data() {
    return {
      largeWindow: true
    };
  },

  computed: {
    /** The store this browser reviews the extension on; null when there's none. */
    reviewInfo(): { icon: string; url: string } | null {
      if (common.isBrowser('edge')) {
        return null;
      } else if (common.isBrowser('chrome')) {
        return {
          icon: chromeEsIcon,
          url: 'https://chrome.google.com/webstore/detail/pixiv-toolkit/ajlcnbbeidbackfknkgknjefhmbngdnj'
        };
      } else if (common.isBrowser('firefox')) {
        return {
          icon: firefoxAmoIcon,
          url: 'https://addons.mozilla.org/en-US/firefox/addon/pixiv-toolkit/'
        };
      }

      return null;
    },

    sponsorsURL() {
      return browser.runtime.getURL('options_page/index.html#/sponsors');
    }
  },

  mounted() {
    this.resizeHandle();

    window.addEventListener('resize', this.resizeHandle);
  },

  beforeUnmount() {
    window.removeEventListener('resize', this.resizeHandle);
  },

  methods: {
    resizeHandle() {
      this.largeWindow = window.innerWidth >= 950;
    },

    openInNewTab(url: string): void {
      window.open(url, '_blank');
    }
  }
});
</script>

<style lang="scss" scoped>
#supports {
  margin-bottom: 25px;

  .support-btn {
    height: 32px;
    margin: 0 8px; // Vuetify 1.5's v-btn margin, which Vuetify 4 dropped
    font-size: 14px;

    img {
      width: 23px;
    }

    .button-text {
      margin-left: 7px;
    }

    .v-icon {
      font-size: 20px;
    }
  }

  .v-btn--size-small {
    padding: 0 5px;
  }

  .v-icon--end {
    margin-left: 7px;
    margin-right: 0;
  }
}
</style>
