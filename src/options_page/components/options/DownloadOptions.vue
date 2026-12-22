<template>
  <div class="option-section">
    <span class="option-card-title">{{ tl('Downloads') }}</span>

    <v-card style="margin-bottom: 30px">
      <v-list lines="two">
        <!-- Full opacity: faded, the error colour is too faint on the dark theme. -->
        <v-list-item style="--v-list-item-subtitle-opacity: 1">
          <template #title>{{ tl('_max_process_download_tasks') }}</template>
          <template #subtitle
            ><span class="text-error">{{
              tl('_running_too_many_download_tasks_at_same_time_may_be_cause_high_CPU_usage')
            }}</span></template
          >
          <template #append>
            <v-text-field reverse v-model="maxProcessDownloadTasks" type="number" style="width: 100px"></v-text-field>
          </template>
        </v-list-item>

        <!-- <v-list-item>
          <template #title>{{ tl('_create_a_specified_number_of_download_tasks') }}</template>
          <template #subtitle>{{ tl('_create_a_specified_number_of_download_tasks_when_downloading_illustration_or_manga') }}</template>
          <template #append>
            <v-select
              :items="[1, 2, 3, 4, 5]"
              v-model="downloadTasksWhenDownloadingImages"
              type="value"
              style="width:100px;"
            ></v-select>
          </template>
        </v-list-item> -->

        <v-list-item>
          <template #title>{{ tl('_download_metadata') }}</template>
          <template #subtitle>{{
            tl('_download_metadata_when_downloading_works_only_support_works_from_pixiv_main_site')
          }}</template>
          <template #append>
            <v-switch v-model="enableDownloadMetadata"></v-switch>
          </template>
        </v-list-item>

        <downloads-shelf-option v-if="$_browser !== 'firefox'"></downloads-shelf-option>

        <v-list-item>
          <template #title>{{ tl('setting_relative_location') }}</template>
          <template #subtitle>{{ downloadRelativeLocationPreview }}</template>
          <template #append>
            <v-btn variant="flat" @click="openDownloadRelativeLocationDialog()">{{ tl('Change') }}</v-btn>
          </template>
        </v-list-item>

        <v-list-item>
          <template #title> {{ tl('_multiple_downloads_time_gap') }} {{ tl('_unit_ms') }} </template>
          <template #subtitle>
            {{ tl('_add_time_gap_between_each_file_download_to_prevent_download_issue') }}
          </template>
          <template #append>
            <v-text-field reverse v-model="multipleDownloadsGapTime" type="number" style="width: 100px"></v-text-field>
          </template>
        </v-list-item>
      </v-list>
    </v-card>

    <v-dialog v-model="showDownloadRelativeLocationDialog" max-width="560">
      <v-card>
        <v-card-text>
          <h2>{{ tl('setting_relative_location') }}</h2>
          <v-text-field
            v-model="downloadRelativeLocation"
            :error-messages="downloadRelativeFieldErrorMessages"
            @blur="onDownloadRelativeLocationFieldBlurHandler"
            placeholder="pixiv_downloads/"
            persistent-hint
          ></v-text-field>
          <p style="font-size: 12px" v-html="hint"></p>
        </v-card-text>
      </v-card>
    </v-dialog>
  </div>
</template>

<script lang="ts">
import GrantPermissionsBtn from '@@/components/options/GrantPermissionsBtn.vue';
import DownloadsShelfOption from '@@/components/options/DownloadsShelfOption.vue';
import browser from '@/modules/Extension/browser';
import defaultSettings from '@/config/default';
import { defineComponent } from 'vue';
import type { StoredSettings } from '@/modules/GlobalSettings';

interface DownloadOptionsData {
  showDownloadRelativeLocationDialog: boolean;
  hasDownloadsPermission: boolean;
  downloadSaveAs: boolean;
  downloadTasksWhenDownloadingImages: StoredSettings['downloadTasksWhenDownloadingImages'];
  /** A string once its field is edited. */
  maxProcessDownloadTasks: number | string;
  /** A string once its field is edited. */
  multipleDownloadsGapTime: number | string;
  enableDownloadMetadata: boolean;
  downloadRelativeFieldErrorMessages: string[];
  downloadRelativeLocation: StoredSettings['downloadRelativeLocation'];
}

/** Set in `created()`, so not reactive. */
interface DownloadOptionsFields {
  locationRegex: RegExp;
  /** The last valid location, which a blur puts back over an invalid one. */
  oldDownloadRelativeLocation: StoredSettings['downloadRelativeLocation'];
}

export default defineComponent({
  components: {
    'grant-permissions-btn': GrantPermissionsBtn,
    'downloads-shelf-option': DownloadsShelfOption
  },

  data() {
    return {
      showDownloadRelativeLocationDialog: false,
      hasDownloadsPermission: false,
      downloadSaveAs: false,
      downloadTasksWhenDownloadingImages: 3,
      maxProcessDownloadTasks: 3,
      multipleDownloadsGapTime: 150,
      enableDownloadMetadata: false,
      downloadRelativeFieldErrorMessages: [],
      downloadRelativeLocation: ''
    } satisfies DownloadOptionsData as DownloadOptionsData as DownloadOptionsData & DownloadOptionsFields;
  },

  computed: {
    downloadRelativeLocationPreview() {
      return this.downloadRelativeLocation === '' ? this.tl('_not_set') : this.downloadRelativeLocation;
    },

    hint() {
      let hint = this.tl('relative_location_hint');

      let replaceStr = '[RELATIVE_LOCATION]';

      if (this.downloadRelativeLocation && !this.locationRegex.test(this.downloadRelativeLocation)) {
        this.downloadRelativeFieldErrorMessages.push('Invalid input, example: "pixiv_downloads/"');
      } else {
        this.downloadRelativeFieldErrorMessages = [];

        if (this.downloadRelativeLocation) {
          replaceStr = this.downloadRelativeLocation;
        }
      }

      hint = hint.replace('{{downloadRelativeLocation}}', replaceStr);

      return hint;
    }
  },

  watch: {
    downloadSaveAs(val: boolean) {
      browser.storage.local.set({
        downloadSaveAs: val
      } satisfies StoredSettings);
    },

    maxProcessDownloadTasks(
      val: DownloadOptionsData['maxProcessDownloadTasks'],
      oldVal: DownloadOptionsData['maxProcessDownloadTasks']
    ) {
      val = parseInt(String(val));

      // An emptied field, or a page that read storage before the install defaults landed.
      if (Number.isNaN(val)) {
        return;
      }

      if (val < 1) {
        this.maxProcessDownloadTasks = val = 1;
      }

      browser.storage.local.set({
        maxProcessDownloadTasks: val
      } satisfies StoredSettings);
    },

    multipleDownloadsGapTime(val: DownloadOptionsData['multipleDownloadsGapTime']) {
      browser.storage.local.set({
        multipleDownloadsGapTime: parseInt(String(val))
      } satisfies StoredSettings);
    },

    enableDownloadMetadata(val: boolean) {
      browser.storage.local.set({
        enableDownloadMetadata: !!val
      } satisfies StoredSettings);
    }
  },

  created() {
    /**
     * Non-reactive property
     */
    this.locationRegex = /^([^./]+\/)*$/i;
    this.downloadRelativeLocation = this.oldDownloadRelativeLocation = this.browserItems.downloadRelativeLocation;
    this.enableDownloadMetadata = !!this.browserItems.enableDownloadMetadata;
    this.downloadSaveAs = !!this.browserItems.downloadSaveAs;
    this.downloadTasksWhenDownloadingImages = this.browserItems.downloadTasksWhenDownloadingImages;
    // Missing before the install defaults land; null (Chrome) or NaN (Firefox) if a NaN was saved.
    const maxProcessDownloadTasks = parseInt(String(this.browserItems.maxProcessDownloadTasks));
    this.maxProcessDownloadTasks = Number.isNaN(maxProcessDownloadTasks)
      ? defaultSettings.maxProcessDownloadTasks
      : maxProcessDownloadTasks;
    this.multipleDownloadsGapTime = parseInt(String(this.browserItems.multipleDownloadsGapTime)) || 150;
  },

  methods: {
    openDownloadRelativeLocationDialog() {
      this.showDownloadRelativeLocationDialog = true;
    },

    onDownloadRelativeLocationFieldBlurHandler() {
      // null or undefined is tested as that word, which fails for want of a trailing slash.
      if (this.locationRegex.test(this.downloadRelativeLocation as string)) {
        browser.storage.local.set({
          downloadRelativeLocation: this.downloadRelativeLocation
        } satisfies StoredSettings);
        this.oldDownloadRelativeLocation = this.downloadRelativeLocation;
      } else {
        this.downloadRelativeLocation = this.oldDownloadRelativeLocation;
      }
    }
  }
});
</script>
