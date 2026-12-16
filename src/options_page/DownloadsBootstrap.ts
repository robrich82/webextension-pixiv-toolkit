import browser from '@/modules/Extension/browser';
import Application from './DownloadsApplication';

class DownloadsBootstrap {
  static __main__(): void {
    const application = Application.createApp();

    DownloadsBootstrap.bindEvents(application);

    DownloadsBootstrap.initialApplication(application);

    application.onBooted.call(application);
  }

  static bindableRuntimeEvents = ['onMessage'] as const;

  static bindEvents(bindableInstance: Application): void {
    DownloadsBootstrap.bindableRuntimeEvents.forEach(event => {
      if (typeof bindableInstance[event] === 'function') {
        browser.runtime[event].addListener(function () {
          // The event passes this handler its own parameters.
          const handlerResult = (bindableInstance[event] as (...args: unknown[]) => unknown).apply(
            bindableInstance,
            arguments as unknown as unknown[]
          );

          /**
           * Only keep the message channel open when the handler actually
           * promised an async sendResponse. See background/Bootstrap.ts for
           * why this must not happen unconditionally.
           */
          if (event === 'onMessage' && handlerResult === true) {
            return true;
          }
        });
      }
    });
  }

  static initialApplication(application: Application): void {
    if (typeof application.onBeforeBoot === 'function') {
      application.onBeforeBoot.call(application);
    }
  }
}

export default DownloadsBootstrap;
