import browser from '@/modules/Extension/browser';
import type { BackgroundMessage, BackgroundResult } from '@/background/messages';

export interface SaveFileOptions {
  url: string;
  filename: string;
}

class FileSystem {
  static instance: FileSystem | undefined;

  static getDefault(): FileSystem {
    if (!FileSystem.instance) {
      FileSystem.instance = new FileSystem();
    }

    return FileSystem.instance;
  }

  /**
   * Save file
   * @returns The download id
   */
  saveFile(options: SaveFileOptions): Promise<number> {
    return new Promise((resolve, reject) => {
      browser.downloads.download(
        {
          url: options.url,
          filename: options.filename
        },
        downloadId => {
          /**
           * On failure (invalid/blocked filename, revoked permission, an
           * already-revoked blob: URL, ...) the callback fires with
           * downloadId === undefined and sets runtime.lastError. Left
           * unchecked, that silently resolves as if the file had saved.
           */
          const lastError = browser.runtime.lastError;

          if (lastError || downloadId === undefined) {
            reject(
              new Error(
                `Failed to download "${options.filename}": ${lastError ? lastError.message : 'no download id returned'}`
              )
            );
            return;
          }

          resolve(downloadId);
        }
      );
    });
  }

  /**
   * Revoke a blob url once the download reading it is done with it. A save
   * answers as soon as the download exists, and Firefox fails a download
   * whose blob url is revoked before it has read the bytes (#296).
   *
   * Done means complete, erased, gone, or interrupted and not paused. Firefox
   * pauses by cancelling, so a paused download there reports `interrupted`
   * and still needs the url to resume.
   * @param downloadId The save's answer; without one, revokes at once
   * @returns Settles once the url is revoked; never rejects
   */
  revokeWhenSaved(downloadId: number | null | undefined, url: string): Promise<void> {
    if (downloadId === undefined || downloadId === null) {
      URL.revokeObjectURL(url);
      return Promise.resolve();
    }

    return new Promise<void>(resolve => {
      let revoked = false;

      const revoke = () => {
        if (revoked) {
          return;
        }

        revoked = true;
        browser.downloads.onChanged.removeListener(onChanged);
        browser.downloads.onErased.removeListener(onErased);
        URL.revokeObjectURL(url);
        resolve();
      };

      const check = () =>
        browser.downloads.search({ id: downloadId }).then(
          ([item] = []) => {
            if (!item || item.state === 'complete' || (item.state === 'interrupted' && !item.paused)) {
              revoke();
            }
          },
          error => {
            // Revoking on a guess would bring #296 back; wait for the next change.
            console.warn(`Couldn't look up download ${downloadId}, keeping its url for now`, error);
          }
        );

      const onChanged = (delta: chrome.downloads.DownloadDelta) => {
        if (delta.id === downloadId && (delta.state || delta.paused)) {
          check();
        }
      };

      const onErased = (id: number) => {
        if (id === downloadId) {
          revoke();
        }
      };

      browser.downloads.onChanged.addListener(onChanged);
      browser.downloads.onErased.addListener(onErased);

      // It may have finished before the listeners were added.
      check();
    });
  }

  /**
   * Save file in background
   * @returns The download id
   * @throws {Error} The background couldn't save it: it answers that with no download id.
   */
  async saveFileInBackground(options: SaveFileOptions): Promise<number> {
    const downloadId: BackgroundResult<'download:saveFile'> = await browser.runtime.sendMessage({
      to: 'ws',
      action: 'download:saveFile',
      args: {
        url: options.url,
        filename: options.filename
      }
    } satisfies BackgroundMessage);

    if (downloadId === undefined || downloadId === null) {
      throw new Error(`Could not save "${options.filename}"`);
    }

    return downloadId;
  }
}

export default FileSystem;
