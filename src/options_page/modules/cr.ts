let cr = {
  _e: function (string: string): string {
    return chrome.i18n.getMessage(string);
  },

  _s: {
    get(key: string | string[] | null): Promise<Record<string, unknown>> {
      return new Promise(function (resolve) {
        chrome.storage.local.get(key, function (items) {
          return resolve(items);
        });
      });
    },

    set(object: Record<string, unknown>): Promise<void> {
      return new Promise(function (resolve) {
        chrome.storage.local.set(object, function () {
          return resolve();
        });
      });
    },

    remove(key: string | string[]): Promise<void> {
      return new Promise(function (resolve) {
        chrome.storage.local.remove(key, function () {
          return resolve();
        });
      });
    },

    onChanged: {
      addListener: function (listener: Parameters<typeof chrome.storage.onChanged.addListener>[0]): void {
        chrome.storage.onChanged.addListener(listener);
      },

      removeListener: function (listener: Parameters<typeof chrome.storage.onChanged.removeListener>[0]): void {
        chrome.storage.onChanged.removeListener(listener);
      }
    }
  },

  _r: {
    getURL(src: string): string {
      return chrome.runtime.getURL(src);
    }
  }
};

export default cr;
