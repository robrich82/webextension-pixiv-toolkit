/**
 * The background history service, driven the way the options page drives it:
 * `runtime.sendMessage` into `Application.onMessage`, down to a real Dexie
 * database.
 */
import './helpers/fakeIndexedDb';
import browser from './doubles/browser';
import Application from '@/background/Application';
import HistoryService from '@/background/services/HistoryService';
import SettingService from '@/background/services/SettingService';
import Db from '@/modules/Db/Db';
import HistoryRepo from '@/modules/Db/Repository/HistoryRepo';
import type { HistoryEntry } from '@/modules/HistoryItem';

const send = (action: string, args?: object) => browser.runtime.sendMessage({ to: 'ws', action, args });

const entry = (id: number, visited_at: number | undefined, overrides?: Partial<HistoryEntry>) => ({
  uid: `pixiv_illust:${id}`,
  title: `Work ${id}`,
  url: `https://www.pixiv.net/artworks/${id}`,
  cover: '',
  type: 'pixiv_illust',
  r: false,
  visited_at,
  ...overrides
});

const storedUids = async () => (await Db.getDb().historyRepo().getItems({ page: 1, count: 100 })).map(i => i.uid);

describe('HistoryService', () => {
  let app: Application;

  beforeEach(() => {
    Application.instance = undefined;
    HistoryService.instance = undefined;
    SettingService.instance = undefined;
    Db.instance = undefined;
    HistoryRepo.instance = undefined;

    app = Application.createApp();
    browser.runtime.onMessage.addListener((message, sender, sendResponse) =>
      app.onMessage(message, sender, sendResponse)
    );
  });

  afterEach(async () => {
    await Db.getDb().database.delete();
  });

  describe('history:importItems', () => {
    test('stores current and v5 entries and reports what it skipped', async () => {
      const result = await send('history:importItems', {
        items: [
          entry(1, 300),
          { id: '2', title: 'Old', type: 2, r: false, images: { thumb: '' }, viewed_at: 200 },
          { title: 'not an entry' },
          null
        ]
      });

      expect(result).toEqual({ imported: 2, skipped: 2 });
      expect(await storedUids()).toEqual(['pixiv_illust:1', 'pixiv_illust:2']);
    });

    test('keeps NSFW entries even when visits skip them', async () => {
      app.settings.notSaveNSFWWorkInHistory = true;

      await send('history:importItems', { items: [entry(1, 100, { r: true })] });

      expect(await storedUids()).toEqual(['pixiv_illust:1']);
    });

    test('applies the maxHistoryItems setting, even stored as a string', async () => {
      app.settings.maxHistoryItems = '2';

      await send('history:importItems', { items: [entry(1, 100), entry(2, 300), entry(3, 200)] });

      expect(await storedUids()).toEqual(['pixiv_illust:2', 'pixiv_illust:3']);
    });

    test('falls back to 10000 for an unusable maxHistoryItems', async () => {
      app.settings.maxHistoryItems = 'abc';

      await send('history:importItems', { items: [entry(1, 100), entry(2, 200)] });

      expect(Db.getDb().historyRepo().max).toBe(10000);
    });

    test('answers for a message with no items', async () => {
      expect(await send('history:importItems', {})).toEqual({ imported: 0, skipped: 0 });
    });
  });

  test('visits are capped by maxHistoryItems too', async () => {
    app.settings.maxHistoryItems = 1;

    await send('history:itemVisit', entry(1, 100));
    await send('history:itemVisit', entry(2, 200));

    expect(await storedUids()).toEqual(['pixiv_illust:2']);
  });

  describe('visit history', () => {
    test.each([true, undefined])('enableSaveVisitHistory %s records visits', async value => {
      app.settings.enableSaveVisitHistory = value;

      await send('history:itemVisit', entry(1, 100));

      expect(await storedUids()).toEqual(['pixiv_illust:1']);
    });

    test('switched off, records no visits and keeps the ones already recorded', async () => {
      await send('history:itemVisit', entry(1, 100));
      // Set as the options page does (storage.local), so SettingService's onChanged updates app.settings.
      app.getService('setting');
      await browser.storage.local.set({ enableSaveVisitHistory: false });

      await send('history:itemVisit', entry(2, 200));

      expect(await storedUids()).toEqual(['pixiv_illust:1']);
    });

    test('switched off, still records downloads', async () => {
      app.settings.enableSaveVisitHistory = false;

      await send('history:itemDownload', entry(1, undefined, { downloaded_at: 500 }));

      expect(await send('history:checkIfDownloaded', { uid: 'pixiv_illust:1' })).toBe(500);
    });
  });

  describe('download history', () => {
    const download = (id: number, downloaded_at: number) => entry(id, undefined, { downloaded_at });

    // undefined: an install whose storage doesn't have the key yet.
    test.each([1, 2, undefined])('enableSaveDownloadHistory %s records downloads and reports them', async value => {
      app.settings.enableSaveDownloadHistory = value;

      await send('history:itemDownload', download(1, 500));

      expect(await storedUids()).toEqual(['pixiv_illust:1']);
      expect(await send('history:checkIfDownloaded', { uid: 'pixiv_illust:1' })).toBe(500);
    });

    test('Disable records no downloads and reports none already recorded', async () => {
      await send('history:itemDownload', download(1, 500));
      // Set as the options page does (storage.local), so SettingService's onChanged updates app.settings.
      app.getService('setting');
      await browser.storage.local.set({ enableSaveDownloadHistory: 0 });

      await send('history:itemDownload', download(2, 600));

      expect(await storedUids()).toEqual(['pixiv_illust:1']);
      expect(await send('history:checkIfDownloaded', { uid: 'pixiv_illust:1' })).toBe(0);
    });

    test('Disable holds for the message that wakes the background, before its settings load', async () => {
      await browser.storage.local.set({ enableSaveDownloadHistory: 0 });

      const booting = app.onBeforeBoot();
      await send('history:itemDownload', download(1, 500));
      await booting;

      expect(await storedUids()).toEqual([]);
    });

    test('Disable still records visits', async () => {
      app.settings.enableSaveDownloadHistory = 0;

      await send('history:itemVisit', entry(1, 100));

      expect(await storedUids()).toEqual(['pixiv_illust:1']);
    });

    test('a work never downloaded reports 0', async () => {
      expect(await send('history:checkIfDownloaded', { uid: 'pixiv_illust:9' })).toBe(0);
    });
  });

  test('history:clear empties the table', async () => {
    await send('history:importItems', { items: [entry(1, 100), entry(2, 200)] });

    expect(await send('history:clear')).toBe(true);

    expect(await Db.getDb().historyRepo().table.count()).toBe(0);
    // 6.4.7 migrated the v5 backup away; Clear must not write it back.
    expect('historyBackup' in browser.storage.local.items).toBe(false);
  });

  describe('history:deleteItem', () => {
    test('removes that entry', async () => {
      await send('history:importItems', { items: [entry(1, 100), entry(2, 200)] });

      await send('history:deleteItem', { uid: 'pixiv_illust:1' });

      expect(await storedUids()).toEqual(['pixiv_illust:2']);
    });

    test('an unknown uid changes nothing', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      await send('history:importItems', { items: [entry(1, 100)] });

      await send('history:deleteItem', { uid: 'pixiv_illust:9' });

      expect(await storedUids()).toEqual(['pixiv_illust:1']);
      expect(consoleError).not.toHaveBeenCalled();
      consoleError.mockRestore();
    });

    test('a failed delete reaches the caller', async () => {
      await send('history:importItems', { items: [entry(1, 100)] });
      vi.spyOn(Db.getDb().historyRepo(), 'deleteItem').mockRejectedValue(new Error('disk full'));

      await expect(HistoryService.getService().deleteItem({ uid: 'pixiv_illust:1' })).rejects.toThrow('disk full');
    });
  });

  describe('the router', () => {
    test('answers undefined for an unknown service, an unknown method or a method that rejects', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.spyOn(HistoryService.getService(), 'clear').mockRejectedValue(new Error('disk full'));

      try {
        for (const action of ['nope:x', 'history:nope', 'history:clear']) {
          expect(await send(action)).toBeUndefined();
          expect(consoleError).toHaveBeenLastCalledWith(expect.stringContaining(`"${action}"`), expect.any(Error));
        }
        expect(consoleError).toHaveBeenCalledTimes(3);
      } finally {
        vi.restoreAllMocks();
      }
    });

    test('answers a routed message, and leaves the others for the download manager to answer', async () => {
      const forDownloadManager = vi.fn();
      const noAction = vi.fn();
      let routed!: (response?: unknown) => void;
      const answered = new Promise(resolve => (routed = vi.fn(resolve)));

      // The unrouted messages go first, so a stray answer to either would land before the routed one.
      expect(app.onMessage({ to: 'op', action: 'history:clear' }, {}, forDownloadManager)).toBeUndefined();
      expect(app.onMessage({ to: 'ws' }, {}, noAction)).toBeUndefined();
      expect(app.onMessage({ to: 'ws', action: 'history:clear' }, {}, routed)).toBe(true);

      expect(await answered).toBe(true);
      expect(forDownloadManager).not.toHaveBeenCalled();
      expect(noAction).not.toHaveBeenCalled();
    });
  });
});
