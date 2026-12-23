<template>
  <div class="option-section">
    <v-list lines="two">
      <v-list-item @click="showRenameDialog = true">
        <template #title>{{ tl('_rename') }}</template>
        <template #subtitle>{{ renameRule }}</template>
        <template #append>
          <v-btn icon ripple>
            <v-icon>$next</v-icon>
          </v-btn>
        </template>
      </v-list-item>

      <v-list-item @click="showRenameImageDialog = true">
        <template #title>{{ tl('_rename_fanbox_post_image') }}</template>
        <template #subtitle>{{ renameImageRule }}</template>
        <template #append>
          <v-btn icon ripple>
            <v-icon>$next</v-icon>
          </v-btn>
        </template>
      </v-list-item>

      <v-list-item>
        <template #title>{{ tl('_page_number_start_with_1') }}</template>
        <template #subtitle>{{ tl('_page_number_start_with_1_otherwise_start_with_0') }}</template>
        <template #append>
          <v-select
            :items="pageNumberStartWithOneOptions"
            item-title="text"
            item-value="value"
            v-model="pageNumberStartWithOne"
            style="width: 220px"
          ></v-select>
        </template>
      </v-list-item>

      <v-list-item>
        <template #title>{{ tl('_the_length_of_page_number') }}</template>
        <template #subtitle>{{ tl('_zeros_will_be_filled_at_the_beginning_of_page_number') }}</template>
        <template #append>
          <v-select
            :items="pageNumberLengthOptions"
            item-title="text"
            item-value="value"
            v-model="pageNumberLength"
            style="width: 220px"
          ></v-select>
        </template>
      </v-list-item>
    </v-list>

    <rename-dialog
      v-model:show="showRenameDialog"
      v-model="renameRule"
      :title="tl('_rename_fanbox_post')"
      :metas="renameMetas"
      :default-value="defaultRenameRule"
    ></rename-dialog>

    <rename-dialog
      v-model:show="showRenameImageDialog"
      v-model="renameImageRule"
      :title="tl('_rename_fanbox_post_image')"
      :metas="renameImageMetas"
      :default-value="defaultRenameImageRule"
    ></rename-dialog>
  </div>
</template>

<script lang="ts">
import RenameDialog from '@@/components/options/RenameDialog.vue';
import browser from '@/modules/Extension/browser';
import { defineComponent } from 'vue';
import type { RenameMeta } from '@@/components/options/renameMeta';
import type { StoredSettings } from '@/modules/GlobalSettings';

export default defineComponent({
  components: {
    'rename-dialog': RenameDialog
  },

  data() {
    return {
      renameRule: '' as StoredSettings['fanboxPostRenameRule'],

      defaultRenameRule: '{id}_{title}',

      renameImageRule: '' as StoredSettings['fanboxPostRenameImageRule'],

      defaultRenameImageRule: 'p{pageNum}',

      pageNumberStartWithOne: -2 as StoredSettings['fanboxPostPageNumberStartWithOne'],

      pageNumberLength: -2 as StoredSettings['fanboxPostPageNumberLength'],

      showRenameDialog: false,

      showRenameImageDialog: false
    };
  },

  computed: {
    renameMetas(): RenameMeta[] {
      return [
        {
          holder: '{id}',
          title: this.tl('_id')
        },
        {
          holder: '{title}',
          title: this.tl('_title')
        },
        {
          holder: '{authorId}',
          title: this.tl('_author_id')
        },
        {
          holder: '{author}',
          title: this.tl('_author')
        },
        {
          holder: '{year}',
          title: this.tl('_year')
        },
        {
          holder: '{month}',
          title: this.tl('_month')
        },
        {
          holder: '{day}',
          title: this.tl('_day')
        }
      ];
    },

    renameImageMetas(): RenameMeta[] {
      return this.renameMetas.concat({
        holder: '{pageNum}',
        title: this.tl('_page_num')
      });
    },

    pageNumberLengthOptions() {
      return [
        {
          text: this.tl('_disable'),
          value: 0
        },
        {
          text: this.tl('_dynamic'),
          value: -1
        },
        {
          text: '2',
          value: 2
        },
        {
          text: '3',
          value: 3
        },
        {
          text: '4',
          value: 4
        },
        {
          text: this.tl('_global_setting'),
          value: -2
        }
      ];
    },

    pageNumberStartWithOneOptions() {
      return [
        {
          text: this.tl('_enable'),
          value: 1
        },
        {
          text: this.tl('_disable'),
          value: 0
        },
        {
          text: this.tl('_global_setting'),
          value: -2
        }
      ];
    }
  },

  watch: {
    renameRule(val: StoredSettings['fanboxPostRenameRule']) {
      if (val === '') {
        this.renameRule = this.defaultRenameRule;
      }

      browser.storage.local.set({
        fanboxPostRenameRule: val
      } satisfies StoredSettings);
    },

    renameImageRule(val: StoredSettings['fanboxPostRenameImageRule']) {
      browser.storage.local.set({
        fanboxPostRenameImageRule: val === '' ? this.defaultRenameImageRule : val
      } satisfies StoredSettings);
    },

    pageNumberStartWithOne(val: StoredSettings['fanboxPostPageNumberStartWithOne']) {
      browser.storage.local.set({
        fanboxPostPageNumberStartWithOne: val
      } satisfies StoredSettings);
    },

    pageNumberLength(val: StoredSettings['fanboxPostPageNumberLength']) {
      browser.storage.local.set({
        fanboxPostPageNumberLength: val
      } satisfies StoredSettings);
    }
  },

  created() {
    this.renameRule = this.browserItems.fanboxPostRenameRule;
    this.renameImageRule = this.browserItems.fanboxPostRenameImageRule;
    this.pageNumberStartWithOne = this.browserItems.fanboxPostPageNumberStartWithOne;
    this.pageNumberLength = this.browserItems.fanboxPostPageNumberLength;
  }
});
</script>
