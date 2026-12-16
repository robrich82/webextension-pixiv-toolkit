/*
 * @Author: Leo Ding <leoding86@msn.com>
 * @Date: 2024-08-08 09:27:28
 * @LastEditors: Leo Ding <leoding86@msn.com>
 * @LastEditTime: 2024-08-08 12:25:22
 */
import Event from '@/modules/Event';
import browser from '@/modules/Extension/browser';

/** What the download manager's DownloadTaskNotifier posts: each observed task's `toJson()`. */
export interface DownloadTasksStatusMessage {
  downloadTasksStatus?: unknown[];
}

type DownloadTaskObserverEvents = { status: [message: DownloadTasksStatusMessage] };

class DownloadTaskObserver extends Event<DownloadTaskObserverEvents> {
  declare static instance: DownloadTaskObserver | undefined;

  port: chrome.runtime.Port | null = null;

  downloadTaskIds: string[] | null = null;

  channelName = 'downloadManager:observeDownloadTasks';

  static getObserver(): DownloadTaskObserver {
    if (!DownloadTaskObserver.instance) {
      DownloadTaskObserver.instance = new DownloadTaskObserver();
    }

    return DownloadTaskObserver.instance;
  }

  getDownloadManagerPort(): chrome.runtime.Port {
    if (this.port) {
      this.port.disconnect();
      this.port = null;
    }

    this.port = browser.runtime.connect({ name: this.channelName });

    this.port.onDisconnect.addListener(() => {
      this.port = null;
    });

    this.port.onMessage.addListener((message: DownloadTasksStatusMessage, port) => {
      if (port.name === this.channelName) {
        this.dispatch('status', [message]);
      }
    });

    return this.port;
  }

  /** Start observing download task */
  observeDownloadTasks(downloadTaskIds: string[]): void {
    this.getDownloadManagerPort().postMessage({
      args: { downloadTaskIds }
    });
  }

  stopObserve(): void {
    if (this.port) {
      this.port.disconnect();
    }
  }
}

DownloadTaskObserver.instance = undefined;

export default DownloadTaskObserver;
