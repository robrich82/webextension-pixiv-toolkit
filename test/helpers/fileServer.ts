interface RespondOptions {
  type?: string;
  status?: number;
  statusText?: string;
  chunks?: number;
  /** Send a Content-Length header. */
  contentLength?: boolean;
  stall?: boolean;
}

/** One pending `fetch`, for the spec to answer. */
interface ServedRequest {
  url: string;
  init: RequestInit;
  aborted: boolean;
  respond(content?: string, options?: RespondOptions): void;
  /** Send the rest of a stalled body. Set by `respond()`. */
  finish?: () => void;
  drop(): void;
  fail(): void;
}

/**
 * Stands in for the network under `fetch`, answering each file request when a
 * spec says so. Responses are real `Response`s over a `ReadableStream`, and
 * aborting behaves as the fetch spec says: the pending `fetch` rejects, or the
 * body errors, with an AbortError. `data:` urls go to the real `fetch`, since
 * `Downloader` reads each finished file back through one.
 */
export function installFileServer() {
  const realFetch = globalThis.fetch;
  const requests: ServedRequest[] = [];

  const fetchFake = vi.fn((url: string, init: RequestInit = {}): Promise<Response> => {
    if (String(url).startsWith('data:')) {
      return realFetch(url);
    }

    return new Promise((resolve, reject) => {
      /** Set by `respond()`. */
      let body: ReadableStreamDefaultController<Uint8Array> | undefined;

      const abortError = () => new DOMException('The operation was aborted.', 'AbortError');

      const request: ServedRequest = {
        url,
        init,
        aborted: false,

        /**
         * Answer with `content`, split into `chunks` parts. With `stall`, only
         * the first part is sent, and the body stays open until `finish()`.
         */
        respond(
          content = 'file',
          {
            type = 'image/png',
            status = 200,
            statusText = '',
            chunks = 2,
            contentLength = true,
            stall = false
          }: RespondOptions = {}
        ) {
          const bytes = new TextEncoder().encode(content);
          const size = Math.ceil(bytes.length / chunks);
          const parts = Array.from({ length: chunks }, (_, i) => bytes.slice(i * size, (i + 1) * size));
          const headers: Record<string, string> = { 'Content-Type': type };

          if (contentLength) {
            headers['Content-Length'] = String(bytes.length);
          }

          const stream = new ReadableStream<Uint8Array>({
            start(controller) {
              body = controller;
              (stall ? parts.slice(0, 1) : parts).forEach(part => controller.enqueue(part));

              if (!stall) {
                controller.close();
              }
            }
          });

          request.finish = () => {
            parts.slice(1).forEach(part => body!.enqueue(part));
            body!.close();
          };

          resolve(new Response(stream, { status, statusText, headers }));
        },

        /** Drop the connection mid-body, after a stalled `respond()`. */
        drop() {
          body!.error(new TypeError('network error'));
        },

        /** Fail the way a dropped connection does. */
        fail() {
          reject(new TypeError('Failed to fetch'));
        }
      };

      if (init.signal?.aborted) {
        reject(abortError());
      }

      init.signal?.addEventListener('abort', () => {
        request.aborted = true;
        reject(abortError());
        body?.error(abortError());
      });

      requests.push(request);
    });
  });

  globalThis.fetch = fetchFake as typeof fetch;

  return {
    requests,
    uninstall() {
      globalThis.fetch = realFetch;
    }
  };
}
