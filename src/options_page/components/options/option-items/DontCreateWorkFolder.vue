<script lang="ts">
import browser from '@/modules/Extension/browser';
import { defineComponent } from 'vue';
import type { StoredSettings } from '@/modules/GlobalSettings';

export default defineComponent({
  name: 'DontCreateWorkFolder',

  data() {
    return {
      showThis: false,
      value: 0 as StoredSettings['dontCreateWorkFolder']
    };
  },

  computed: {
    options() {
      return [
        {
          text: this.tl('_always_create'),
          value: 0
        },
        {
          text: this.tl('_only_if_the_work_has_one_image'),
          value: 1
        },
        {
          text: this.tl('_only_when_downloading_one_image'),
          value: 3
        },
        {
          text: this.tl('_always_dont'),
          value: 2
        }
      ];
    }
  },

  watch: {
    value(value: StoredSettings['dontCreateWorkFolder'], oldValue: StoredSettings['dontCreateWorkFolder']) {
      if ([0, 1, 2, 3].indexOf(value!) > -1) {
        browser.storage.local.set({ dontCreateWorkFolder: value } satisfies StoredSettings);
      } else {
        this.value = oldValue;
      }
    }
  },

  created() {
    this.showThis = this.browserItems.downloadSaveMode === 1;
    this.value = this.browserItems.dontCreateWorkFolder;

    browser.storage.onChanged.addListener(changes => {
      if ('downloadSaveMode' in changes) {
        this.showThis = changes.downloadSaveMode.newValue === 1;
      }
    });
  }
});
</script>

<template>
  <v-list-item v-if="showThis">
    <template #title>{{ tl('_dont_create_work_folder') }}</template>
    <template #subtitle>{{ tl('_dont_create_work_folder_desc') }}</template>
    <template #append>
      <v-select :items="options" item-title="text" item-value="value" v-model="value" style="width: 220px"></v-select>
    </template>
  </v-list-item>
</template>
