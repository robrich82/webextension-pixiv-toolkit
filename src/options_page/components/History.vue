<template>
  <div class="container container--small page-history">
    <v-alert type="warning" v-if="!enableSaveVisitHistory">{{ tl('_save_visit_history_has_been_disabled') }}</v-alert>

    <div class="history__header">
      <!-- Searchbar -->
      <v-text-field
        class="search-panel"
        single-line
        variant="solo"
        flat
        :placeholder="tl('_search_history')"
        v-model="searchQuery"
      ></v-text-field>
      <!-- /Searchbar -->
    </div>

    <div class="history__header-action">
      <v-btn variant="text" icon @click="disableBlurOnRClicked">
        <v-icon>{{ disableBlurOnR ? '$eye' : '$eyeOff' }}</v-icon>
      </v-btn>
    </div>

    <div class="history-items" v-if="historyItems.length > 0">
      <recycle-scroller
        class="scroller"
        :items="historyItems"
        page-mode
        key-field="id"
        :item-size="coverSize.height + 10"
        v-slot="{ item }"
      >
        <v-card class="history-item">
          <div
            class="history-item__thumb"
            @click="openInNew(item)"
            :style="{ width: coverSize.width + 'px', height: coverSize.height + 'px' }"
          >
            <cacheable-image
              class="history-item__thumb-body"
              :class="{ 'history-item__thumb-body--blur': item.r && !disableBlurOnR }"
              :src="item.cover || ''"
              mode="background"
            ></cacheable-image>
          </div>
          <div class="history-item__info">
            <div class="history-item__info-entity history-item__info-entity--blod">
              <span
                v-if="displayWorkTypeLabel"
                class="history-item__info-tag"
                :class="`history-item__info-tag--type${item.type}`"
                >{{ castWorkType(item) }}</span
              >
              <span v-if="item.downloaded_at" class="history-item__info-tag history-item__info-tag--success">{{
                tl('_downloaded')
              }}</span>
              {{ item.title }}
            </div>
            <div class="history-item__info-entity history-item__info-entity--sub">
              <a :href="item.url" target="_blank">{{ item.url }}</a> <v-icon size="small">$openInNew</v-icon>
            </div>
            <div class="history-item__info-entity history-item__info-entity--sub">{{ castDate(item.visited_at) }}</div>
          </div>
          <div class="history-item__actions">
            <v-btn class="history-item__actions-btn" variant="text" icon size="small" @click="deleteOne(item)">
              <svg
                class="c01204"
                fill="currentColor"
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 2048 2048"
                width="16"
                height="16"
              >
                <path
                  d="M1115 1024l690 691-90 90-691-690-691 690-90-90 690-691-690-691 90-90 691 690 691-690 90 90-690 691z"
                ></path>
              </svg>
            </v-btn>
          </div>
        </v-card>
      </recycle-scroller>
    </div>

    <p v-if="!loading && statusNotice" class="history__status-notice">
      {{ statusNotice }}
    </p>

    <div style="text-align: center; clear: both; margin-top: 20px" v-if="loading">
      <v-progress-circular indeterminate color="primary"></v-progress-circular>
    </div>

    <v-dialog v-model="confirmDialog" width="500">
      <v-card>
        <v-card-title>{{ tl('_notice') }}</v-card-title>
        <v-card-text>
          <p style="font-size: 14px">{{ tl('_this_operation_cannot_be_reversed_are_you_sure') }}</p>
        </v-card-text>
        <v-card-actions>
          <v-spacer></v-spacer>
          <v-btn @click="deleteIllust" color="error">{{ tl('_delete') }}</v-btn>
          <v-btn @click="confirmDialog = false">{{ tl('_keep') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<script lang="ts">
import 'vue-virtual-scroller/dist/vue-virtual-scroller.css';
import { RecycleScroller } from 'vue-virtual-scroller';
import CacheableImage from '@@/components/CacheableImage.vue';
import Db from '@/modules/Db/Db';
import itemTypeMaps from '@/config/itemTypeMaps';
import moment from 'moment';
import browser from '@/modules/Extension/browser';
import { defineComponent } from 'vue';
import type { BackgroundMessage } from '@/background/messages';
import type { StoredHistoryEntry } from '@/modules/Db/Db';
import type HistoryRepo from '@/modules/Db/Repository/HistoryRepo';
import type { StoredSettings } from '@/modules/GlobalSettings';

interface HistoryData {
  total: number;
  historyItems: StoredHistoryEntry[];
  totalLoaded: number;
  page: number;
  disableBlurOnR: boolean;
  loading: boolean;
  allLoaded: boolean;
  confirmDialog: boolean;
  /** The entry the open delete prompt asks about. */
  itemDeleteReady: StoredHistoryEntry | null;
  searchQuery: string;
  searchTimeout: ReturnType<typeof setTimeout> | null;
  enableSaveVisitHistory: StoredSettings['enableSaveVisitHistory'];
  itemTypeMaps: typeof itemTypeMaps;
}

/** Set in `created()`, so not reactive. */
interface HistoryFields {
  /** Bumped whenever the list is reset, so pages still in flight are discarded. */
  listGeneration: number;
  historyRepo: HistoryRepo;
}

export default defineComponent({
  components: {
    'cacheable-image': CacheableImage,
    'recycle-scroller': RecycleScroller
  },

  data() {
    return {
      total: 0,
      historyItems: [],
      totalLoaded: 0,
      page: 1,
      disableBlurOnR: false,
      loading: false,
      allLoaded: false,
      confirmDialog: false,
      itemDeleteReady: null,
      searchQuery: '',
      searchTimeout: null,
      enableSaveVisitHistory: true,
      itemTypeMaps
    } satisfies HistoryData as HistoryData as HistoryData & HistoryFields;
  },

  created() {
    /**
     * Init some data
     */
    this.enableSaveVisitHistory = this.browserItems.enableSaveVisitHistory;
    this.disableBlurOnR = !!this.browserItems.historyDisableBlurOnR;
    this.listGeneration = 0;

    this.historyRepo = Db.getDb().historyRepo();

    this.loadHistoryItems();

    window.addEventListener('scroll', this.handleScroll);
  },

  beforeUnmount() {
    window.removeEventListener('scroll', this.handleScroll);
  },

  computed: {
    statusNotice(): string {
      if (this.historyItems.length <= 0) {
        return this.tl('_there_is_no_any_history');
      } else {
        return '';
      }
    },

    timeFormat(): string {
      return this.$i18n.locale === 'zh_CN' ? 'A h:mm' : 'h:mmA';
    },

    disableBlurOnRText() {
      return this.tl(this.disableBlurOnR ? '_enable_mask' : '_disable_mask');
    },

    displayWorkTypeLabel() {
      return this.browserItems.displayWorkTypeLabel;
    },

    coverSize() {
      let height;

      switch (this.browserItems.workCoverSize) {
        case 1:
          height = 80;
          break;
        case 2:
          height = 110;
          break;
        case 3:
        default:
          height = 150;
      }

      return {
        width: Math.floor(height * 1.25),
        height: height
      };
    }
  },

  watch: {
    searchQuery(val: string) {
      if (this.searchTimeout) {
        clearTimeout(this.searchTimeout);
      }

      this.searchTimeout = setTimeout(() => {
        this.historyItems = [];
        this.page = 1;
        this.totalLoaded = 0;
        this.allLoaded = false;
        this.listGeneration++;
        this.loading = false;

        if (val.trim().length > 0) {
          this.searchHistoryItems();
        } else {
          this.loadHistoryItems();
        }
      }, 600);
    }
  },

  methods: {
    castDate(time: number): string {
      return moment.unix(time).format(this.timeFormat);
    },

    castWorkType(item: StoredHistoryEntry): string {
      let type = itemTypeMaps[item.type as keyof typeof itemTypeMaps];

      if (type) {
        return itemTypeMaps[item.type as keyof typeof itemTypeMaps];
      } else {
        return 'uncatelogued';
      }
    },

    handleScroll() {
      if (
        document.documentElement.scrollHeight - window.innerHeight - window.scrollY < window.innerHeight / 2 &&
        !this.loading &&
        !this.allLoaded
      ) {
        if (this.searchQuery.trim().length > 0) {
          this.searchHistoryItems();
        } else {
          this.loadHistoryItems();
        }
      }
    },

    openInNew(item: StoredHistoryEntry): void {
      window.open(item.url, '_blank');
    },

    deleteOne(illust: StoredHistoryEntry): void {
      this.confirmDialog = true;

      /**
       * Cache item ready to delete
       */
      this.itemDeleteReady = illust;
    },

    /** Only call it once `deleteOne` has set the entry. */
    deleteIllust(): void {
      this.confirmDialog = false;

      let index = this.historyItems.indexOf(this.itemDeleteReady!);

      if (index > -1) {
        this.historyItems.splice(index, 1);
        this.total--;
      }

      browser.runtime.sendMessage({
        to: 'ws',
        action: 'history:deleteItem',
        args: {
          uid: this.itemDeleteReady!.uid
        }
      } satisfies BackgroundMessage);
    },

    /**
     * Get history items
     */
    async loadHistoryItems(): Promise<void> {
      if (this.loading) {
        return;
      }

      this.loading = true;

      let generation = this.listGeneration;
      let items = await this.historyRepo.getItems({ page: this.page });

      if (generation !== this.listGeneration) {
        return;
      }

      if (items.length > 0) {
        this.historyItems = this.historyItems.concat(items);
        this.page++;
      } else {
        this.allLoaded = true;
      }

      this.loading = false;
    },

    /**
     * Search histories
     */
    async searchHistoryItems(): Promise<void> {
      if (this.loading) {
        return;
      }

      this.loading = true;

      let generation = this.listGeneration;
      let items = await this.historyRepo.searchItems({ page: this.page, query: this.searchQuery });

      if (generation !== this.listGeneration) {
        return;
      }

      if (items.length > 0) {
        this.historyItems = this.historyItems.concat(items);
        this.page++;
      } else {
        this.allLoaded = true;
      }

      this.loading = false;
    },

    disableBlurOnRClicked() {
      this.disableBlurOnR = !this.disableBlurOnR;
      browser.storage.local.set({ historyDisableBlurOnR: this.disableBlurOnR } satisfies StoredSettings);
    }
  }
});
</script>

<style lang="scss">
.page-history {
  .history__header-action {
    :first-child {
      margin-left: 0;
    }

    .v-selection-control {
      display: inline-block;
      box-sizing: border-box;
      margin-top: 5px;
      padding-top: 0px;
      height: 36px;
      position: relative;
      top: 4px;
      left: 10px;
    }
  }

  .history__header {
    position: -webkit-sticky;
    position: sticky;
    top: 80px;
    z-index: 5;

    .v-field {
      box-shadow: 0 0 3px 0 rgba(0, 0, 0, 0.3);
    }

    .v-input__details {
      display: none;
    }
  }

  .history-date {
    padding-top: 15px;
    font-size: 18px;
  }

  .history-items {
    position: relative;
    margin-top: 8px;

    .scroller {
      width: 100%;
      height: 100%;
    }

    .history-item {
      position: relative;
      display: flex;
      flex-direction: row;
      box-sizing: border-box;

      &:hover {
        // Blended over the surface: the card's own background would otherwise be replaced.
        background: color-mix(
          in srgb,
          rgb(var(--v-theme-on-surface)) calc(var(--v-hover-opacity) * 100%),
          rgb(var(--v-theme-surface))
        );

        .history-item__actions {
          width: 120px;
        }
      }
    }

    .history-item__thumb {
      position: relative;
      cursor: pointer;
      overflow: hidden;
      background: url(../../statics/img/rthumb.png) center center no-repeat;
      border-top-left-radius: 5px;
      border-bottom-left-radius: 5px;
    }

    .history-item__thumb-body {
      position: absolute;
      width: 100%;
      height: 100%;
      transition: opacity 0.5s;
    }

    .history-item__thumb-body--blur {
      opacity: 0;

      &:hover {
        opacity: 1;
      }
    }

    .history-item__info {
      flex: auto;
      padding-left: 8px;
    }

    .history-item__info-entity {
      font-size: 12px;
      width: 380px;
      white-space: nowrap;
      text-overflow: ellipsis;
      overflow: hidden;
      margin-top: 6px;

      a {
        text-decoration: none;
        color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));

        &:hover {
          text-decoration: underline;
        }
      }
    }

    .history-item__info-entity--blod {
      font-weight: 700;
    }

    .history-item__info-entity--sub {
      color: #999;
    }

    .history-item__info-tag {
      position: relative;
      display: inline-block;
      margin-right: 5px;
      padding: 1px 8px;
      background: #3367d6;
      color: #fff;
      font-weight: 300;
      border-radius: 20px;

      &--success {
        color: #fff;
        background: green;
      }
    }

    .history-item__actions {
      width: 0;
      text-align: right;
      overflow: hidden;
    }

    .history-item__actions-btn {
      color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));
    }
  }

  .history__status-notice {
    font-size: 14px;
    text-align: center;
    line-height: 4;
    color: #999;
  }
}

.search-panel {
  margin: 10px 0;
  box-shadow: none;

  .v-field {
    box-shadow: none !important;
    border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
    border-radius: 100px !important;
  }
}

// override
.cacheable-image-bg {
  transition: transform 300ms;

  &:hover {
    transform: scale(1.1);
  }
}

.vue-recycle-scroller__item-wrapper {
  overflow: visible;
}
</style>
