<template>
  <v-btn variant="flat" @click="buttonClickHandle">{{ !granted ? 'Grant' : 'Remove' }}</v-btn>
</template>

<script lang="ts">
import browser from '@/modules/Extension/browser';
import { defineComponent } from 'vue';
import type { PropType } from 'vue';
import type { StoredSettings } from '@/modules/GlobalSettings';

export default defineComponent({
  props: {
    itemKey: {
      required: true,
      type: String as PropType<keyof StoredSettings>
    },

    permissions: {
      required: true,
      type: Object as PropType<chrome.permissions.Permissions>
    }
  },

  data() {
    return {
      granted: false
    };
  },

  mounted() {
    this.granted = !!this.browserItems[this.itemKey];
  },

  methods: {
    buttonClickHandle() {
      let permissionsOperation: 'remove' | 'request' = this.granted ? 'remove' : 'request';

      browser.permissions[permissionsOperation](this.permissions, result => {
        if (result === true) {
          this.granted = permissionsOperation === 'request' ? true : false;

          let data: Partial<Record<keyof StoredSettings, boolean>> = {};
          data[this.itemKey] = this.granted;

          browser.storage.local.set(data);
        }
      });
    }
  }
});
</script>
