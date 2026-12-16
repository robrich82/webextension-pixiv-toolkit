import Application from './Application';
import browser from '@/modules/Extension/browser';

/** What a page that connects to the content script can ask for. */
interface BootstrapPortMessage {
  type?: string;
}

/**
 * Bootstrap
 */
class Bootstrap {
  /**
   * Boot the application and expose the application instance to window scope
   */
  boot(): void {
    window.$app = Application.app();
    window.$settings = window.$app.settings;

    browser.runtime.onConnect.addListener(port => {
      port.onMessage.addListener((message: BootstrapPortMessage) => {
        if (message.type === 'fetch-info' && window.$app!.resource) {
          port.postMessage({ info: window.$app!.resource.unpack() });
        }
      });
    });
  }
}

export default Bootstrap;
