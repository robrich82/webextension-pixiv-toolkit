<template>
  <div class="option-section">
    <v-list lines="two">
      <v-list-item @click="showRenameDialog = true">
        <template #title>{{ tl('_rename_manga') }}</template>
        <template #subtitle>{{ renameRule }}</template>
        <template #append>
          <v-btn icon ripple>
            <v-icon>$next</v-icon>
          </v-btn>
        </template>
      </v-list-item>

      <v-list-item @click="showRenameImageDialog = true">
        <template #title>{{ tl('_rename_manga_image') }}</template>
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
      :title="tl('_rename_manga')"
      :metas="renameMetas"
      :default-value="defaultRenameRule"
    ></rename-dialog>

    <rename-dialog
      v-model:show="showRenameImageDialog"
      v-model="renameImageRule"
      :title="tl('_rename_manga_image')"
      :metas="renameImageMetas"
      :default-value="defaultRenameImageRule"
    ></rename-dialog>
  </div>
</template>

<script lang="ts">
import browser from '@/modules/Extension/browser';
import RenameDialog from '@@/components/options/RenameDialog.vue';
import { defineComponent } from 'vue';
import type { RenameMeta } from '@@/components/options/renameMeta';
import type { StoredSettings } from '@/modules/GlobalSettings';

export default defineComponent({
  components: {
    'rename-dialog': RenameDialog
  },

  data() {
    return {
      showRenameDialog: false,

      defaultRenameRule: '{id}_{title}',

      renameRule: '' as StoredSettings['mangaRenameRule'],

      showRenameImageDialog: false,

      defaultRenameImageRule: 'p{pageNum}',

      renameImageRule: '' as StoredSettings['mangaRenameImageRule'],

      pageNumberStartWithOne: -2 as StoredSettings['mangaPageNumberStartWithOne'],

      pageNumberLength: -2 as StoredSettings['mangaPageNumberLength']
    };
  },

  computed: {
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
    },

    renameMetas(): RenameMeta[] {
      return [
        {
          title: this.tl('_id'),
          holder: '{id}'
        },
        {
          title: this.tl('_author_id'),
          holder: '{authorId}'
        },
        {
          title: this.tl('_title'),
          holder: '{title}'
        },
        {
          title: this.tl('_author'),
          holder: '{author}'
        },
        {
          title: this.tl('_year'),
          holder: '{year}'
        },
        {
          title: this.tl('_month'),
          holder: '{month}'
        },
        {
          title: this.tl('_day'),
          holder: '{day}'
        }
      ];
    },

    renameImageMetas(): RenameMeta[] {
      return this.renameMetas.concat({
        title: this.tl('_page_num'),
        holder: '{pageNum}'
      });
    }
  },

  watch: {
    renameRule(val: StoredSettings['mangaRenameRule']) {
      if (val === '') {
        val = this.defaultRenameRule;
      }

      browser.storage.local.set({
        mangaRenameRule: val
      } satisfies StoredSettings);
    },

    renameImageRule(val: StoredSettings['mangaRenameImageRule']) {
      if (val === '') {
        val = this.defaultRenameImageRule;
      }

      browser.storage.local.set({
        mangaRenameImageRule: val
      } satisfies StoredSettings);
    },

    pageNumberStartWithOne(val: StoredSettings['mangaPageNumberStartWithOne']) {
      browser.storage.local.set({
        mangaPageNumberStartWithOne: val
      } satisfies StoredSettings);
    },

    pageNumberLength(val: StoredSettings['mangaPageNumberLength']) {
      browser.storage.local.set({
        mangaPageNumberLength: val
      } satisfies StoredSettings);
    }
  },

  created() {
    this.renameRule = this.browserItems.mangaRenameRule;
    this.renameImageRule = this.browserItems.mangaRenameImageRule;
    this.pageNumberStartWithOne = this.browserItems.mangaPageNumberStartWithOne;
    this.pageNumberLength = this.browserItems.mangaPageNumberLength;
  }
});
</script>
