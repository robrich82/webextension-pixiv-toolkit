<!--
 * @Author: Leo Ding <leoding86@msn.com>
 * @Date: 2024-09-08 10:55:45
 * @LastEditors: Leo Ding <leoding86@msn.com>
 * @LastEditTime: 2024-09-08 11:52:31
 * @FilePath: \webextension-pixiv-toolkit\src\options_page\components\options\option-items\ZipDownloads.vue
-->
<!--
 * @Author: Leo Ding <leoding86@msn.com>
 * @Date: 2024-09-08 10:55:45
 * @LastEditors: Leo Ding <leoding86@msn.com>
 * @LastEditTime: 2024-09-08 11:15:17
 * @FilePath: \webextension-pixiv-toolkit\src\options_page\components\options\option-items\ZipDownloads.vue
-->
<script lang="ts">
import browser from '@/modules/Extension/browser';
import { defineComponent } from 'vue';
import type { StoredSettings } from '@/modules/GlobalSettings';

export default defineComponent({
  name: 'ZipDownloads',

  data() {
    return {
      value: 1 as StoredSettings['globalZipMultipleImages'],
      showThis: false
    };
  },

  computed: {
    options() {
      return [
        {
          text: this.tl('_enable'),
          value: 1
        },
        {
          text: this.tl('_only_if_the_work_has_multiple_images'),
          value: 2
        },
        {
          text: this.tl('_only_when_downloading_multiple_images'),
          value: 3
        },
        {
          text: this.tl('_disable'),
          value: 0
        }
      ];
    }
  },

  watch: {
    value(value: StoredSettings['globalZipMultipleImages'], oldValue: StoredSettings['globalZipMultipleImages']) {
      if ([0, 1, 2, 3].indexOf(value!) > -1) {
        browser.storage.local.set({ globalZipMultipleImages: value } satisfies StoredSettings);
      } else {
        this.value = oldValue;
      }
    }
  },

  created() {
    this.showThis = this.browserItems.downloadSaveMode === 0;
    this.value = this.browserItems.globalZipMultipleImages;

    browser.storage.onChanged.addListener(changes => {
      if ('downloadSaveMode' in changes) {
        this.showThis = changes['downloadSaveMode'].newValue === 0;
      }
    });
  }
});
</script>

<template>
  <v-list-item v-if="showThis">
    <template #title>{{ tl('_zip_multiple_images') }}</template>
    <template #append>
      <v-select :items="options" item-title="text" item-value="value" v-model="value" style="width: 220px"></v-select>
    </template>
  </v-list-item>
</template>
