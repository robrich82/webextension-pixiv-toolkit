<template>
  <div class="option-section download-task-settings">
    <span class="option-card-title">{{ tl('_download_task_settings') }}</span>

    <v-expansion-panels>
      <v-expansion-panel>
        <v-expansion-panel-title>
          <div class="download-task-settings__title">{{ tl('_global_settings') }}</div>
        </v-expansion-panel-title>
        <v-expansion-panel-text>
          <global-task-settings></global-task-settings>
        </v-expansion-panel-text>
      </v-expansion-panel>

      <v-expansion-panel>
        <v-expansion-panel-title>
          <div class="download-task-settings__title">Pixiv {{ tl('Ugoira') }}</div>
        </v-expansion-panel-title>
        <v-expansion-panel-text>
          <ugoria-options></ugoria-options>
        </v-expansion-panel-text>
      </v-expansion-panel>

      <v-expansion-panel>
        <v-expansion-panel-title>
          <div class="download-task-settings__title">Pixiv {{ tl('Illustration') }}</div>
        </v-expansion-panel-title>
        <v-expansion-panel-text>
          <illust-options></illust-options>
        </v-expansion-panel-text>
      </v-expansion-panel>

      <v-expansion-panel>
        <v-expansion-panel-title>
          <div class="download-task-settings__title">Pixiv {{ tl('Manga') }}</div>
        </v-expansion-panel-title>
        <v-expansion-panel-text>
          <manga-options></manga-options>
        </v-expansion-panel-text>
      </v-expansion-panel>

      <v-expansion-panel>
        <v-expansion-panel-title>
          <div class="download-task-settings__title">Pixiv {{ tl('Novel') }}</div>
        </v-expansion-panel-title>
        <v-expansion-panel-text>
          <novel-options></novel-options>
        </v-expansion-panel-text>
      </v-expansion-panel>

      <v-expansion-panel>
        <v-expansion-panel-title>
          <div class="download-task-settings__title">Pixiv Comic</div>
        </v-expansion-panel-title>
        <v-expansion-panel-text>
          <pixiv-comic-options></pixiv-comic-options>
        </v-expansion-panel-text>
      </v-expansion-panel>

      <v-expansion-panel>
        <v-expansion-panel-title>
          <div class="download-task-settings__title">Fanbox</div>
        </v-expansion-panel-title>
        <v-expansion-panel-text>
          <fanbox-post-settings></fanbox-post-settings>
        </v-expansion-panel-text>
      </v-expansion-panel>
    </v-expansion-panels>
  </div>
</template>

<script lang="ts">
import GlobalTaskSettings from '@@/components/options/GlobalTaskSettings.vue';
import UgoiraOptions from '@@/components/options/UgoiraOptions.vue';
import IllustrationOptions from '@@/components/options/IllustrationOptions.vue';
import MangaOptions from '@@/components/options/MangaOptions.vue';
import NovelOptions from '@@/components/options/NovelOptions.vue';
import PixivComicOptions from '@@/components/options/PixivComicOptions.vue';
import FanboxPostSettings from '@@/components/options/FanboxPostSettings.vue';
import { defineComponent } from 'vue';

export default defineComponent({
  name: 'download-task-settings',

  components: {
    'global-task-settings': GlobalTaskSettings,
    'ugoria-options': UgoiraOptions,
    'illust-options': IllustrationOptions,
    'manga-options': MangaOptions,
    'novel-options': NovelOptions,
    'pixiv-comic-options': PixivComicOptions,
    'fanbox-post-settings': FanboxPostSettings
  }
});
</script>

<style lang="scss">
.download-task-settings {
  .v-list-item {
    padding: 0 24px;
  }
}

.download-task-settings__title {
  font-size: 18px;
}
</style>
