import browser from '@/modules/Extension/browser';
import AbstractService from './AbstractService';

/**
 * @class Tab service
 */
class TabService extends AbstractService {
  static instance: TabService | undefined;

  constructor() {
    super();
  }

  static getService(): TabService {
    if (!TabService.instance) {
      TabService.instance = new TabService();
    }

    return TabService.instance;
  }

  async openTab(args: { url: string }): Promise<chrome.tabs.Tab> {
    return await browser.tabs.create({
      url: args.url,
      active: false
    });
  }
}

export default TabService;
