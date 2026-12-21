import GlobalSettings from '@/modules/GlobalSettings';
import Downloader from '@/modules/Net/Downloader';
import FileSystem from '@/options_page/modules/FileSystem';
import NameFormattor from '@/modules/Util/NameFormatter';
import MimeType from '@/modules/Util/MimeType';
import pathjoin from '@/modules/Util/pathjoin';
import { decrypteImage } from '@/modules/Parser/PixivComic/ImageDecrypte';
import MultipleDownloadTask, { type MultipleDownloadTaskOptions, type PageArgs } from '../MultiplePagesDownloadTask';
import type { DownloaderProgress, ItemFinishData } from '@/modules/Net/Downloader';
import type { ComicPage } from '@/modules/Parser/PixivComic/EpisodeParser';

class EpisodeDownloadTask extends MultipleDownloadTask<ComicPage> {
  type = 'PIXIV_COMIC_EPISODE';

  options: MultipleDownloadTaskOptions<ComicPage>;

  zip: JSZip;

  downloader: Downloader;

  constructor(options: MultipleDownloadTaskOptions<ComicPage>) {
    super(options);

    this.options = options;
    this.id = options.id;
    this.url = options.url;
    this.state = this.PENDING_STATE;
    this.title = options.context.title;
    this.context = options.context;
    this.zip = new JSZip();
    this.zipMultipleImages = GlobalSettings().globalZipMultipleImages;
    this.downloader = new Downloader({
      processors: GlobalSettings().downloadTasksWhenDownloadingImages,
      beforeItemDownload: ({ requestOptions, downloadFile }) => {
        requestOptions.headers = {
          'x-cobalt-thumber-parameter-gridshuffle-key': this.options.pages[(downloadFile.args as PageArgs).index].key
        };
      },
      // A rejection here fails the file, through Downloader.
      afterItemDownload: async ({ itemFinishData, downloadFile }) => {
        itemFinishData.blob = await decrypteImage(
          this.options.pages[(downloadFile.args as PageArgs).index],
          itemFinishData.blob!,
          'blob'
        );
        // The canvas re-encodes the page, so name it by what it is now.
        itemFinishData.mimeType = itemFinishData.blob!.type;
      }
    });
    this.downloader.addListener('start', this.onStart, this);
    this.downloader.addListener('progress', this.onProgress, this);
    this.downloader.addListener('item-finish', this.onItemFinish, this);
    this.downloader.addListener('finish', this.onFinish, this);
    this.downloader.addListener('failure', this.onFailure, this);
    this.downloader.addListener('item-error', this.onItemError, this);
    this.downloader.addListener('pause', this.onPause, this);

    if (this.options.selectedIndexes && this.options.selectedIndexes.length > 0) {
      this.options.pages.forEach((page, index) => {
        // Checked above; the callback doesn't keep the narrowing.
        if (this.options.selectedIndexes!.indexOf(index) > -1) {
          this.downloader.appendFile(page.url, { index });
        }
      });
    } else {
      this.options.pages.forEach((page, index) => this.downloader.appendFile(page.url, { index }));
    }
  }

  buildPageNum(pageNum: number | string): number | string {
    if (typeof pageNum !== 'number') {
      pageNum = parseInt(pageNum);
    }

    if (this.options.pageNumberStartWithOne) {
      pageNum++;
    }

    let pageNumberLength;

    // An unset length compares false both times: no padding.
    if ((this.options.pageNumberLength as number) > 1) {
      pageNumberLength = this.options.pageNumberLength;
    } else if (this.options.pageNumberLength == -1) {
      pageNumberLength = `${this.context.totalPages}`.length;
    }

    if (pageNumberLength) {
      if (`${pageNum}`.length >= pageNumberLength) {
        return pageNum;
      } else {
        return '0'.repeat(pageNumberLength - `${pageNum}`.length) + pageNum;
      }
    } else {
      return pageNum;
    }
  }

  /**
   * Handle downloader `onStart` event
   */
  onStart(): void {
    //
  }

  /**
   * Handle downloader `onProgress` event
   * @fires MultipleDownloadTask#progress
   */
  onProgress({ progress, successCount, failCount }: DownloaderProgress): void {
    this.progress = progress;
    this.dispatch('progress', [this.progress]);
  }

  /**
   * Save a decrypted page, or add it to the zip.
   * @fires MultipleDownloadTask#progress
   */
  async onItemFinish({ blob, args, mimeType }: ItemFinishData): Promise<void> {
    let pageNum = this.buildPageNum((args as PageArgs).index);
    let nameFormatter = NameFormattor.getFormatter({
      context: Object.assign({}, this.context, { pageNum })
    });

    if (this.shouldZipFile()) {
      const now = new Date();
      now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
      const file =
        nameFormatter.format(this.options.renameImageRule, `p${pageNum}`) + `.${MimeType.getExtenstion(mimeType)}`;
      this.zip.file(file, blob!, { date: now });
    } else {
      let url = URL.createObjectURL(blob!);
      let downloadId;

      try {
        downloadId = this.lastDownloadId = await FileSystem.getDefault().saveFileInBackground({
          url,
          filename:
            pathjoin(
              GlobalSettings().downloadRelativeLocation,
              nameFormatter.format(this.options.renameRule, this.context.id),
              nameFormatter.format(this.options.renameImageRule, this.context.id + `_p${pageNum}`)
            ) + `.${MimeType.getExtenstion(mimeType)}`
        });
      } finally {
        FileSystem.getDefault().revokeWhenSaved(downloadId, url);
      }
    }

    this.dispatch('progress', [this.progress]);
  }

  /**
   * Save the zip, if pages are zipped. The base class's onFinish() completes or fails the task.
   * @override
   */
  async saveRest(): Promise<void> {
    if (this.shouldZipFile()) {
      const nameFormatter = NameFormattor.getFormatter({ context: Object.assign({}, this.context) });
      const url = URL.createObjectURL(await this.zip.generateAsync({ type: 'blob' }));
      let downloadId;

      try {
        downloadId = this.lastDownloadId = await FileSystem.getDefault().saveFileInBackground({
          url,
          filename:
            pathjoin(
              GlobalSettings().downloadRelativeLocation,
              nameFormatter.format(this.options.renameRule, this.context.id)
            ) + '.zip'
        });
      } finally {
        FileSystem.getDefault().revokeWhenSaved(downloadId, url);
      }
    }
  }

  /**
   * @fires MultipleDownloadTask#error
   */
  onItemError(error: unknown): void {
    this.lastError = error;
    this.dispatch('error');
  }

  /**
   * @fires MultipleDownloadTask#pause
   */
  onPause(): void {
    //
  }

  /**
   * Create a pixiv comic episode download task
   */
  static create(options: MultipleDownloadTaskOptions<ComicPage>): EpisodeDownloadTask {
    return new EpisodeDownloadTask(options);
  }

  /**
   * @override
   * @fires MultipleDownloadTask#start
   */
  start(reset = false): void {
    if (reset) {
      this.downloader.reset();
    }

    if (this.isPending()) {
      this.changeState(this.DOWNLOADING_STATE);
      this.dispatch('start');
      this.downloader.download();
    }
  }

  /**
   * @override
   */
  stop(): void {
    this.downloader.pause();
  }
}

export default EpisodeDownloadTask;
