import { RuntimeError } from '@/errors';
import defaultSettings from '@/config/default';
import ServiceProvider from './services/ServiceProvider';
import DownloadTaskNotifier from './modules/DownloadTaskNotifier';
import type { StoredSettings } from '@/modules/GlobalSettings';
import type AbstractService from './services/AbstractService';
import type { ServiceMap, ServiceName } from './services';
import type { IncomingMessage } from '@/modules/Extension/messages';

class Application {
  static instance: Application | undefined;

  serviceContainer: Map<string, AbstractService>;

  /** Application settings: the defaults until `onBeforeBoot` reads storage, then storage as `SettingService` mirrors it. */
  settings: StoredSettings;

  /** Never set or read (#622). */
  tab: unknown;

  /** Settles once `onBeforeBoot` has read the stored settings; unset until it runs. */
  declare settingsLoaded?: Promise<void>;

  /**
   * @constructor
   */
  constructor() {
    if (Application.instance) {
      throw new RuntimeError("There's already a application instance.");
    }

    this.serviceContainer = new Map();
    this.settings = defaultSettings;

    DownloadTaskNotifier.getDefault().initialize();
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
   * A name from a message, typed `AbstractService`. Its first letter can be either case: `ServiceProvider`
   * capitalizes it. Throws a RuntimeError when there's no such service.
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
  }

  onBooted(): void {
    //
  }

  /**
   * Fired when a message is sent from either an extension process or a content
   * script
   */
  onMessage(
    message: IncomingMessage,
    sender: chrome.runtime.MessageSender,
    sendResponse: (response?: unknown) => void
  ): true | undefined {
    /**
     * Handling incoming message which needs call service method
     */
    // The `'op'` test is redundant: anything but `'ws'` passes the first.
    if ((message.to !== 'ws' || (message.to as unknown) === 'op') && message.action) {
      (async () => {
        // DownloadsBootstrap doesn't await onBeforeBoot, so this can run before the stored settings replace the defaults.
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

        // Whatever method the action names (#581): when it isn't one, the call throws and the catch below answers.
        let result = await (service as unknown as Record<string, (params: object) => unknown>)[methodName].call(
          service,
          params
        );

        sendResponse(result);
      })().catch(error => {
        console.error(`onMessage handler failed for action "${message.action}"`, error);
        sendResponse(undefined);
      });

      /**
       * Tells DownloadsBootstrap.bindEvents to keep the message channel open
       * for the async sendResponse() above. See background/Application.ts
       * for why this must not happen unconditionally.
       */
      return true;
    }
  }
}

export default Application;

/**
 * Export application helper function
 */
export function app(): Application {
  return Application.app();
}
