import AbstractService from './AbstractService';
import browser from '@/modules/Extension/browser';
import DownloadAdapter from '../modules/DownloadAdapter';
import DownloadManager from '../modules/DownloadManager';
import MimeType from '@/modules/Util/MimeType';
import PageResourceFactory from '@/modules/PageResource/Factory';
import DownloadTaskExistsError from '@/errors/DownloadTaskExistsError';
import DownloadTaskNotFoundError from '@/errors/DownloadTaskNotFoundError';
import type AbstractDownloadTask from '../modules/DownloadTasks/AbstractDownloadTask';
import type AbstractResource from '@/modules/PageResource/AbstractResource';
import type { ResourceContext } from '@/modules/PageResource/AbstractResource';
import type { BackgroundMessage } from '@/background/messages';

/** How a page asks for a download: `options` in `download:addDownload`'s args. */
export interface AddDownloadOptions {
  ugoiraConvertType?: string;
  selectedIndexes?: number[];
  /**
   * Replace the completed or failed task with the same id. Answers `DownloadTaskExistsError` while it's in any
   * other state, `DownloadTaskNotFoundError` if there's none.
   */
  redownload?: boolean;
}

/** A resource context as a message carries it: a function can't be cloned, so `pageResolver` can't be there. */
export type SentResourceContext = Omit<ResourceContext, 'pageResolver'> & { pageResolver?: never };

/** What `addDownload` answers: on failure, the error's name, as the page can't receive the error itself. */
export type AddDownloadResult = { result: true } | { result: false; errorName: string };

/**
 * @class Download service
 */
class DownloadService extends AbstractService {
  static instance: DownloadService | undefined;

  declare static TASK_ADDED_EVENT: string;

  /** Set by `initialize()`, which `ServiceProvider` calls. */
  downloadManager!: DownloadManager;

  static getService(): DownloadService {
    if (!DownloadService.instance) {
      DownloadService.instance = new DownloadService();
    }

    return DownloadService.instance;
  }

  initialize(): void {
    this.downloadManager = DownloadManager.getDefault();
    this.downloadManager.setMaxDownloadingTasks(this.application.settings.maxProcessDownloadTasks);
  }

  checkReady(): boolean {
    return this.downloadManager ? true : false;
  }

  /** @deprecated */
  async download({
    saveAs = false,
    filename,
    data = undefined,
    url = undefined
  }: {
    saveAs?: boolean;
    filename: string;
    data?: ArrayLike<number>;
    url?: string;
  }): Promise<number> {
    let downloadOptions: Partial<chrome.downloads.DownloadOptions> = {
      saveAs: !!saveAs
    };

    if (filename.indexOf('/') === 0) {
      downloadOptions.filename = filename.substr(1);
    } else {
      downloadOptions.filename = filename;
    }

    if (data) {
      downloadOptions.url = URL.createObjectURL(
        new Blob([new Uint8Array(data).buffer], {
          type: MimeType.getFileMimeType(downloadOptions.filename)
        })
      );
    } else {
      downloadOptions.url = url;
    }

    return new Promise<number>(resolve => {
      // Without data or a url, the browser rejects the download.
      browser.downloads.download(downloadOptions as chrome.downloads.DownloadOptions, downloadId => {
        resolve(downloadId);
      });
    });
  }

  getAvaliableDownloads() {
    return this.downloadManager.getAvaliableTasksJson();
  }

  flushChangedTasks() {
    return this.downloadManager.flushChangedTasks();
  }

  /** Receive data and add a download */
  async addDownload({
    unpackedResource,
    options = {}
  }: {
    unpackedResource: SentResourceContext;
    options?: AddDownloadOptions;
  }): Promise<AddDownloadResult> {
    try {
      let pageResource = PageResourceFactory.createPageResource(unpackedResource);
      let downloadTask = await DownloadAdapter.create().createDownloadTask(pageResource, options);

      this.recordHistoryOnComplete(downloadTask, pageResource);

      if (options.redownload) {
        const oldDownloadTask = this.downloadManager.getTask(downloadTask.id);

        if (oldDownloadTask.isComplete() || oldDownloadTask.isFailure()) {
          this.downloadManager.deleteTask(downloadTask.id);
        } else {
          throw new DownloadTaskExistsError();
        }
      }

      await this.downloadManager.addTask(downloadTask);

      this.dispatch(DownloadService.TASK_ADDED_EVENT, [downloadTask]);

      this.updateDownloadedStat({ type: downloadTask.type });

      return {
        result: true
      };
    } catch (error) {
      // A task already in the manager, or gone before a re-download, is expected; anything else is logged
      // here, as the page only gets its name.
      if (!(error instanceof DownloadTaskExistsError || error instanceof DownloadTaskNotFoundError)) {
        console.error('Could not add the download', error);
      }

      return {
        result: false,
        errorName: (error as Error).name
      };
    }
  }

  /**
   * Mark the work as downloaded once its task completes. A task that fails, is
   * deleted or never runs leaves no download history.
   */
  recordHistoryOnComplete(downloadTask: AbstractDownloadTask, pageResource: AbstractResource): void {
    const item = {
      uid: pageResource.getUid(),
      title: pageResource.getTitle(),
      userName: pageResource.getUserName(),
      cover: pageResource.getCover(),
      url: pageResource.getUrl(),
      type: pageResource.getType(),
      r: pageResource.getR()
    };

    downloadTask.addListener('complete', () => {
      browser.runtime
        .sendMessage({
          to: 'ws',
          action: 'history:itemDownload',
          args: { ...item, downloaded_at: Math.floor(Date.now() / 1000) }
        } satisfies BackgroundMessage)
        .catch(error => console.error(`Could not record download history for ${item.uid}`, error));
    });
  }

  async pauseDownload(id: string): Promise<void> {
    this.downloadManager.pauseTask(id);
  }

  async stopDownload(id: string): Promise<void> {
    this.downloadManager.stopTask(id);
  }

  async deleteDownload(id: string): Promise<void> {
    this.downloadManager.deleteTask(id);
  }

  updateDownloadedStat({ type }: { type: string }): void {
    let key = '';

    switch (type) {
      case 'PIXIV_UGOIRA':
        key = 'statUgoiraDownloaded';
        break;
      case 'PIXIV_ILLUST':
        key = 'statIllustDownloaded';
        break;
      case 'PIXIV_MANGA':
        key = 'statMangaDownloaded';
        break;
      case 'PIXIV_NOVEL':
        key = 'statNovelDownloaded';
        break;
      case 'PIXIV_COMIC_EPISODE':
        key = 'statComicEpisodeDownloaded';
        break;
      default:
        key = 'statUnkownDownloaded';
    }

    let data: Record<string, number> = {};
    // Counters, two of them (Comic, Unkown) not in the defaults. A non-number restarts at 1.
    data[key] =
      typeof (this.application.settings as Record<string, number>)[key] === 'number'
        ? ++(this.application.settings as Record<string, number>)[key]
        : 1;

    this.application.getService('setting').updateSettings(data);
  }

  showInFolder(downloadId: number): void {
    browser.downloads.show(downloadId);
  }

  async checkIfDownloadManagerOpened(): Promise<{
    result: boolean | undefined;
    data: { tabId: number; windowId: number };
  }> {
    // The download manager is a tab, so it has one, with an id.
    let tab = (await browser.tabs.getCurrent())!;

    return {
      result: window.__CURRENT_ACTIVE_DM__,
      data: {
        tabId: tab.id!,
        windowId: tab.windowId
      }
    };
  }
}

DownloadService.TASK_ADDED_EVENT = 'task-added';

export default DownloadService;
