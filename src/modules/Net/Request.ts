import Event, { type Listener } from '@/modules/Event';

/** `fetch`'s options. Every caller passes a `method`: `send()` reads it. */
export type RequestOptions = RequestInit & { readAsStream?: boolean };

export interface RequestProgress {
  /** `null` when the response has no Content-Length. */
  totalLength: number | null;
  loadedLength: number;
}

/** Each event's listener arguments. A subclass's map extends this one. */
export type RequestEvents = {
  ondata: [chunk: Uint8Array];
  onprogress: [progress: RequestProgress];
  onabort: [error: unknown];
  onerror: [error: unknown];
  /** The whole body, as bytes: nothing sets `responseType` to `'plain'`. */
  onload: [data: Uint8Array];
};

const global = globalThis || window;

class Request<
  Events extends RequestEvents & { [Name in keyof Events]: unknown[] } = RequestEvents
> extends Event<Events> {
  declare url: string;
  declare fetchInit: RequestOptions;
  declare fetchAbortController: AbortController | null;
  declare fetchFallbackAbortSignal: boolean;
  declare response: Response | null;
  declare responseContentLength: number | null;
  declare responseLoadedLength: number;
  declare responseData: number[] | string | null;
  declare responseType: 'arrayBuffer' | 'plain';

  constructor(url: string, options: RequestOptions = {}) {
    super();

    this.url = url;
    this.fetchInit = Object.assign({ readAsStream: true }, options);
    this.fetchAbortController = null;
    this.fetchFallbackAbortSignal = false;
    this.response = null;
    this.responseContentLength = null;
    this.responseLoadedLength = 0;
    this.responseData = null;
    this.responseType = 'arrayBuffer';

    if (global.AbortController) {
      this.fetchAbortController = new AbortController();
      this.fetchInit.signal = this.fetchAbortController.signal;
    }
  }

  /**
   * @inheritdoc
   * @override
   */
  addListener<Name extends keyof Events>(eventName: Name, listener: Listener<Events[Name]>, thisArg?: unknown): void {
    super.addListener(eventName, listener, thisArg);
  }

  abort(): void {
    this.fetchAbortController && this.fetchAbortController.abort();

    this.fetchFallbackAbortSignal = true;
  }

  readData(reader: ReadableStreamDefaultReader<Uint8Array>): void {
    setTimeout(() => {
      reader
        .read()
        .then(({ done, value }) => {
          if (done) {
            this.dispatch('onload', [
              this.responseType === 'arrayBuffer'
                ? new Uint8Array(this.responseData as number[])
                : (this.responseData as unknown as Uint8Array)
            ] as Events['onload']);
          } else {
            if (this.fetchFallbackAbortSignal) {
              this.dispatch('onabort', [new Error('Request aborted')] as Events['onabort']);
              return;
            }

            if (this.responseType === 'plain') {
              let textDecoder = new TextDecoder();
              (this.responseData as string) += textDecoder.decode(value);
            } else if (this.responseType === 'arrayBuffer') {
              value.forEach(char => {
                (this.responseData as number[]).push(char);
              });
            }

            this.responseLoadedLength += value.length;

            this.dispatch('ondata', [value] as Events['ondata']);

            this.dispatch('onprogress', [
              { totalLength: this.responseContentLength, loadedLength: this.responseLoadedLength }
            ] as Events['onprogress']);

            this.readData(reader);
          }
        })
        .catch(error => this.dispatchFailure(error));
    });
  }

  /**
   * After abort(), any rejection is reported as onabort: fetch rejects an aborted request, and errors its body, with an AbortError.
   */
  dispatchFailure(error: unknown): void {
    this.dispatch(this.fetchFallbackAbortSignal ? 'onabort' : 'onerror', [error] as Events['onabort'] &
      Events['onerror']);
  }

  send(data: BodyInit | null = null): void {
    let method = this.fetchInit.method!.toUpperCase();

    if (method !== 'HEAD' && method !== 'GET' && !!data) {
      this.fetchInit.body = data;
    }

    fetch(this.url, this.fetchInit)
      .then(response => {
        this.response = response;

        let contentLength = this.getResponseHeader('Content-Length');

        if (contentLength) {
          this.responseContentLength = parseInt(contentLength);
        }

        switch (this.responseType) {
          case 'plain':
            this.responseData = '';
            break;
          case 'arrayBuffer':
          default:
            this.responseData = [];
        }

        this.readData(this.response.body!.getReader());
      })
      .catch(error => this.dispatchFailure(error));
  }

  getResponseHeader(name: string): string | null {
    if (this.response && this.response.headers.has(name)) {
      return this.response.headers.get(name);
    } else {
      return null;
    }
  }
}

export default Request;
