import Event, { type Listener } from '@/modules/Event';
import browser from '../Extension/browser';
import type { RequestOptions, RequestProgress } from '@/modules/Net/Request';

type Port = chrome.runtime.Port;

export interface DownloadFile {
  file: string;
  seq: number;
  /** Whatever `appendFile` was given, handed back with the file. */
  args: unknown;
}

/** What the background's DownloadFileService posts on a `DownloadFile` port. */
export type DownloadFileMessage =
  | { event: 'progress'; data: { progress: RequestProgress } }
  | { event: 'error'; data: { error: string } }
  /** `data` is the file as a data: URL. */
  | { event: 'complete'; data: { data: string; mimeType: string | null } }
  | { event: 'abort'; data?: undefined };

export interface ItemFinishData {
  blob: Blob | null;
  data: Blob | null;
  args: unknown;
  downloadFilePort: Port;
  mimeType: string | null;
}

export interface DownloaderProgress {
  progress: number;
  successCount: number;
  failCount: number;
}

export type DownloaderEvents = {
  start: [];
  progress: [progress: DownloaderProgress];
  /** A handler may return a promise: a rejection fails the file. */
  'item-finish': [itemFinishData: ItemFinishData];
  finish: [];
  failure: [];
  'item-error': [error: unknown];
  pause: [];
  abort: [];
};

export interface DownloaderOptions {
  /** How many files download at once. */
  processors?: number;
  requestOptions?: RequestOptions;
  beforeItemDownload?: (this: Downloader, item: { requestOptions: RequestOptions; downloadFile: DownloadFile }) => void;
  /** May return a promise; a rejection fails the file. */
  afterItemDownload?: (
    this: Downloader,
    item: { itemFinishData: ItemFinishData; downloadFile: DownloadFile }
  ) => unknown;
}

class Downloader extends Event<DownloaderEvents> {
  /**
   * The files whichs need to be downloaded
   */
  files: DownloadFile[] = [];

  /**
   * The queue of files still to download: a copy of `files` after `reset()`, consumed by `downloadNext()`
   */
  downloadFiles: DownloadFile[] = [];

  /**
   * Files that could not be downloaded or saved, retried by the next `download()`.
   */
  failedDownloadFiles: DownloadFile[] = [];

  downloadFilePorts: Port[] = [];

  /**
   * Ports the background has answered on (complete, error or abort), or that closed: nothing left to abort.
   */
  endedFilePorts: WeakSet<Port> = new WeakSet();

  counter: number = 0;

  paused: boolean = false;

  declare processors: number;
  declare requestOptions: RequestOptions;
  declare beforeItemDownload: DownloaderOptions['beforeItemDownload'];
  declare afterItemDownload: DownloaderOptions['afterItemDownload'];
  declare successCount: number;
  /** Each file's progress, 0 to 1, by `seq`. */
  declare progresses: number[];
  declare asBlob: boolean;

  constructor({
    processors = 1,
    requestOptions = {},
    beforeItemDownload = undefined,
    afterItemDownload = undefined
  }: DownloaderOptions) {
    super();
    // Below 1 (or not a number), nothing would ever start.
    this.processors = Math.max(1, Math.floor(Number(processors)) || 1);
    this.requestOptions = requestOptions;
    this.beforeItemDownload = beforeItemDownload;
    this.afterItemDownload = afterItemDownload;
    this.successCount = 0;
    this.progresses = [];
    this.asBlob = true;
  }

  /**
   * @override
   */
  dispatch<Name extends keyof DownloaderEvents>(eventName: Name, args?: DownloaderEvents[Name]): void {
    super.dispatch(eventName, args);
  }

  removeDownloadFromCollection(downloadFilePort: Port): void {
    const index = this.downloadFilePorts.indexOf(downloadFilePort);

    if (index > -1) {
      this.downloadFilePorts.splice(index, 1);
    }
  }

  dispatchProgress(): void {
    this.dispatch('progress', [
      {
        progress:
          this.progresses.reduce((previousValue, currentValue) => previousValue + currentValue, 0) / this.files.length,
        successCount: this.successCount,
        failCount: this.failedDownloadFiles.length
      }
    ]);
  }

  finishFile(): void {
    this.successCount++;
    this.dispatchProgress();
    this.downloadNext();
  }

  /**
   * Run the `item-finish` handlers and wait for them: a handler that rejects (a save
   * that failed) fails the file, as a failed download does.
   */
  dispatchItemFinish(itemFinishData: ItemFinishData): Promise<void> {
    const listeners = (this.events['item-finish'] || []).filter(Boolean);

    return Promise.all(listeners.map(listener => listener.caller.apply(listener.thisArg, [itemFinishData]))).then(
      () => {}
    );
  }

  /**
   * Set a file aside for the next `download()` to retry, and move on.
   */
  failFile(downloadFile: DownloadFile, error: unknown): void {
    this.failedDownloadFiles.push(downloadFile);
    this.progresses[downloadFile.seq] = 0;

    console.error(`Could not download or save ${downloadFile.file}`, error);

    this.dispatch('item-error', [error]);
    this.dispatchProgress();
    this.downloadNext();
  }

  /**
   * @override
   */
  addListener<Name extends keyof DownloaderEvents>(
    eventName: Name,
    listener: Listener<DownloaderEvents[Name]>,
    thisArg?: unknown
  ): void {
    super.addListener(eventName, listener, thisArg);
  }

  pause(): void {
    this.paused = true;

    // A port in afterItemDownload may already be closed, and posting to it throws.
    this.downloadFilePorts
      .filter(downloadFilePort => !this.endedFilePorts.has(downloadFilePort))
      .forEach(downloadFilePort => downloadFilePort.postMessage({ action: 'abort' }));
  }

  reset(): void {
    this.progresses = [];
    this.downloadFiles = this.files.slice();
    this.failedDownloadFiles = [];
    this.successCount = 0;
  }

  download(): void {
    this.paused = false;

    if (this.failedDownloadFiles.length > 0) {
      this.downloadFiles = this.downloadFiles.concat(this.failedDownloadFiles);
      this.failedDownloadFiles = [];
    }

    this.downloadNext();
  }

  downloadNext(): void {
    if (this.paused) {
      // The last file in flight has ended, whether its abort came back or it finished first.
      if (this.downloadFilePorts.length === 0) {
        this.dispatch('pause');
      }

      return;
    }

    if (this.downloadFiles.length > 0) {
      while (this.downloadFiles.length > 0 && this.downloadFilePorts.length < this.processors) {
        this.downloadFile(this.downloadFiles.shift()!);
      }
    } else if (this.downloadFilePorts.length === 0) {
      // Nothing queued or in flight. Failed files wait for download() to retry them.
      this.dispatch(this.failedDownloadFiles.length > 0 ? 'failure' : 'finish');
    }
  }

  downloadFile(downloadFile: DownloadFile): void {
    let requestOptions = Object.assign({ method: 'GET' }, this.requestOptions);

    if (this.beforeItemDownload && typeof this.beforeItemDownload === 'function') {
      this.beforeItemDownload.call(this, {
        requestOptions,
        downloadFile
      });
    }

    const downloadFilePort = browser.runtime.connect({
      name: 'DownloadFile'
    });

    // Firefox closes ports when its event page idles, and a closed port sends nothing.
    downloadFilePort.onDisconnect.addListener(() => {
      if (!this.endedFilePorts.has(downloadFilePort)) {
        this.endedFilePorts.add(downloadFilePort);
        this.removeDownloadFromCollection(downloadFilePort);
        this.failFile(downloadFile, new Error('The background closed the download'));
      }
    });

    downloadFilePort.onMessage.addListener((message: DownloadFileMessage) => {
      if (message.event !== 'progress') {
        // The file has ended (complete, error or abort), so the port has nothing left to carry.
        this.endedFilePorts.add(downloadFilePort);
        downloadFilePort.disconnect();
      }

      if (message.event === 'progress') {
        // totalLength is null when the response has no Content-Length, and null > 0 is false.
        const { totalLength, loadedLength } = message.data.progress as { totalLength: number; loadedLength: number };
        this.progresses[downloadFile.seq] = totalLength > 0 ? Math.min(loadedLength / totalLength, 1) : 0;

        this.dispatchProgress();
      } else if (message.event === 'error') {
        this.removeDownloadFromCollection(downloadFilePort);
        this.failFile(downloadFile, new Error(message.data.error));
      } else if (message.event === 'complete') {
        const { data, mimeType } = message.data;

        this.progresses[downloadFile.seq] = 1;

        // The port counts as in flight until afterItemDownload and the item-finish handlers settle.
        fetch(data)
          .then(response => response.blob())
          .then(blob => {
            const itemFinishData: ItemFinishData = {
              blob: this.asBlob ? blob : null,
              data: this.asBlob ? null : blob,
              args: downloadFile.args,
              downloadFilePort,
              mimeType
            };

            if (typeof this.afterItemDownload !== 'function') {
              return itemFinishData;
            }

            return Promise.resolve(this.afterItemDownload.call(this, { itemFinishData, downloadFile })).then(
              () => itemFinishData
            );
          })
          .then(itemFinishData => this.dispatchItemFinish(itemFinishData))
          .then(
            () => {
              this.removeDownloadFromCollection(downloadFilePort);
              this.finishFile();
            },
            error => {
              this.removeDownloadFromCollection(downloadFilePort);
              this.failFile(downloadFile, error);
            }
          );
      } else if (message.event === 'abort') {
        this.removeDownloadFromCollection(downloadFilePort);
        this.progresses[downloadFile.seq] = 0;

        // Put the file back in the queue. If download() was called again before
        // this abort came back, it restarts now.
        this.downloadFiles.unshift(downloadFile);
        this.downloadNext();
      }
    });

    // let download = new Download(downloadFile.file, requestOptions);
    // download.asBlob = this.asBlob;

    /**
     * Listen download onprogress event
     */
    // download.addListener('onprogress', ({totalLength, loadedLength}) => {
    //   this.progresses[downloadFile.seq] = loadedLength / totalLength;

    //   this.dispatch('progress', [{
    //     progress: this.progresses.reduce((previousValue, currentValue) => previousValue + currentValue) / this.files.length,
    //     successCount: this.successCount,
    //     failCount: this.failedDownloadFiles.length
    //   }]);
    // });

    /**
     * Listen download onfinish event
     */
    // download.addListener('onfinish', (data, mimeType) => {
    //   this.removeDownloadFromCollection(download);

    //   const itemFinishData = {
    //     blob: this.asBlob ? data : null,
    //     data: this.asBlob ? null : data,
    //     args: downloadFile.args,
    //     download,
    //     mimeType
    //   };

    //   if (this.afterItemDownload && typeof this.afterItemDownload === 'function') {
    //     const afterItemDownloadResult = this.afterItemDownload.call(this, {
    //       itemFinishData,
    //       downloadFile
    //     });

    //     if (afterItemDownloadResult instanceof Promise) {
    //       afterItemDownloadResult.then(() => {
    //         this.successCount++;
    //         this.dispatch('item-finish', [itemFinishData]);
    //         this.downloadNext();
    //       }).catch((error) => {
    //         this.dispatch('item-error', [error]);
    //       });

    //       return;
    //     }
    //   }

    //   this.successCount++;
    //   this.dispatch('item-finish', [itemFinishData]);
    //   this.downloadNext();
    // });

    /**
     * Listen download onabort event
     */
    // download.addListener('onabort', () => {
    //   this.removeDownloadFromCollection(download);

    //   this.progresses[downloadFile.seq] = 0;

    //   /**
    //    * Put the downloadFile back to the downloadFiles for re-tracking it
    //    */
    //   this.downloadFiles.unshift(downloadFile);

    //   if (this.downloads.length === 0) {
    //     this.dispatch('pause');
    //   }
    // });

    /**
     * Listen download onerror event
     */
    // download.addListener('onerror', error => {
    //   this.removeDownloadFromCollection(download);

    //   this.failedDownloadFiles.push(downloadFile);
    //   this.progresses[downloadFile.seq] = 0;

    //   console.error(error);

    //   this.dispatch('item-error', [error]);
    //   this.dispatch('progress', [{
    //     progress: this.progresses.reduce((previousValue, currentValue) => previousValue + currentValue) / this.files.length,
    //     successCount: this.successCount,
    //     failCount: this.failedDownloadFiles.length,
    //   }]);

    //   this.downloadNext();
    // });

    /**
     * Start the download and put the instance to download collection for increasing
     * download processes
     */
    this.downloadFilePorts.push(downloadFilePort);
    // download.download();
    downloadFilePort.postMessage({
      action: 'download',
      url: downloadFile.file,
      options: requestOptions
    });

    /**
     * Fire the download start event
     */
    this.dispatch('start');
  }

  /**
   * Download files
   * @param args This param will pass to event handle when file is downloaded
   */
  appendFile(file: string, args: unknown): void {
    let seq = this.counter;
    this.counter++;

    let downloadData = {
      file,
      seq,
      args
    };

    this.files.push(downloadData);

    this.downloadFiles.push(downloadData);
  }
}

export default Downloader;
