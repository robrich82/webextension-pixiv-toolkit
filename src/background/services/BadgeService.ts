import AbstractService from './AbstractService';
import browser from '@/modules/Extension/browser';

/** What the router adds to a message's arguments: the tab or page that sent it. */
type Sender = { sender: chrome.runtime.MessageSender };

class BadgeService extends AbstractService {
  static instance: BadgeService | undefined;

  static getService(): BadgeService {
    if (!BadgeService.instance) {
      BadgeService.instance = new BadgeService();
    }

    return BadgeService.instance;
  }

  /** Only a content script sends these, so the sender is a tab. */
  activeIcon({ sender }: Sender): void {
    browser.action.setIcon({
      path: browser.runtime.getURL('./icon_active.png'),
      tabId: sender.tab!.id
    });
  }

  deactiveAction({ sender }: Sender): void {
    browser.action.setIcon({
      path: browser.runtime.getURL('./icon.png'),
      tabId: sender.tab!.id
    });
  }
}

export default BadgeService;
