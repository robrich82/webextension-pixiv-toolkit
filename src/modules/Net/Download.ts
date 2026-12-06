import Request, { type RequestEvents, type RequestOptions } from '@/modules/Net/Request';
import type { Listener } from '@/modules/Event';

export type DownloadEvents = RequestEvents & {
  /** The body as a Blob, or its ArrayBuffer when `asBlob` is off, and the Content-Type. */
  onfinish: [data: Blob | ArrayBuffer, mimeType: string | null];
};

class Download extends Request<DownloadEvents> {
  declare asBlob: boolean;

  constructor(url: string, options: RequestOptions = {}) {
    super(url, options);

    this.asBlob = true;
  }

  /**
   * @override
   */
  addListener<Name extends keyof DownloadEvents>(
    eventName: Name,
    listener: Listener<DownloadEvents[Name]>,
    thisArg?: unknown
  ): void {
    super.addListener(eventName, listener, thisArg);
  }

  download(data: BodyInit | null = null): void {
    this.addListener('onload', data => {
      // fetch resolves on any HTTP status; an error page is not the file.
      if (!this.response!.ok) {
        this.dispatch('onerror', [new Error(`HTTP ${this.response!.status} ${this.response!.statusText}`.trim())]);
        return;
      }

      let mimeType = this.getResponseHeader('Content-Type');
      this.dispatch('onfinish', [
        this.asBlob ? new Blob([data.buffer as ArrayBuffer], { type: mimeType! }) : (data.buffer as ArrayBuffer),
        mimeType
      ]);
    });

    this.send(data);
  }
}

export default Download;
