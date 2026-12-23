<template>
  <v-card class="download-task">
    <v-card-text>
      <div class="download-task__title">{{ data.title }}</div>
      <div class="download-task__url">
        <a :href="data.url" target="_blank">{{ data.url }}</a> <v-icon size="small">$openInNew</v-icon>
      </div>
      <div class="download-task__progress" :title="(processProgress > 0 ? processProgress : downloadProgress) + '%'">
        <v-progress-linear
          v-if="processProgress == 0"
          v-model="downloadProgress"
          color="primary"
          height="5"
        ></v-progress-linear>
        <v-progress-linear v-else v-model="processProgress" color="primary" height="5"></v-progress-linear>
      </div>
      <div class="download-task__section">
        <div class="download-task__state" :title="failureReason || undefined">
          {{ readableState(data.state)
          }}<span v-if="failureReason" class="download-task__error">: {{ failureReason }}</span>
        </div>
        <div class="download-task__actions">
          <slot name="actions"></slot>
        </div>
      </div>
    </v-card-text>
    <div class="download-task__type-tag">{{ tag }}</div>
  </v-card>
</template>

<script lang="ts">
import { defineComponent } from 'vue';
import type { PropType } from 'vue';
import type { DownloadTaskJson } from '@@/modules/DownloadTasks/AbstractDownloadTask';

export default defineComponent({
  name: 'download-task',

  props: {
    data: {
      type: Object as PropType<DownloadTaskJson>,
      required: true,
      validator(data: Partial<Record<keyof DownloadTaskJson, unknown>> | null) {
        if (!data || typeof data !== 'object') {
          return false;
        }

        if (typeof data.id !== 'string' || typeof data.title !== 'string' || typeof data.url !== 'string') {
          return false;
        }

        if (typeof data.progress !== 'string' && typeof data.progress !== 'number') {
          return false;
        }

        if (data.processProgress && typeof data.processProgress !== 'number') {
          return false;
        }

        return typeof data.state === 'number';
      }
    },

    tag: {
      type: String,
      default: 'Untagged'
    }
  },

  data() {
    return {
      //
    };
  },

  computed: {
    downloadProgress() {
      return this.data.progress * 100;
    },

    processProgress() {
      if (!this.data.processProgress) {
        return 0;
      } else {
        return this.data.processProgress * 100;
      }
    },

    failureReason(): string {
      return this.data.state === -1 && this.data.error ? this.data.error : '';
    }
  },

  created() {
    //
  },

  methods: {
    readableState(state: number): string {
      switch (state) {
        case 1:
          return 'Pending';
        case 2:
          return 'Downloading';
        case 3:
          return 'Paused';
        case 4:
          return 'Complete';
        case -1:
          return 'Failure';
        case 99:
          return 'Processing';
        default:
          return 'Unkown';
      }
    }
  }
});
</script>

<style lang="scss">
// One line, so the card keeps the fixed height the download manager's scroller expects.
.download-task__state {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.download-task__error {
  color: #ff5252;
}
</style>
