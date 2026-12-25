export type FakeXhrResponse = string | { networkError: true } | { networkError?: false; status: number; body: string };

/**
 * Fake `window.XMLHttpRequest`: answers each request with `respond(url)` on a
 * microtask, with the request as `this`. `respond` returns the body (status 200),
 * `{ status, body }`, or `{ networkError: true }` to fire `onerror` instead of
 * `onload`. Returns `{ urls, mimeTypes, restore }`; `mimeTypes` holds each
 * request's `overrideMimeType()` argument, or undefined.
 */
export function installFakeXhr(respond: (url: string) => FakeXhrResponse) {
  const original = window.XMLHttpRequest;
  const urls: string[] = [];
  const mimeTypes: (string | undefined)[] = [];

  window.XMLHttpRequest = class FakeXMLHttpRequest {
    declare url: string;
    declare mimeType: string | undefined;
    declare status: number;
    declare responseText: string;
    declare onload?: (this: FakeXMLHttpRequest, event: object) => void;
    declare onerror?: (this: FakeXMLHttpRequest, event: object) => void;

    open(method: string, url: string) {
      this.url = url;
    }

    overrideMimeType(mimeType: string) {
      this.mimeType = mimeType;
    }

    send() {
      urls.push(this.url);
      mimeTypes.push(this.mimeType);

      Promise.resolve().then(() => {
        const response = respond(this.url);

        if (typeof response !== 'string' && response.networkError) {
          this.status = 0;
          this.onerror && this.onerror.call(this, {});
          return;
        }

        const { status, body } = typeof response === 'string' ? { status: 200, body: response } : response;

        this.status = status;
        this.responseText = body;
        this.onload && this.onload.call(this, {});
      });
    }
  } as unknown as typeof XMLHttpRequest;

  return {
    urls,
    mimeTypes,
    restore() {
      window.XMLHttpRequest = original;
    }
  };
}
