import { RuntimeError } from '@/errors';
import browser from '@/modules/Extension/browser';
import defaultSettings from '@/config/default';
import ServiceProvider from './services/ServiceProvider';
import Updater from './modules/Updater';
import updates from './updates';
import versionCompare from '@/modules/Util/versionCompare';
import AbstractPortService from './services/AbstractPortService';
import { hasHostPermissions } from '@/modules/Extension/hostPermissions';
import type { StoredSettings } from '@/modules/GlobalSettings';
import type AbstractService from './services/AbstractService';
import type { ServiceMap, ServiceName } from './services';

/** A message for the background: `action` is `'service:method'`, and `args`, with the `sender`, is the method's parameter. */
interface IncomingMessage {
  to?: unknown;
  action?: string;
  args?: Record<string, unknown>;
}

class Application {
  static instance: Application | undefined;

  serviceContainer: Map<string, AbstractService>;

  /** Application settings: the defaults until `onBeforeBoot` reads storage, then storage as `SettingService` mirrors it. */
  settings: StoredSettings;

  /** Settles once `onBeforeBoot` has read the stored settings; unset until it runs. */
  declare settingsLoaded?: Promise<void>;

  constructor() {
    if (Application.instance) {
      throw new RuntimeError("There's already a application instance.");
    }

    this.serviceContainer = new Map();
    this.settings = Object.assign({}, defaultSettings);
  }

  /**
   * Get application instance
   */
  static app(): Application {
    if (!Application.instance) {
      throw new RuntimeError("There isn't application instance, Application::createApp need to be called first.");
    }

    return Application.instance;
  }

  /**
   * Create application instance
   */
  static createApp(): Application {
    return (Application.instance = new Application());
  }

  /** Get a service by its lower-case name. */
  getService<Name extends ServiceName>(serviceName: Name): ServiceMap[Name];
  /**
   * A name from a message or a port, typed `AbstractService`. Its first letter can be either case:
   * `ServiceProvider` capitalizes it. Throws a RuntimeError when there's no such service.
   */
  getService(serviceName: string): AbstractService;
  getService(serviceName: string): AbstractService {
    if (this.serviceContainer.has(serviceName)) {
      return this.serviceContainer.get(serviceName)!;
    }

    this.serviceContainer.set(serviceName, ServiceProvider.createService(serviceName, this));

    return this.serviceContainer.get(serviceName)!;
  }

  async onBeforeBoot(): Promise<void> {
    /**
     * The application's settings will be maintanced in SettingService.
     */
    let settingService = this.getService('setting');

    /**
     * Get settings before doing anything else.
     */
    this.settingsLoaded = settingService.getSettings().then(settings => {
      this.settings = settings;
    });

    await this.settingsLoaded;

    /**
     * Initialize DownloadService here to ensure the event onDetermingFilename has been listened
     * when extension boots, otherwise it will occure browser 'save as' delay issue.
     */
    this.getService('Download');
  }

  onBooted(): void {}

  /**
   * Fired when a connection is made from either an extension process or a
   * content script (by runtime.connect).
   */
  onConnect(port: chrome.runtime.Port): void {
    if (port.name && port.name.indexOf(':') < 0) {
      let portService = this.getService(port.name);

      if (portService instanceof AbstractPortService) {
        portService.appendPort(port);
      } else {
        port.disconnect();
      }
    }
  }

  /**
   * Fired when the extension is first installed, when the extension is updated
   * to a new version, and when Chrome is updated to a new version.
   */
  async onInstalled({
    id = undefined,
    previousVersion = undefined,
    reason
  }: {
    id?: string;
    previousVersion?: string;
    // Firefox's `browser_update` stands in for Chrome's `chrome_update`.
    reason: `${chrome.runtime.OnInstalledReason}` | 'browser_update';
  }): Promise<void> {
    if (reason === 'install' || reason === 'update') {
      let settings = await this.getService('setting').getSettings();
      // Read only once the first branch has ruled out an unset version, hence the `!`s below.
      let previousVersion = settings.version;
      let installVersion = browser.runtime.getManifest().version;

      if (!settings.version) {
        /**
         * Fresh install
         */
        this.getService('setting').updateSettings(defaultSettings);

        browser.action.setBadgeText({ text: 'NEW' });
        browser.action.setBadgeBackgroundColor({ color: '#FF0000' });
      } else if (versionCompare(installVersion, previousVersion!) > 0) {
        /**
         * Update
         */
        let updater = new Updater(installVersion, previousVersion!, updates());
        await updater.update();

        /**
         * Stamp the version the updates have now brought settings up to.
         * Without this the stored version stays wherever the last update left
         * it, and every subsequent extension update re-runs anything keyed
         * above that.
         */
        await this.getService('setting').updateSettings({ version: installVersion });

        browser.action.setBadgeText({ text: 'NEW' });
        browser.action.setBadgeBackgroundColor({ color: '#FF0000' });
      }
    }

    // Firefox can install without site access (#390); the options page asks for it.
    if (reason === 'install' && !(await hasHostPermissions())) {
      await browser.runtime.openOptionsPage();
    }
  }

  /**
   * Fired when a message is sent from either an extension process or a content
   * script. Note that the handler only handle the message which has `to` property
   * and the property value is `ws`
   */
  onMessage(
    message: IncomingMessage,
    sender: chrome.runtime.MessageSender,
    sendResponse: (response?: unknown) => void
  ): true | undefined {
    /**
     * Handling incoming message which needs call service method, if the sender
     * need a response, the method of service need return a valid that isn't
     * undefined
     */
    if (message.to === 'ws' && message.action) {
      (async () => {
        // Bootstrap doesn't await onBeforeBoot, and the message that wakes the worker arrives before the stored settings replace the defaults.
        await this.settingsLoaded;

        // Checked above; the closure doesn't keep the narrowing.
        let [serviceName, methodName] = message.action!.split(':');

        let service = this.getService(serviceName);

        let params: Record<string, unknown> = { sender };

        if (message.args) {
          for (let name in message.args) {
            params[name] = message.args[name];
          }
        }

        // Whatever method the action names: when it isn't one, the call throws and the catch below answers.
        let result = await (service as unknown as Record<string, (params: object) => unknown>)[methodName].call(
          service,
          params
        );

        sendResponse(result);
      })().catch(error => {
        /**
         * We already returned true below, promising a sendResponse. Without
         * this, a throw here leaves the channel open until the caller times
         * out instead of failing fast.
         */
        console.error(`onMessage handler failed for action "${message.action}"`, error);
        sendResponse(undefined);
      });

      /**
       * Tells Bootstrap.bindEvents to keep the message channel open for the
       * async sendResponse() above. Only messages that reach this branch may
       * return true here — doing it unconditionally for every message (even
       * ones this handler ignores) is what caused Firefox to eventually
       * raise "Promised response from onMessage listener went out of scope".
       */
      return true;
    }
  }

  /**
   * Fired when an app or the device that it runs on needs to be restarted. The
   * app should close all its windows at its earliest convenient time to let the
   * restart to happen. If the app does nothing, a restart will be enforced
   * after a 24-hour grace period has passed. Currently, this event is only
   * fired for Chrome OS kiosk apps.
   */
  onRestartRequired(reason: `${chrome.runtime.OnRestartRequiredReason}`): void {
    //
  }

  /**
   * Fired when a profile that has this extension installed first starts up.
   * This event is not fired when an incognito profile is started, even if this
   * extension is operating in 'split' incognito mode.
   */
  onStartup(): void {
    //
  }

  /**
   * Sent to the event page just before it is unloaded. This gives the extension
   * opportunity to do some clean up. Note that since the page is unloading, any
   * asynchronous operations started while handling this event are not guaranteed
   * to complete. If more activity for the event page occurs before it gets
   * unloaded the onSuspendCanceled event will be sent and the page won't be
   * unloaded.
   */
  onSuspend(): void {
    //
  }

  /**
   * Sent after onSuspend to indicate that the app won't be unloaded after all.
   */
  onSuspendCanceled(): void {
    //
  }

  /**
   * Fired when an update is available, but isn't installed immediately because
   * the app is currently running. If you do nothing, the update will be installed
   * the next time the background page gets unloaded, if you want it to be installed
   * sooner you can explicitly call chrome.runtime.reload(). If your extension is
   * using a persistent background page, the background page of course never gets
   * unloaded, so unless you call chrome.runtime.reload() manually in response to
   * this event the update will not get installed until the next time Chrome itself
   * restarts. If no handlers are listening for this event, and your extension has
   * a persistent background page, it behaves as if chrome.runtime.reload() is called
   * in response to this event.
   */
  onUpdateAvailable(details: chrome.runtime.UpdateAvailableDetails): void {
    //
  }
}

export default Application;

/**
 * Export application helper function
 */
export function app(): Application {
  return Application.app();
}
