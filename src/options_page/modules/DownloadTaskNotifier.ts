import browser from '@/modules/Extension/browser';
import DownloadManager from './DownloadManager';
import type { DownloadTaskJson } from './DownloadTasks/AbstractDownloadTask';

type Port = chrome.runtime.Port;

/** What a content script's DownloadTaskObserver posts: the ids of the tasks it wants to follow. */
export interface ObserveDownloadTasksMessage {
  args?: { downloadTaskIds?: string[] };
}

/** A content script's port, and the tasks it follows. */
interface DownloadTaskPort {
  port: Port;
  downloadTaskIds: string[];
}

/*
 * @Author: Leo Ding <leoding86@msn.com>
 * @Date: 2024-08-08 14:51:10
 * @LastEditors: Leo Ding <leoding86@msn.com>
 * @LastEditTime: 2024-08-08 15:10:06
 */
class DownloadTaskNotifier {
  declare static instance: DownloadTaskNotifier | undefined;
  declare static channelName: string;

  downloadTaskPorts: Map<Port, DownloadTaskPort> = new Map();

  downloadTasksStatusNotifyTimeout: ReturnType<typeof setTimeout> | undefined;

  /** Set by initialize(). */
  downloadManager!: DownloadManager;

  static getDefault(): DownloadTaskNotifier {
    if (!DownloadTaskNotifier.instance) {
      DownloadTaskNotifier.instance = new DownloadTaskNotifier();
    }

    return DownloadTaskNotifier.instance;
  }

  initialize(): void {
    this.downloadManager = DownloadManager.getDefault();

    browser.runtime.onConnect.addListener(port => {
      if (port.name === DownloadTaskNotifier.channelName) {
        if (this.hasDownloadTaskPort(port)) {
          return;
        }

        this.appendDownloadTaskPort(port);

        port.onDisconnect.addListener(port => {
          this.deleteDownloadTaskPort(port);
        });

        /**
         * Listener download resource data from content script which want to kown the task progress
         */
        port.onMessage.addListener((message: ObserveDownloadTasksMessage, port: Port) => {
          if (port.name !== DownloadTaskNotifier.channelName) {
            return;
          }

          if (message.args && message.args.downloadTaskIds) {
            const downloadTaskPort = this.getDownloadTaskPort(port);

            if (downloadTaskPort) {
              downloadTaskPort.downloadTaskIds = message.args.downloadTaskIds;
              this.notifyDownloadTaskStatus();
            }
          }
        });
      }
    });
  }

  notifyDownloadTaskStatus(): void {
    if (this.downloadTasksStatusNotifyTimeout) {
      clearTimeout(this.downloadTasksStatusNotifyTimeout);
    }

    try {
      // Not values().forEach(): iterator helpers need Chrome 122 and Firefox 131.
      Array.from(this.downloadTaskPorts.values()).forEach(downloadTaskPort => {
        const downloadTaskIds = downloadTaskPort.downloadTaskIds;

        if (!Array.isArray(downloadTaskIds)) {
          return;
        }

        const downloadTasksStatus: DownloadTaskJson[] = [];

        downloadTaskIds.forEach(id => {
          try {
            const status = this.downloadManager.getTask(id).toJson();
            downloadTasksStatus.push(status);
          } catch (error) {
            // console.error(error);
          }
        });

        if (downloadTasksStatus.length > 0) {
          try {
            downloadTaskPort.port.postMessage({
              downloadTasksStatus
            });
          } catch (error) {
            // A port can disconnect before its onDisconnect listener runs.
            console.warn('Dropping a download task observer that could not be sent to', error);
            this.deleteDownloadTaskPort(downloadTaskPort.port);
          }
        }
      });
    } catch (error) {
      console.error('Could not send the download tasks status', error);
    } finally {
      // Whatever threw, keep polling: a stopped poll freezes every page's progress.
      this.downloadTasksStatusNotifyTimeout = setTimeout(() => {
        this.notifyDownloadTaskStatus();
      }, 600);
    }
  }

  createDownloadTaskPort(port: Port): DownloadTaskPort {
    return {
      port,
      downloadTaskIds: []
    };
  }

  hasDownloadTaskPort(port: Port): boolean {
    return this.downloadTaskPorts.has(port);
  }

  appendDownloadTaskPort(port: Port): void {
    if (!this.downloadTaskPorts.has(port)) {
      this.downloadTaskPorts.set(port, this.createDownloadTaskPort(port));
    }
  }

  deleteDownloadTaskPort(port: Port): void {
    if (this.hasDownloadTaskPort(port)) {
      this.downloadTaskPorts.delete(port);
    }
  }

  getDownloadTaskPort(port: Port): DownloadTaskPort | undefined {
    if (this.hasDownloadTaskPort(port)) {
      return this.downloadTaskPorts.get(port);
    }
  }

  updatePortDownloadTask(port: Port, { downloadTaskIds }: { downloadTaskIds: string[] }): void {
    const downloadTaskPort = this.getDownloadTaskPort(port);

    if (downloadTaskPort) {
      downloadTaskPort.downloadTaskIds = downloadTaskIds;
    }
  }
}

DownloadTaskNotifier.instance = undefined;

DownloadTaskNotifier.channelName = 'downloadManager:observeDownloadTasks';

export default DownloadTaskNotifier;
