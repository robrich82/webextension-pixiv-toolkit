import Request from '@/modules/Net/Request';

class Download extends Request {
  /**
   * @constructor
   * @param {string} url
   * @param {object} options
   */
  constructor(url, options = {}) {
    super(url, options);

    this.asBlob = true;
  }

  /**
   * @override
   * @param {('ondata'|'onprogress'|'onabort'|'onerror'|'onload'|'onfinish')} eventName
   */
  addListener(eventName, listener, thisArg) {
    super.addListener(eventName, listener, thisArg);
  }

  /**
   * @param {any} data
   */
  download(data = null) {
    this.addListener('onload', data => {
      // fetch resolves on any HTTP status; an error page is not the file.
      if (!this.response.ok) {
        this.dispatch('onerror', [new Error(`HTTP ${this.response.status} ${this.response.statusText}`.trim())]);
        return;
      }

      let mimeType = this.getResponseHeader('Content-Type');
      this.dispatch('onfinish', [this.asBlob ? new Blob([data.buffer], { type: mimeType }) : data.buffer, mimeType]);
    });

    this.send(data);
  }
}

export default Download;
