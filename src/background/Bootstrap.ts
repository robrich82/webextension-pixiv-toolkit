import browser from '@/modules/Extension/browser';
import Application from './Application';

/** The background's global: a service worker scope on Chrome, where `install` fires; Firefox's event page never fires it. */
type BackgroundScope = { oninstall: (() => void) | null; application?: Application };

class Bootstrap {
  static initializeApplication(application: Application): void {
    Bootstrap.emitBeforeBoot(application);

    Bootstrap.bindEvents(application);
  }

  static bindableRuntimeEvents = [
    'onConnect',
    'onInstalled',
    'onMessage',
    'onRestartRequired',
    'onStartup',
    'onSuspend',
    'onSuspendCanceled',
    'onUpdateAvailable'
  ] as const;

  static bindEvents(bindableInstance: Application): void {
    Bootstrap.bindableRuntimeEvents.forEach(event => {
      if (typeof bindableInstance[event] !== 'function') return;

      /**
       * Not every runtime event exists on every browser (e.g. Firefox has no
       * runtime.onRestartRequired). Skip it instead of throwing, which would
       * otherwise abort binding of every event still left in the loop.
       */
      if (!browser.runtime[event]) {
        console.warn(`runtime.${event} is not supported by this browser; handler not bound`);
        return;
      }

      browser.runtime[event].addListener(function (...args: unknown[]) {
        // The event passes this handler its own parameters.
        const handlerResult = (bindableInstance[event] as (...args: unknown[]) => unknown).apply(
          bindableInstance,
          args
        );

        /**
         * Only keep the message channel open when the handler actually
         * promised an async sendResponse (Application.onMessage returns
         * true for messages it routes). Doing this unconditionally kept the
         * channel open for every message this listener ignored too, which is
         * what eventually raised "Promised response from onMessage listener
         * went out of scope".
         */
        if (event === 'onMessage' && handlerResult === true) {
          return true;
        }
      });
    });
  }

  static emitBeforeBoot(application: Application): void {
    if (typeof application.onBeforeBoot === 'function') {
      application.onBeforeBoot.call(application);
    }
  }

  static boot(application: Application): void {
    if (typeof application.onBooted === 'function') {
      application.onBooted.call(application);
    }
  }
}

const application = Application.createApp();

Bootstrap.initializeApplication(application);

(self as unknown as BackgroundScope).oninstall = () => {
  Bootstrap.boot(application);

  (self as unknown as BackgroundScope).application = application;
};
