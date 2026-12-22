<!--
 * @Author: Leo Ding <leoding86@msn.com>
 * @Date: 2024-08-08 08:43:42
 * @LastEditors: Leo Ding <leoding86@msn.com>
 * @LastEditTime: 2024-08-11 17:20:18
-->
<template>
  <control-panel
    v-if="showApp"
    :lastError="lastError"
    :panelStyle="browserItems.downloadPanelStyle"
    :panelPosition="browserItems.downloadPanelPosition"
    :class="downloadButtonType"
  >
    <ptk-button v-if="restricted" class="ptk__restricted" disabled>{{ tl('_post_restricted') }}</ptk-button>
    <template v-else-if="!isUgoira">
      <ptk-button @click="download">{{ tl('_download') }}{{ generalTaskProgressText }}</ptk-button>
    </template>
    <template v-else>
      <ptk-button @click="download({ ugoiraConvertType: 'apng' })"
        >{{ tl('_download_apng') }}{{ apngProgress }}</ptk-button
      >

      <ptk-button @click="download({ ugoiraConvertType: 'gif' })"
        >{{ tl('_download_gif') }}{{ gifProgress }}</ptk-button
      >

      <ptk-button @click="download({ ugoiraConvertType: 'webm' })"
        >{{ tl('_download_webm') }}{{ webmProgress }}</ptk-button
      >

      <ptk-button @click="download({ ugoiraConvertType: 'mp4' })"
        >{{ tl('_download_mp4') }}{{ mp4Progress }}</ptk-button
      >

      <ptk-button @click="download({ ugoiraConvertType: 'mkv' })"
        >{{ tl('_download_mkv') }}{{ mkvProgress }}</ptk-button
      >

      <ptk-button @click="download({ ugoiraConvertType: 'mov' })"
        >{{ tl('_download_mov') }}{{ movProgress }}</ptk-button
      >

      <ptk-button @click="download({ ugoiraConvertType: 'zip' })"
        >{{ tl('_download_zip') }}{{ zipProgress }}</ptk-button
      >
    </template>
    <page-selector
      ref="pageSelector"
      v-if="pages && pages.length > 1"
      :items="pages"
      @select="pageSelectorSelectHandler"
      @download="pageSelectorDownloadHandler"
    ></page-selector>
    <div class="ptk__download-added-notice" v-show="showNotice">
      {{ noticeMessage }}
    </div>
    <ptk-button v-if="browserItems.showPixivOmina && resource" class="ptk__pixiv-omina__btn" @click="passToPixivOmina"
      >Pixiv Omina</ptk-button
    >
  </control-panel>
</template>

<script lang="ts">
import '@/content_scripts/styles/dark.scss';
import Adapter from '@/content_scripts/modules/Adapter';
import Button from '@/content_scripts/components/Button.vue';
import ControlPanel from '@/content_scripts/components/ControlPanel.vue';
import PageSelector from '@/content_scripts/components/PageSelector.vue';
import browser from '@/modules/Extension/browser';
import DownloadTaskObserver from '../modules/DownloadTaskObserver';
import moment from 'moment';
import { defineComponent } from 'vue';
import type { BackgroundMessage, BackgroundResult } from '@/background/messages';
import type { PageResource, PixivIllustResource } from '@/modules/PageResource';
import type { ResourceContext } from '@/modules/PageResource/AbstractResource';
import type { ComicPage } from '@/modules/Parser/PixivComic/EpisodeParser';
import type { DownloadManagerMessage, DownloadManagerResult } from '@/options_page/messages';
import type { UgoiraFormat } from '@/options_page/modules/UgoiraEncoders/codecs';
import type { AddDownloadOptions, SentResourceContext } from '@/options_page/services/DownloadService';

// AbstractDownloadTask's pending, downloading and processing states: queued or under way.
const ACTIVE_TASK_STATES = [1, 2, 99];

// AbstractDownloadTask's failure state.
const FAILURE_TASK_STATE = -1;

const FAILED_MARK = ' ✘';

interface UgoiraTaskProgress {
  /** Download progress, 0 to 1. */
  d: number;
  /** Conversion progress, 0 to 1. */
  p: number;
  active: boolean;
  failed: boolean;
}

interface AppData {
  lastError: string;
  isDark: boolean;
  /** The pages' preview urls. All empty for pages that need resolving: PageSelector gets those from updatePage(). */
  pages: string[];
  resource: PageResource | null;
  /** The post is locked for this session, so there's no resource. */
  restricted: boolean;
  selectedIndexes: number[];
  /** When the work was downloaded, in Unix seconds; 0 when it wasn't, or download history is off. */
  downloadedAt: number;
  showNotice: boolean;
  noticeMessage: string;
  ugoiraTaskProgresses: Record<UgoiraFormat, UgoiraTaskProgress>;
  generalTaskProgress: number;
  /** The task is queued or under way, so its progress shows even at 0%. */
  generalTaskActive: boolean;
  /** The task's last status was a failure. */
  generalTaskFailed: boolean;
}

/** Set in `created()`, so not reactive. */
interface AppFields {
  adapter: Adapter;
  noticeCloseTimeout: ReturnType<typeof setTimeout> | undefined;
  downloadTaskObserver: DownloadTaskObserver;
  /** Goes up on each page change, so work started for an earlier page can tell it's stale. */
  pageChangeToken: number;
  /** Blob urls the page resolver made for this page's previews, revoked when the page goes. */
  previewUrls: string[];
}

/** Which button was clicked; unset unless the work is an ugoira. */
interface DownloadChoice {
  ugoiraConvertType?: UgoiraFormat;
}

/** `download:addDownload`'s args, as plain data. */
interface DownloadArgs {
  unpackedResource: SentResourceContext;
  options: AddDownloadOptions;
}

interface PendingDownload extends DownloadChoice {
  args: DownloadArgs;
  /** `pageChangeToken` at the click. */
  pageChangeToken: number;
  redownload?: boolean;
}

const emptyUgoiraTaskProgresses = (): Record<UgoiraFormat, UgoiraTaskProgress> => ({
  gif: { d: 0, p: 0, active: false, failed: false },
  apng: { d: 0, p: 0, active: false, failed: false },
  webm: { d: 0, p: 0, active: false, failed: false },
  mp4: { d: 0, p: 0, active: false, failed: false },
  mkv: { d: 0, p: 0, active: false, failed: false },
  mov: { d: 0, p: 0, active: false, failed: false },
  zip: { d: 0, p: 0, active: false, failed: false }
});

export default defineComponent({
  components: {
    'control-panel': ControlPanel,
    'ptk-button': Button,
    'page-selector': PageSelector
  },

  data() {
    return {
      lastError: '',
      isDark: false,
      pages: [],
      resource: null,
      restricted: false,
      selectedIndexes: [],
      downloadedAt: 0,
      showNotice: false,
      noticeMessage: '',
      ugoiraTaskProgresses: emptyUgoiraTaskProgresses(),
      generalTaskProgress: 0,
      generalTaskActive: false,
      generalTaskFailed: false
    } satisfies AppData as AppData as AppData & AppFields;
  },

  computed: {
    showApp(): boolean {
      return !!this.resource || this.restricted;
    },

    downloadButtonType(): string {
      const ugoiraConverted = Object.values(this.ugoiraTaskProgresses).some(
        progress => progress.p === 1 && !progress.failed
      );

      return this.downloadedAt > 0 || ugoiraConverted ? 'success' : '';
    },

    isUgoira(): boolean | null {
      return (
        this.resource &&
        this.resource.context &&
        // The type is 'Illust' only on an illust, so the cast holds where illustType is read.
        (this.resource as PixivIllustResource).context.type === 'Illust' &&
        (this.resource as PixivIllustResource).context.illustType === 2
      );
    },

    apngProgress() {
      return this.ugoiraProgress('apng');
    },

    gifProgress() {
      return this.ugoiraProgress('gif');
    },

    webmProgress() {
      return this.ugoiraProgress('webm');
    },

    mp4Progress() {
      return this.ugoiraProgress('mp4');
    },

    mkvProgress() {
      return this.ugoiraProgress('mkv');
    },

    movProgress() {
      return this.ugoiraProgress('mov');
    },

    zipProgress() {
      return this.ugoiraProgress('zip');
    },

    generalTaskProgressText(): string {
      if (this.generalTaskFailed) {
        return FAILED_MARK;
      } else if (this.generalTaskProgress === 1) {
        return ' ✔';
      } else if (this.generalTaskProgress > 0 || this.generalTaskActive) {
        return ' ' + (this.generalTaskProgress * 100).toFixed(2) + '%';
      } else {
        return '';
      }
    }
  },

  created() {
    this.adapter = new Adapter();
    this.noticeCloseTimeout = undefined;

    this.downloadTaskObserver = DownloadTaskObserver.getObserver();
    this.downloadTaskObserver.addListener('status', message => {
      const downloadTasksStatus = message.downloadTasksStatus;

      if (downloadTasksStatus && downloadTasksStatus.length > 0) {
        downloadTasksStatus.forEach(task => {
          if (task.type === 'PIXIV_UGOIRA') {
            this.ugoiraTaskProgresses[task.convertType!.toLowerCase() as UgoiraFormat] = {
              d: task.progress,
              p: task.processProgress!,
              active: ACTIVE_TASK_STATES.includes(task.state),
              failed: task.state === FAILURE_TASK_STATE
            };
          } else {
            this.generalTaskProgress = task.progress;
            this.generalTaskActive = ACTIVE_TASK_STATES.includes(task.state);
            this.generalTaskFailed = task.state === FAILURE_TASK_STATE;
          }
        });
      }
    });

    this.pageChangeToken = 0;
    this.previewUrls = [];

    // createComponent() sets the bus before it mounts this.
    window.$eventBus!.$on('pagechange', page => {
      const pageChangeToken = this.startPage();

      if (page) {
        // Loaded before the event.
        this.resource = window.$app!.resource!;
        this.observeDownloadTask();

        /**
         * Save visit history
         */
        browser.runtime.sendMessage({
          to: 'ws',
          action: 'history:itemVisit',
          args: {
            uid: this.resource.getUid(),
            title: this.resource.getTitle(),
            userName: this.resource.getUserName(),
            cover: this.resource.getCover(),
            url: this.resource.getUrl(),
            type: this.resource.getType(),
            r: this.resource.getR(),
            visited_at: moment().unix()
          }
        } satisfies BackgroundMessage);

        if (this.resource.getPages()) {
          if (this.resource.getPageResolver()) {
            this.resource.getPages()!.forEach(page => {
              this.pages.push('');
            });

            const pageResolver = this.resource.getPageResolver()!;
            const resolvePages = async (index = 0, pages: ComicPage[]): Promise<void> => {
              const page = pages[index];

              if (!page) {
                return;
              }

              let url: string | undefined;

              try {
                url = await pageResolver(page);
              } catch (error) {
                // Leave this preview blank and carry on with the rest.
                console.error(`Could not load the preview of page ${index + 1}`, error);
              }

              // A later pagechange owns the selector now.
              if (pageChangeToken !== this.pageChangeToken) {
                url && URL.revokeObjectURL(url);
                return;
              }

              url && this.previewUrls.push(url);

              if (url && this.$refs.pageSelector) {
                (this.$refs.pageSelector as InstanceType<typeof PageSelector>).updatePage(index, url);
              }

              resolvePages(index + 1, pages);
            };

            // Only Pixiv Comic's pages come with a resolver.
            resolvePages(0, this.resource.getPages() as ComicPage[]);
          } else {
            this.pages = this.resource.getPages() as string[];
          }
        }

        this.checkIfDownloaded();
      }
    });

    window.$eventBus!.$on('pagerestricted', () => {
      this.startPage();
      this.downloadTaskObserver.stopObserve();
      this.restricted = true;
    });
  },

  beforeUnmount() {
    // A preview still resolving is now stale: it gets revoked, and the rest aren't fetched.
    ++this.pageChangeToken;
    this.revokePreviews();
    this.downloadTaskObserver.stopObserve();
  },

  methods: {
    /**
     * Reset for a new page. The returned token goes stale on the next one.
     */
    startPage(): number {
      const pageChangeToken = ++this.pageChangeToken;

      this.revokePreviews();
      this.initialProgress();
      this.abortAdapterParse();

      return pageChangeToken;
    },

    revokePreviews() {
      this.previewUrls.forEach(url => URL.revokeObjectURL(url));
      this.previewUrls = [];
    },

    initialProgress() {
      this.generalTaskProgress = 0;
      this.generalTaskActive = false;
      this.generalTaskFailed = false;
      this.ugoiraTaskProgresses = emptyUgoiraTaskProgresses();
    },

    /**
     * Show a task the download manager just accepted as queued, rather than
     * keeping a finished run's tick until the next status arrives.
     * @param ugoiraConvertType Required for an ugoira
     */
    markTaskQueued(ugoiraConvertType?: UgoiraFormat): void {
      if (this.isUgoira) {
        this.ugoiraTaskProgresses[ugoiraConvertType!] = { d: 0, p: 0, active: true, failed: false };
      } else {
        this.generalTaskProgress = 0;
        this.generalTaskActive = true;
        this.generalTaskFailed = false;
      }
    },

    /**
     * @param ugoiraConvertType Required for an ugoira
     * @returns The button's task's last status was a failure
     */
    isTaskFailed(ugoiraConvertType?: UgoiraFormat): boolean {
      return this.isUgoira ? !!this.ugoiraTaskProgresses[ugoiraConvertType!]?.failed : this.generalTaskFailed;
    },

    ugoiraProgress(type: UgoiraFormat): string {
      const progress = this.ugoiraTaskProgresses[type];

      if (progress) {
        if (progress.failed) {
          return FAILED_MARK;
        } else if (progress.p === 1) {
          return ' ✔';
        } else if (progress.p > 0) {
          return ` (P:${(progress.p * 100).toFixed(2)}%)`;
        } else if (progress.d > 0 || progress.active) {
          return ` (D:${(progress.d * 100).toFixed(2)}%)`;
        }
      }

      return '';
    },

    /** Only call it while there's a resource. */
    observeDownloadTask(): void {
      if (this.isUgoira) {
        this.downloadTaskObserver.observeDownloadTasks(
          (['gif', 'apng', 'mp4', 'webm', 'mkv', 'mov', 'zip'] as const).map(type =>
            (this.resource as PixivIllustResource).getDownloadTaskId(type)
          )
        );
      } else {
        this.downloadTaskObserver.observeDownloadTasks([this.resource!.getDownloadTaskId()]);
      }
    },

    displayNotice(message: string): void {
      if (this.noticeCloseTimeout) {
        clearTimeout(this.noticeCloseTimeout);
      }

      this.noticeMessage = message;
      this.showNotice = true;

      this.noticeCloseTimeout = setTimeout(() => (this.showNotice = false), 3000);
    },

    abortAdapterParse() {
      this.adapter.abort();
      this.resource = null;
      this.restricted = false;
      this.downloadedAt = 0;
      this.pages = [];
      this.selectedIndexes = [];
    },

    async ensureDownloadManagerOpen(fnAfterOpen?: () => Promise<void>): Promise<void> {
      const checkResponse: BackgroundResult<'download:getDownloadManagerTab'> = await browser.runtime.sendMessage({
        to: 'ws',
        action: 'download:getDownloadManagerTab'
      } satisfies BackgroundMessage);

      if (!checkResponse) {
        this.displayNotice(this.tl('_opening_download_manager'));
      }

      const response: BackgroundResult<'download:ensureDownloadManagerOpen'> = await browser.runtime.sendMessage({
        to: 'ws',
        action: 'download:ensureDownloadManagerOpen'
      } satisfies BackgroundMessage);

      if (response) {
        // The page's observer port may predate this download manager tab, which then never hears it (#391).
        if (this.resource) {
          this.observeDownloadTask();
        }

        if (fnAfterOpen) {
          await fnAfterOpen();
        }
      } else {
        this.displayNotice(this.tl('_cant_open_download_manager'));
      }
    },

    /** Only call it while there's a resource. */
    async checkIfDownloaded(): Promise<void> {
      let downloadedAt: BackgroundResult<'history:checkIfDownloaded'> = await browser.runtime.sendMessage({
        to: 'ws',
        action: 'history:checkIfDownloaded',
        args: {
          uid: this.resource!.getUid()
        }
      } satisfies BackgroundMessage);

      if (downloadedAt) {
        this.downloadedAt = downloadedAt;
      }
    },

    getDownloadArgs({ ugoiraConvertType }: DownloadChoice): DownloadArgs {
      // Reactive proxies throw DataCloneError in Firefox's structured clone; the JSON round-trip matches what Chrome sends.
      return JSON.parse(
        JSON.stringify({
          unpackedResource: this.resource!.unpack(),
          options: {
            ugoiraConvertType,
            selectedIndexes: this.selectedIndexes
          }
        } satisfies Omit<DownloadArgs, 'unpackedResource'> & { unpackedResource: ResourceContext })
      );
    },

    async downloadWithDownloadManager({ ugoiraConvertType }: DownloadChoice): Promise<void> {
      // Replacing a failed task is the retry, so there's nothing to confirm.
      const redownload = this.isTaskFailed(ugoiraConvertType);
      // Taken at the click: Pixiv can move to another work while the download manager opens or the confirm is up.
      const download = {
        ugoiraConvertType,
        args: this.getDownloadArgs({ ugoiraConvertType }),
        pageChangeToken: this.pageChangeToken,
        redownload
      };

      await this.ensureDownloadManagerOpen(() => this.addDownload(download));
    },

    async addDownload({
      ugoiraConvertType,
      args,
      pageChangeToken,
      redownload = false
    }: PendingDownload): Promise<void> {
      let response: DownloadManagerResult<'download:addDownload'> = await browser.runtime
        .sendMessage({
          to: 'op',
          action: 'download:addDownload',
          args: { ...args, options: { ...args.options, redownload } }
        } satisfies DownloadManagerMessage)
        .catch(() => undefined);

      if (response && response.result) {
        // The download manager records the download history once the task completes.
        // After a page change, the buttons belong to another work.
        if (pageChangeToken === this.pageChangeToken) {
          this.markTaskQueued(ugoiraConvertType);
        }

        this.displayNotice(this.tl('_download_added'));
      } else if (redownload && response && response.errorName === 'DownloadTaskNotFoundError') {
        // The task to replace was deleted from the download manager since its last status, so add it afresh.
        await this.addDownload({ ugoiraConvertType, args, pageChangeToken });
      } else if (response && response.errorName === 'DownloadTaskExistsError') {
        // On a re-download, the task is still running: the download manager keeps it, and so does the button.
        if (!redownload && window.confirm(this.tl(`_the_resource_is_already_in_download_manager`))) {
          await this.ensureDownloadManagerOpen(() =>
            this.addDownload({ ugoiraConvertType, args, pageChangeToken, redownload: true })
          );
        }
      } else {
        alert(this.tl('_unknown_error') + ': ' + (response && response.errorName));
      }
    },

    download({ ugoiraConvertType }: DownloadChoice = {}): void {
      this.downloadWithDownloadManager({ ugoiraConvertType });
    },

    pageSelectorSelectHandler(selectedPages: unknown, selectedIndexes: number[]): void {
      this.selectedIndexes = selectedIndexes;
    },

    pageSelectorDownloadHandler() {
      this.download();
    },

    disableGuide() {
      browser.storage.local.set({
        guideShowed: true
      });
    },

    passToPixivOmina() {
      window.location.assign(`pixiv-omina://create-download?url=${encodeURIComponent(window.location.href)}`);
    }
  }
});
</script>

<style lang="scss">
.ptk__pixiv-omina__btn {
  margin-left: 5px;
}

.ptk__downloaded-dot {
  background: green;
  display: inline-block;
  width: 8px;
  height: 8px;
}

.ptk__download-added-notice {
  position: fixed;
  bottom: 100px;
  left: 50%;
  transform: translateX(-50%);
  background: rgb(0, 150, 250, 0.75);
  color: #fff;
  font-size: 14px;
  border-radius: 999px;
  box-shadow: 0 0 5px rgba(0, 0, 0, 0.3);
  padding: 10px 15px;
}

// A message, not an action: the default disabled look (opacity .3) is hard to read.
.ptk__container .button.ptk__restricted {
  opacity: 1;
  cursor: default;
  background: #666;
  border-color: #666;
}

.ptk__container.success {
  .ptk__container__body-container {
    border-color: #00dc68;
  }
}
</style>
