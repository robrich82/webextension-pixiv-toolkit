<template>
  <div class="option-section">
    <span class="option-card-title">{{ tl('_interface') }}</span>

    <v-card>
      <v-list lines="two">
        <v-list-item>
          <template #title>{{ tl('_language') }}</template>
          <template #append>
            <v-select
              :items="languageOptions"
              item-title="text"
              item-value="value"
              v-model="language"
              @update:model-value="onLanguageChangeHandler"
              style="width: 220px"
            >
            </v-select>
          </template>
        </v-list-item>
      </v-list>

      <v-list lines="two">
        <v-list-item>
          <template #title>{{ tl('Activate_download_panel_automatically') }}</template>
          <template #subtitle>{{ tl('Download_panel_will_show_up_automatically_when_page_loaded') }}</template>
          <template #append>
            <v-switch v-model="autoActivateDownloadPanel"></v-switch>
          </template>
        </v-list-item>
      </v-list>

      <v-list lines="two">
        <v-list-item>
          <template #title>{{ tl('_download_panel_position') }}</template>
          <template #append>
            <v-select
              :items="downloadPanelPositionOptions"
              item-title="text"
              item-value="value"
              v-model="downloadPanelPosition"
              @update:model-value="onDownloadPanelPositionChangeHandler"
              style="width: 220px"
            ></v-select>
          </template>
        </v-list-item>
      </v-list>

      <v-list lines="two">
        <v-list-item>
          <template #title>{{ tl('_download_panel_style') }}</template>
          <template #append>
            <v-select
              :items="downloadPanelStyleOptions"
              item-title="text"
              item-value="value"
              v-model="downloadPanelStyle"
              @update:model-value="onDownloadPanelStyleChangeHandler"
              style="width: 220px"
            ></v-select>
          </template>
        </v-list-item>
      </v-list>

      <v-list lines="two">
        <v-list-item>
          <template #title>{{ tl('_show') }} Pixiv Omina</template>
          <template #append>
            <v-switch v-model="showPixivOmina"></v-switch>
          </template>
        </v-list-item>
      </v-list>

      <v-list lines="two">
        <v-list-item>
          <template #title>{{ tl('_show_reload_in_popup') }}</template>
          <template #append>
            <v-switch v-model="showReloadInPopup"></v-switch>
          </template>
        </v-list-item>
      </v-list>
    </v-card>
  </div>
</template>

<script lang="ts">
import browser from '@/modules/Extension/browser';
import { defineComponent } from 'vue';
import type { StoredSettings } from '@/modules/GlobalSettings';

export default defineComponent({
  data() {
    return {
      autoActivateDownloadPanel: false as StoredSettings['autoActivateDownloadPanel'],

      language: 'en' as StoredSettings['language'],

      downloadPanelStyle: 1 as StoredSettings['downloadPanelStyle'],

      downloadPanelPosition: 'center' as StoredSettings['downloadPanelPosition'],

      showReloadInPopup: false as StoredSettings['showReloadInPopup'],

      showPixivOmina: true as StoredSettings['showPixivOmina']
    };
  },

  computed: {
    languageOptions() {
      return [
        {
          text: this.tl('_default'),
          value: 'default'
        },
        {
          text: '简体中文',
          value: 'zh_CN'
        },
        {
          text: 'English',
          value: 'en'
        }
      ];
    },

    downloadPanelPositionOptions() {
      return [
        {
          text: this.tl('_center'),
          value: 'center'
        },
        {
          text: this.tl('_left'),
          value: 'left'
        },
        {
          text: this.tl('_right'),
          value: 'right'
        }
      ];
    },

    downloadPanelStyleOptions() {
      return [
        {
          text: this.tl('_type') + ' 1',
          value: 1
        },
        {
          text: this.tl('_type') + ' 2',
          value: 2
        }
      ];
    }
  },

  beforeMount() {
    this.autoActivateDownloadPanel = this.browserItems.autoActivateDownloadPanel;
    this.language = this.browserItems.language || 'default';
    this.downloadPanelPosition = this.browserItems.downloadPanelPosition;
    this.downloadPanelStyle = this.browserItems.downloadPanelStyle;
    this.showReloadInPopup = this.browserItems.showReloadInPopup;
    this.showPixivOmina = this.browserItems.showPixivOmina;
  },

  watch: {
    autoActivateDownloadPanel(val: StoredSettings['autoActivateDownloadPanel']) {
      browser.storage.local.set({
        autoActivateDownloadPanel: !!val
      } satisfies StoredSettings);
    },

    showReloadInPopup(val: StoredSettings['showReloadInPopup']) {
      browser.storage.local.set({
        showReloadInPopup: val
      } satisfies StoredSettings);
    },

    showPixivOmina(val: StoredSettings['showPixivOmina']) {
      browser.storage.local.set({
        showPixivOmina: val
      } satisfies StoredSettings);
    }
  },

  methods: {
    onLanguageChangeHandler(val: string) {
      browser.storage.local.set({
        language: val
      } satisfies StoredSettings);
    },

    onDownloadPanelPositionChangeHandler(val: string) {
      browser.storage.local.set({
        downloadPanelPosition: val
      } satisfies StoredSettings);
    },

    onDownloadPanelStyleChangeHandler(val: number) {
      browser.storage.local.set({
        downloadPanelStyle: Number(val)
      } satisfies StoredSettings);
    }
  }
});
</script>
