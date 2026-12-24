<template>
  <div id="app">
    <v-app>
      <v-app-bar class="v-primary" height="56">
        <v-btn variant="text" icon @click="drawer = !drawer" v-if="drawerTemporary">
          <v-icon>$menu</v-icon>
        </v-btn>
        <span class="text-h6 v-primary header-title">
          Pixiv<strong>Toolkit</strong>
          <span style="font-size: 12px">Next {{ version }}</span>
        </span>

        <v-spacer></v-spacer>

        <supports style="margin-bottom: 0" :show-sponsors-link="false" :show-inline-sponsors-link="true"></supports>
      </v-app-bar>
      <v-navigation-drawer v-model="drawer" :temporary="drawerTemporary" scrim="transparent">
        <v-toolbar flat>
          <v-list>
            <v-list-item>
              <template #title>
                {{ tl('Menu') }}
              </template>
            </v-list-item>
          </v-list>
        </v-toolbar>

        <v-divider></v-divider>

        <v-list density="compact">
          <v-list-item v-if="browserItems.enableSaveVisitHistory === true" ripple @click="goToHistory()">
            <span>{{ tl('_history') }}</span>
          </v-list-item>

          <v-divider v-if="browserItems.enableSaveVisitHistory === true"></v-divider>

          <v-list-item ripple @click="openDownloadManager">
            <span>{{ tl('_download_manager') }} <v-icon size="small">$openInNew</v-icon></span>
          </v-list-item>

          <v-divider></v-divider>

          <v-list-item ripple @click="routeTo('Options')">
            <template #title>{{ tl('settings') }}</template>
          </v-list-item>
          <v-list-item ripple @click="routeTo('ChangeLogs')">
            <template #title>{{ tl('Change_History') }}</template>
          </v-list-item>
          <v-list-item ripple @click="routeTo('Sponsors')">
            <template #title>{{ tl('Sponsors') }}😍</template>
          </v-list-item>
          <v-divider></v-divider>
          <v-list-item ripple @click="routeTo('ThirdParty')">
            <template #title>{{ tl('Third_Party') }}</template>
          </v-list-item>
          <v-divider></v-divider>
        </v-list>
      </v-navigation-drawer>
      <v-main>
        <v-container v-if="hostPermissionsMissing" class="host-permissions-notice pb-0" style="max-width: 800px">
          <v-alert type="warning" :text="tl('_host_permissions_missing')">
            <template #append>
              <v-btn variant="outlined" @click="grantHostPermissions">{{ tl('_grant_access') }}</v-btn>
            </template>
          </v-alert>
        </v-container>
        <router-view style="max-width: 800px" />
      </v-main>

      <update-notice></update-notice>

      <div style="height: 100px"></div>
    </v-app>

    <app-suggest
      :class="{
        'app-suggest_container': true,
        'app-suggest_container--show': showAppSuggest
      }"
      v-if="displayAppSuggest && browserItems.appSuggestDismissed !== true"
      icon="https://raw.githubusercontent.com/leoding86/webextension-pixiv-toolkit/master/src/statics/remote/img/pixiv-omina.png"
      title="Pixiv Omina"
      subTitle="A more powerful Pixiv downloader"
      link="https://github.com/leoding86/pixiv-omina"
      @close="dismissAppSuggest"
    ></app-suggest>
  </div>
</template>

<script lang="ts">
import Supports from '@@/components/Supports.vue';
import AppSuggest from '@@/components/AppSuggest.vue';
import UpdateNotice from '@@/components/UpdateNotice.vue';
import browser from '@/modules/Extension/browser';
import HostPermissionsMixin from '@/mixins/HostPermissionsMixin';
import { defineComponent } from 'vue';
import type { BackgroundMessage, BackgroundResult } from '@/background/messages';
import type { StoredSettings } from '@/modules/GlobalSettings';

interface AppData {
  drawer: boolean;
  drawerTemporary: boolean;
  displayAppSuggest: boolean;
  showAppSuggest: boolean;
}

/** Set in `created()`, so not reactive. */
interface AppFields {
  /** A click on the download manager link is still being handled. */
  downloadManagerOpenning: boolean;
}

export default defineComponent({
  name: 'App',

  mixins: [HostPermissionsMixin],

  components: {
    supports: Supports,
    'app-suggest': AppSuggest,
    'update-notice': UpdateNotice
  },

  data() {
    return {
      drawer: true,
      drawerTemporary: false,
      displayAppSuggest: false,
      showAppSuggest: false
    } satisfies AppData as AppData as AppData & AppFields;
  },

  computed: {
    version() {
      return 'v' + browser.runtime.getManifest().version;
    }
  },

  created() {
    this.downloadManagerOpenning = false;
  },

  beforeMount() {
    window.addEventListener('resize', this.resizeHandle);

    this.resizeHandle();

    browser.runtime.getPlatformInfo(platformInfo => {
      if (platformInfo.os === 'win' && platformInfo.arch !== 'arm') {
        this.displayAppSuggest = true;

        this.$nextTick(() => {
          setTimeout(() => (this.showAppSuggest = true), 1000);
        });
      }
    });
  },

  beforeUnmount() {
    window.removeEventListener('resize', this.resizeHandle);
  },

  methods: {
    resizeHandle() {
      if (window.innerWidth < 1400) {
        if (!this.drawerTemporary) {
          this.drawerTemporary = true;
          this.drawer = false;
        }
      } else {
        if (this.drawerTemporary) {
          this.drawerTemporary = false;
          this.drawer = true;
        }
      }
    },

    dismissAppSuggest() {
      this.displayAppSuggest = false;
      browser.storage.local.set({ appSuggestDismissed: true } satisfies StoredSettings);
    },

    goToHistory() {
      this.routeTo('History');
    },

    async openDownloadManager() {
      if (this.downloadManagerOpenning) {
        return;
      }

      this.downloadManagerOpenning = true;

      try {
        const tab: BackgroundResult<'download:getDownloadManagerTab'> = await browser.runtime
          .sendMessage({
            to: 'ws',
            action: 'download:getDownloadManagerTab'
          } satisfies BackgroundMessage)
          .catch(() => undefined);

        if (tab) {
          await browser.windows.update(tab.windowId, { focused: true });
          browser.tabs.update(tab.id!, { active: true });
        } else {
          browser.tabs.create({
            url: browser.runtime.getURL('options_page/downloads.html'),
            active: true
          });
        }
      } finally {
        this.downloadManagerOpenning = false;
      }
    }
  }
});
</script>

<style lang="scss">
$primary-blue-color: #3367d6;
$primary-blue-text-color: #fff;

#app {
  .v-primary {
    background: $primary-blue-color;
    color: $primary-blue-text-color;
  }

  .v-toolbar {
    min-height: 56px;
  }

  .header-title {
    font-weight: 300;

    strong {
      font-weight: 700;
    }
  }

  .app-suggest_container {
    position: fixed;
    bottom: 10px;
    left: 10px;
    border-radius: 5px;
    box-shadow: 0 0 5px rgba(0, 0, 0, 0.3);
    background: rgb(var(--v-theme-surface));
    color: rgb(var(--v-theme-on-surface));
    transform: translateX(-300px);
    transition: 800ms ease all;
  }

  .app-suggest_container--show {
    transform: translateX(0px);
  }
}
</style>
