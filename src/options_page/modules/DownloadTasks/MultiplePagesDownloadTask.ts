import GlobalSettings from '@/modules/GlobalSettings';
import AbstractDownloadTask from './AbstractDownloadTask';
import Downloader from '@/modules/Net/Downloader';
import FileSystem from '../FileSystem';
import NameFormattor from '@/modules/Util/NameFormatter';
import MimeType from '@/modules/Util/MimeType';
import pathjoin from '@/modules/Util/pathjoin';
import { fixFilename } from '@/modules/Util';
import type { DownloaderProgress, ItemFinishData } from '@/modules/Net/Downloader';
import type { ComicPage } from '@/modules/Parser/PixivComic/EpisodeParser';

/** What a task with pages reads from its work's context. */
export interface MultipleDownloadTaskContext {
  id: string | number;
  title: string;
  totalPages?: number;
}

/** The settings are read as stored, so any of them can be missing on an install that never saved it. */
export interface MultipleDownloadTaskOptions<Page extends string | ComicPage = string> {
  id: string;
  url: string;
  /** The image urls; Pixiv Comic's scrambled pages for an episode. */
  pages: Page[];
  /** Which pages to download; empty or unset, all of them. */
  selectedIndexes?: number[];
  renameRule?: string;
  renameImageRule?: string;
  /** 1 numbers the pages from 1. */
  pageNumberStartWithOne?: number;
  /** The digits to pad page numbers to; -1 for as many as the page count has. */
  pageNumberLength?: number;
  context: MultipleDownloadTaskContext;
}

/** What `appendFile` was given with each page: its index in `pages`. */
export interface PageArgs {
  index: number;
}

class MultipleDownloadTask<
  Page extends string | ComicPage = string
> extends AbstractDownloadTask<MultipleDownloadTaskContext> {
  type = 'UNDEFINED';

  options: MultipleDownloadTaskOptions<Page>;

  zip: JSZip;

  downloader: Downloader;

  /** Every page is in, and info.json and the zip are being saved. */
  savingRest = false;

  /** Now, shifted so its UTC fields read as local time: the zip's entries are dated with it. */
  declare now: Date;
  declare zipMultipleImages: number | undefined;
  declare downloadSaveMode: number | undefined;
  /** Set once a lone archive page is saved as it is: nothing is left to save. */
  declare singleArchivePageSaved?: boolean;

  constructor(options: MultipleDownloadTaskOptions<Page>) {
    super();

    this.now = new Date();
    this.now.setMinutes(this.now.getMinutes() - this.now.getTimezoneOffset());
    this.options = options;
    this.id = options.id;
    this.url = options.url;
    this.state = this.PENDING_STATE;
    this.title = options.context.title;
    this.context = options.context;
    this.zip = new JSZip();
    this.zipMultipleImages = GlobalSettings().globalZipMultipleImages;
    // Fixed per task: a retry that only re-saves the zip must not switch to saving pages one by one.
    this.downloadSaveMode = GlobalSettings().downloadSaveMode;
    this.downloader = new Downloader({
      processors: GlobalSettings().downloadTasksWhenDownloadingImages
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
          // An episode's pages are objects: EpisodeDownloadTask replaces this downloader with its own.
          this.downloader.appendFile(page as string, { index });
        }
      });
    } else {
      this.options.pages.forEach((page, index) => this.downloader.appendFile(page as string, { index }));
    }
  }

  /** The page number, from 1 if the task says so, padded to the task's length. */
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

  shouldZipFile(): boolean {
    if (this.downloadSaveMode !== 0) {
      return false;
    }

    return (
      this.zipMultipleImages === 1 ||
      (this.zipMultipleImages === 2 && this.options.pages.length > 1) ||
      (this.zipMultipleImages === 3 && this.downloader.files.length > 1)
    );
  }

  /**
   * The response's `Content-Type` header is the primary source for a file's
   * extension, but some responses (e.g. Fanbox's zip attachment downloads)
   * don't send one at all - fall back to the extension on the source URL
   * itself in that case, rather than producing a `.null` filename. Fanbox
   * attachment URLs are signed CDN links (`...archive.zip?X-Amz-...`), so
   * the query string is stripped first - otherwise the "extension" would be
   * `zip?X-Amz-Signature=...`.
   */
  resolveExtension(mimeType: string | null, pageUrl: string): string {
    return MimeType.getExtenstion(mimeType) || MimeType.getFileExtension(pageUrl.split(/[?#]/)[0]);
  }

  /**
   * True when the post has exactly one page and that page is itself an
   * archive (e.g. a Fanbox post whose attachment is a .zip file). Such
   * content shouldn't be re-zipped or dropped into a per-post work folder -
   * it should just be saved as `<post name>.<ext>` directly.
   */
  isSingleArchivePage(mimeType: string | null, pageUrl: string): boolean {
    return this.downloader.files.length === 1 && this.resolveExtension(mimeType, pageUrl) === 'zip';
  }

  /**
   * A rename rule can contain a `{pageNum}` path segment - the shipped
   * `fanboxPostRenameRule` default is `{id}_{title}/{pageNum}` - meant for
   * the per-page "work folder" branch below, where each item is formatted
   * with its own page number in context. When naming something that stands
   * for the whole post instead (the single zip archive, or a lone page
   * that's already an archive and is saved as-is), there is no page number
   * to plug in, so that segment is dropped rather than left as a literal,
   * unresolved `{pageNum}` token - which, since the rule contains a `/`,
   * would otherwise split into a bogus subfolder around it.
   */
  formatPostName(): string {
    const rule = (this.options.renameRule || '')
      .split(/[/\\]/)
      .filter(segment => !/\{pageNum\}/i.test(segment))
      .join('/');

    return NameFormattor.getFormatter({ context: Object.assign({}, this.context) }).format(rule, this.context.id);
  }

  dontCreateWorkFolder(): boolean {
    if (this.downloadSaveMode !== 1) {
      return false;
    }

    const dontCreateWorkFolderSetting = GlobalSettings().dontCreateWorkFolder;

    return (
      dontCreateWorkFolderSetting === 2 ||
      (dontCreateWorkFolderSetting === 1 && this.options.pages.length === 1) ||
      (dontCreateWorkFolderSetting === 3 && this.downloader.files.length === 1)
    );
  }

  /**
   * Pages saved one by one go in a folder named after the post, unless the settings say not
   * to make one. Manga always gets one.
   */
  savesInWorkFolder(): boolean {
    return this.type === 'PIXIV_MANGA' || !this.dontCreateWorkFolder();
  }

  /**
   * Save a downloaded page, or add it to the zip.
   * @fires MultipleDownloadTask#progress
   */
  async onItemFinish({ blob, args, mimeType }: ItemFinishData): Promise<void> {
    let pageNum = this.buildPageNum((args as PageArgs).index);
    // A string for every task that reaches here: EpisodeDownloadTask has its own onItemFinish().
    let pageUrl = this.options.pages[(args as PageArgs).index] as string;
    let nameFormatter = NameFormattor.getFormatter({
      context: Object.assign({}, this.context, { pageNum })
    });
    // Downloader asks the background for blobs, so a finished file has one.
    let url = URL.createObjectURL(blob!);
    let downloadId;

    try {
      if (this.isSingleArchivePage(mimeType, pageUrl)) {
        const filename =
          pathjoin(GlobalSettings().downloadRelativeLocation, this.formatPostName()) +
          `.${this.resolveExtension(mimeType, pageUrl)}`;

        downloadId = this.lastDownloadId = await FileSystem.getDefault().saveFileInBackground({
          url,
          filename: fixFilename(filename)
        });

        this.singleArchivePageSaved = true;
      } else if (this.shouldZipFile()) {
        const file =
          nameFormatter.format(this.options.renameImageRule, `p${pageNum}`) +
          `.${this.resolveExtension(mimeType, pageUrl)}`;
        this.zip.file(fixFilename(file), blob!, { date: this.now });
      } else {
        let filename = GlobalSettings().downloadRelativeLocation;

        if (!this.savesInWorkFolder()) {
          filename =
            pathjoin(
              filename,
              nameFormatter.format(
                (GlobalSettings().combinWRRuleAndIRRuleWhenDontCreateWorkFolder === 0
                  ? ''
                  : this.options.renameRule + '_') + this.options.renameImageRule,
                `${this.context.id}-p${pageNum}`
              )
            ) + `.${this.resolveExtension(mimeType, pageUrl)}`;
        } else {
          filename =
            pathjoin(
              filename,
              nameFormatter.format(this.options.renameRule, this.context.id),
              nameFormatter.format(this.options.renameImageRule, `p${pageNum}`)
            ) + `.${this.resolveExtension(mimeType, pageUrl)}`;
        }

        downloadId = this.lastDownloadId = await FileSystem.getDefault().saveFileInBackground({
          url,
          filename: fixFilename(filename)
        });
      }
    } finally {
      FileSystem.getDefault().revokeWhenSaved(downloadId, url);
    }

    this.dispatch('progress', [this.progress]);
  }

  /**
   * Override in download task
   */
  canSaveInfo(): boolean {
    return false;
  }

  async saveInfo(): Promise<void> {
    const metaFilename = 'info.json';
    const blob = new Blob([JSON.stringify(this.options.context)], {
      type: 'application/json'
    });

    if (this.shouldZipFile()) {
      this.zip.file(metaFilename, blob, { date: this.now });
    } else {
      // Beside the pages: in the work folder, or named after the post when there isn't one.
      const location = GlobalSettings().downloadRelativeLocation;
      const filename = this.savesInWorkFolder()
        ? pathjoin(location, this.formatPostName(), metaFilename)
        : pathjoin(location, this.formatPostName()) + '.info.json';
      const url = URL.createObjectURL(blob);
      let downloadId;

      try {
        downloadId = await FileSystem.getDefault().saveFileInBackground({ url, filename: fixFilename(filename) });
      } finally {
        FileSystem.getDefault().revokeWhenSaved(downloadId, url);
      }
    }
  }

  /**
   * Save what is left once every page is in (info.json, the zip), then complete.
   * @fires MultipleDownloadTask#complete
   * @fires MultipleDownloadTask#failure
   */
  async onFinish(): Promise<void> {
    this.savingRest = true;

    try {
      await this.saveRest();
    } catch (error) {
      console.error(`Could not save ${this.id}`, error);
      this.lastError = error;
      this.onFailure();
      return;
    } finally {
      this.savingRest = false;
    }

    this.changeState(this.COMPLETE_STATE);
    this.dispatch('complete');
  }

  async saveRest(): Promise<void> {
    if (this.singleArchivePageSaved) {
      return;
    }

    if (GlobalSettings().enableDownloadMetadata && this.options.context && this.canSaveInfo()) {
      await this.saveInfo();
    }

    if (this.shouldZipFile()) {
      const filename = fixFilename(pathjoin(GlobalSettings().downloadRelativeLocation, this.formatPostName()));
      const url = URL.createObjectURL(await this.zip.generateAsync({ type: 'blob' }));
      let downloadId;

      try {
        downloadId = this.lastDownloadId = await FileSystem.getDefault().saveFileInBackground({
          url,
          filename: filename + '.zip'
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
   * Create a multiple pages download task
   */
  static create(options: MultipleDownloadTaskOptions<string | ComicPage>): MultipleDownloadTask<string | ComicPage> {
    return new MultipleDownloadTask(options);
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
   * Pause a pending or downloading task. Once every page is in, the rest is saved whatever
   * happens: a resume would find nothing left to download and save the zip a second time.
   * @override
   */
  pause(): void {
    if (!(this.isPending() || this.isDownloading()) || this.savingRest) {
      return;
    }

    this.changeState(this.PAUSED_STATE);
    this.downloader.pause();
  }

  /**
   * @override
   */
  stop(): void {
    this.downloader.pause();
  }
}

export default MultipleDownloadTask;
