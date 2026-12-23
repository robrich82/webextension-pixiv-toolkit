<!--
 * @Author: Leo Ding <leoding86@msn.com>
 * @Date: 2024-09-08 11:31:01
 * @LastEditors: Leo Ding <leoding86@msn.com>
 * @LastEditTime: 2024-09-08 13:20:20
 * @FilePath: \webextension-pixiv-toolkit\src\options_page\components\options\option-items\DownloadSaveMode.vue
-->
<script lang="ts">
import browser from '@/modules/Extension/browser';
import { defineComponent } from 'vue';
import type { StoredSettings } from '@/modules/GlobalSettings';

export default defineComponent({
  name: 'DownloadSaveMode',

  data() {
    return {
      value: 0 as StoredSettings['downloadSaveMode']
    };
  },

  computed: {
    options() {
      return [
        {
          text: this.tl('_pack_in_zip'),
          value: 0
        },
        {
          text: this.tl('_save_in_folder'),
          value: 1
        }
      ];
    },

    subTitle(): string | undefined {
      if (this.value === 0) {
        return this.tl('_download_save_mode_0_desc');
      } else if (this.value === 1) {
        return this.tl('_download_save_mode_1_desc');
      }
    }
  },

  watch: {
    value(value: StoredSettings['downloadSaveMode'], oldValue: StoredSettings['downloadSaveMode']) {
      if ([0, 1].indexOf(value!) > -1) {
        browser.storage.local.set({ downloadSaveMode: value } satisfies StoredSettings);
      } else {
        this.value = oldValue;
      }
    }
  },

  created() {
    this.value = this.browserItems.downloadSaveMode;
  }
});
</script>

<template>
  <v-list-item>
    <template #title>{{ tl('_download_save_mode') }}</template>
    <template #subtitle>{{ subTitle }}</template>
    <template #append>
      <v-select :items="options" item-title="text" item-value="value" v-model="value" style="width: 220px"></v-select>
    </template>
  </v-list-item>
</template>
