<template>
  <v-container>
    <download-task-settings style="margin-bottom: 30px"></download-task-settings>

    <download-options style="margin-bottom: 30px"></download-options>

    <history-options style="margin-bottom: 30px"></history-options>

    <search-options v-if="false"></search-options>

    <interface-options style="margin-bottom: 30px"></interface-options>

    <other-options style="margin-bottom: 30px"></other-options>
  </v-container>
</template>

<script lang="ts">
import '@@/assets/global.scss';
import DownloadTaskSettings from '@@/components/options/DownloadTaskSettings.vue';
import DownloadOptions from '@@/components/options/DownloadOptions.vue';
import HistoryOptions from '@@/components/options/HistoryOptions.vue';
import SearchOptions from '@@/components/options/SearchOptions.vue';
import InterfaceOptions from '@@/components/options/InterfaceOptions.vue';
import OtherOptions from '@@/components/options/OtherOptions.vue';
import { defineComponent } from 'vue';

export default defineComponent({
  name: 'Options',

  components: {
    'download-task-settings': DownloadTaskSettings,
    'download-options': DownloadOptions,
    'history-options': HistoryOptions,
    'search-options': SearchOptions,
    'interface-options': InterfaceOptions,
    'other-options': OtherOptions
  }
});
</script>

<style lang="scss">
#app {
  .option-section {
    .option-card-title {
      display: block;
      font-size: 20px;
      font-weight: 700;
      margin-bottom: 10px;
      color: rgb(var(--v-theme-on-background));
    }
  }
}
</style>
