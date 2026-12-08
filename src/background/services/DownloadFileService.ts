/*
 * @Author: Leo Ding <leoding86@msn.com>
 * @Date: 2024-08-12 12:45:02
 * @LastEditors: Leo Ding <leoding86@msn.com>
 * @LastEditTime: 2024-08-12 19:06:00
 * @FilePath: \webextension-pixiv-toolkit\src\background\services\DownloadFileService.ts
 */
/*
 * @Author: Leo Ding <leoding86@msn.com>
 * @Date: 2024-08-12 12:45:02
 * @LastEditors: Leo Ding <leoding86@msn.com>
 * @LastEditTime: 2024-08-12 13:34:26
 * @FilePath: \webextension-pixiv-toolkit\src\background\services\DownloadFileService.ts
 */
import AbstractPortService, { type Port, type PortMessage } from './AbstractPortService';
import Download from '@/modules/Net/Download';
import type { DownloadFileMessage } from '@/modules/Net/Downloader';
import type { RequestOptions } from '@/modules/Net/Request';

/** What `Downloader` posts: `download` with a `url` and `options`, or `abort`. A port carries anything, so it's checked. */
type DownloadFileRequest = PortMessage & { action?: unknown; url?: unknown; options?: RequestOptions };

/** The data that goes with each event. */
type EventData<Event extends DownloadFileMessage['event']> = Extract<DownloadFileMessage, { event: Event }>['data'];

class DownloadFileService extends AbstractPortService {
  static instance: DownloadFileService | undefined;

  /**
   * The download running for each port, until it ends or the port closes.
   */
  portDownloadMap: Map<Port, Download> = new Map();

  static getService(): DownloadFileService {
    if (!DownloadFileService.instance) {
      DownloadFileService.instance = new DownloadFileService();
    }

    return DownloadFileService.instance;
  }

  /**
   * Post to the port while its download runs. Once the port has closed, posting would throw.
   */
  postMessage<Event extends DownloadFileMessage['event']>(port: Port, event: Event, data?: EventData<Event>): void {
    if (!this.portDownloadMap.has(port)) {
      return;
    }

    port.postMessage({
      event,
      data
    });
  }

  /**
   * Post the download's last message and forget it.
   */
  endDownload<Event extends DownloadFileMessage['event']>(port: Port, event: Event, data?: EventData<Event>): void {
    this.postMessage(port, event, data);
    this.portDownloadMap.delete(port);
  }

  /**
   * The download manager page closed, or dropped the file: stop fetching it.
   */
  onDisconnect(port: Port): void {
    const download = this.portDownloadMap.get(port);

    if (download) {
      this.portDownloadMap.delete(port);
      download.abort();
    }
  }

  onMessage(args: DownloadFileRequest): void {
    const port = args.port;

    if (args.action === 'download' && typeof args.url === 'string') {
      const download = new Download(args.url, args.options || void 0);

      this.portDownloadMap.set(port, download);

      download.addListener('onprogress', progress => {
        this.postMessage(port, 'progress', { progress });
      });
      download.addListener('onerror', error => {
        // A failed response's Error, or fetch's rejection.
        this.endDownload(port, 'error', { error: (error as Error).message });
      });
      download.addListener('onfinish', (data, mimeType) => {
        const reader = new FileReader();
        reader.onload = () => {
          // readAsDataURL leaves a string.
          this.endDownload(port, 'complete', { data: reader.result as string, mimeType });
        };
        // A Blob: Download's asBlob is on.
        reader.readAsDataURL(data as Blob);
      });
      download.addListener('onabort', () => {
        this.endDownload(port, 'abort');
      });

      download.download();
    } else if (args.action === 'abort') {
      const download = this.portDownloadMap.get(port);

      if (download) {
        download.abort();
      }
    }
  }
}

export default DownloadFileService;
