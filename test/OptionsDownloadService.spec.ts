/**
 * The download manager page's DownloadService, reached the way the content
 * script reaches it: `runtime.sendMessage` into DownloadsApplication.onMessage,
 * on an app booted from storage as DownloadsBootstrap boots it. Behind it are
 * the real DownloadManager, adapters and tasks, and a real Dexie database; the
 * background's end of each file transfer is fakeDownloadFileBackground.
 */
import './helpers/fakeIndexedDb';
import browser from './doubles/browser';
import { fakeDownloadFileBackground } from './helpers/downloadFileBackground';
import type { DownloadFileBackground } from './helpers/downloadFileBackground';
import defaultSettings from '@/config/default';
import Application from '@/options_page/DownloadsApplication';
import DownloadsBootstrap from '@/options_page/DownloadsBootstrap';
import DownloadService from '@/options_page/services/DownloadService';
import SettingService from '@/options_page/services/SettingService';
import ServiceProvider from '@/options_page/services/ServiceProvider';
import services from '@/options_page/services';
import { RuntimeError } from '@/errors';
import DownloadManager from '@/options_page/modules/DownloadManager';
import DownloadTaskNotifier from '@/options_page/modules/DownloadTaskNotifier';
import type UgoiraDownloadTask from '@/options_page/modules/DownloadTasks/Pixiv/UgoiraDownloadTask';
import IllustResource from '@/modules/PageResource/Pixiv/IllustResource';
import type { IllustResourceContext } from '@/modules/PageResource/Pixiv/IllustResource';
import type { AddDownloadOptions } from '@/options_page/services/DownloadService';
import Db from '@/modules/Db/Db';
import HistoryRepo from '@/modules/Db/Repository/HistoryRepo';
import BackgroundApplication from '@/background/Application';
import HistoryService from '@/background/services/HistoryService';

let app: Application;
let background: DownloadFileBackground;

const send = (action: string, args?: object) => browser.runtime.sendMessage({ to: 'op', action, args });

/** What App.vue sends for an illustration: the unpacked resource, JSON round-tripped. */
const addDownloadArgs = (id: number, options: AddDownloadOptions = {}) =>
  JSON.parse(
    JSON.stringify({
      unpackedResource: IllustResource.create({
        id: `${id}`,
        title: `Work ${id}`,
        url: `https://www.pixiv.net/artworks/${id}`,
        illustType: IllustResource.ILLUST_TYPE,
        pages: [`https://i.pximg.net/img/${id}_p0.png`],
        totalPages: 1
      } as IllustResourceContext).unpack(),
      options: { selectedIndexes: [], ...options }
    })
  );

/** The same for an ugoira, whose options name the format to convert to. */
const addUgoiraDownloadArgs = (id: number, options: AddDownloadOptions = {}) =>
  JSON.parse(
    JSON.stringify({
      unpackedResource: IllustResource.create({
        id: `${id}`,
        title: `Work ${id}`,
        url: `https://www.pixiv.net/artworks/${id}`,
        illustType: IllustResource.UGOIRA_TYPE,
        illustOriginalSrc: `https://i.pximg.net/img-zip-ugoira/${id}_ugoira1920x1080.zip`,
        illustFrames: [{ file: '000000.jpg', delay: 100 }],
        pages: [] as string[],
        totalPages: 1
      } as IllustResourceContext).unpack(),
      options: { selectedIndexes: [], ...options }
    })
  );

beforeEach(async () => {
  Application.instance = undefined;
  DownloadService.instance = undefined;
  SettingService.instance = undefined;
  DownloadManager.defaultInstance = undefined;
  DownloadTaskNotifier.instance = undefined;
  Db.instance = undefined;
  HistoryRepo.instance = undefined;

  vi.stubGlobal(
    'JSZip',
    class FakeJSZip {
      file() {}

      generateAsync() {
        return Promise.resolve(new Blob(['zip']));
      }
    }
  );

  background = fakeDownloadFileBackground();
  await browser.storage.local.set(structuredClone(defaultSettings));

  app = Application.createApp();
  DownloadsBootstrap.bindEvents(app);
  await app.onBeforeBoot();
  window.$app = app;
});

afterEach(async () => {
  delete window.$app;
  vi.unstubAllGlobals();
  await Db.getDb().database.delete();
});

const manager = () => DownloadManager.getDefault();
const ugoiraTask = (id: string) => manager().getTask(id) as UgoiraDownloadTask;

const storedSetting = async (key: string) => (await browser.storage.local.get(key))[key];

describe('download:addDownload', () => {
  test('hands the task to the manager, which starts it, and counts the download', async () => {
    const added = vi.fn();
    app.getService('download').addListener(DownloadService.TASK_ADDED_EVENT, added);

    await expect(send('download:addDownload', addDownloadArgs(1))).resolves.toEqual({ result: true });
    await browser._fake.flush();

    const task = manager().getTask('pixiv_illust:1');
    expect(task.isDownloading()).toBe(true);
    expect(added).toHaveBeenCalledWith(task);
    expect(background.requests.map(request => request.url)).toEqual(['https://i.pximg.net/img/1_p0.png']);
    expect(await storedSetting('statIllustDownloaded')).toBe(1);
  });

  test.each(['zip', 'gif', 'apng', 'webm'] as const)(
    'an ugoira with convert type %s gets its own task of that type',
    async convertType => {
      const frames = [{ file: '000000.jpg', delay: 100 }];
      const resource = IllustResource.create({
        id: '7',
        title: 'Work 7',
        url: 'https://www.pixiv.net/artworks/7',
        illustType: IllustResource.UGOIRA_TYPE,
        illustOriginalSrc: 'https://i.pximg.net/img-zip-ugoira/img/7_ugoira1920x1080.zip',
        illustFrames: frames
      } as IllustResourceContext);

      await send(
        'download:addDownload',
        JSON.parse(
          JSON.stringify({
            unpackedResource: resource.unpack(),
            options: { selectedIndexes: [], ugoiraConvertType: convertType }
          })
        )
      );

      const task = ugoiraTask(resource.getDownloadTaskId(convertType));
      expect(task.id).toBe(`pixiv_illust:7:${convertType}`);
      expect(task.options).toMatchObject({ convertType, frames });
      expect(task.isZipOnly()).toBe(convertType === 'zip');
    }
  );

  test('a video ugoira task tries the codec its format is set to, as the setting is when it is added', async () => {
    const codec = async (id: number) => {
      await send('download:addDownload', addUgoiraDownloadArgs(id, { ugoiraConvertType: 'mp4' }));

      return ugoiraTask(`pixiv_illust:${id}:mp4`).options.codec;
    };

    expect(await codec(8)).toBe('avc');

    await browser.storage.local.set({ ugoiraMP4Codec: 'vp9' });
    await browser._fake.flush();
    expect(await codec(9)).toBe('vp9');

    // An install from before the setting: the encoder falls back to the container's default.
    await browser.storage.local.remove('ugoiraMP4Codec');
    await browser._fake.flush();
    expect(await codec(10)).toBeUndefined();
  });

  test('a resource already in the manager is refused by name, so the page can offer to redownload', async () => {
    await send('download:addDownload', addDownloadArgs(1));

    await expect(send('download:addDownload', addDownloadArgs(1))).resolves.toEqual({
      result: false,
      errorName: 'DownloadTaskExistsError'
    });
    expect(await storedSetting('statIllustDownloaded')).toBe(1);
  });

  test('redownload replaces a task that has finished', async () => {
    await send('download:addDownload', addDownloadArgs(1));
    const finished = manager().getTask('pixiv_illust:1');
    await browser._fake.flush();
    background.request('https://i.pximg.net/img/1_p0.png').complete();
    await vi.waitFor(() => expect(finished.isComplete()).toBe(true));

    await expect(send('download:addDownload', addDownloadArgs(1, { redownload: true }))).resolves.toEqual({
      result: true
    });

    expect(manager().getTask('pixiv_illust:1')).not.toBe(finished);
    expect(finished.isDelete).toBe(true);
  });

  test('redownload leaves a task that is still downloading alone', async () => {
    await send('download:addDownload', addDownloadArgs(1));
    const running = manager().getTask('pixiv_illust:1');

    await expect(send('download:addDownload', addDownloadArgs(1, { redownload: true }))).resolves.toEqual({
      result: false,
      errorName: 'DownloadTaskExistsError'
    });
    expect(manager().getTask('pixiv_illust:1')).toBe(running);
  });

  // The page adds it again without redownload; nothing went wrong, so nothing is logged.
  test('redownload of a task the manager no longer holds is refused by name, quietly', async () => {
    const error = vi.spyOn(console, 'error');

    await expect(send('download:addDownload', addDownloadArgs(1, { redownload: true }))).resolves.toEqual({
      result: false,
      errorName: 'DownloadTaskNotFoundError'
    });
    expect(error).not.toHaveBeenCalled();
  });

  test('a resource of an unknown kind is refused by name', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    await expect(
      send('download:addDownload', { unpackedResource: { __PACK_NAME__: 'NoSuchResource' } })
    ).resolves.toMatchObject({ result: false, errorName: expect.any(String) });
    expect(console.error).toHaveBeenCalledWith('Could not add the download', expect.any(Error));
  });
});

describe('download:addDownload for an ugoira', () => {
  test('a known format starts a task named after it', async () => {
    await expect(
      send('download:addDownload', addUgoiraDownloadArgs(3, { ugoiraConvertType: 'apng' }))
    ).resolves.toEqual({ result: true });

    const task = ugoiraTask('pixiv_illust:3:apng');
    expect(task.options.convertType).toBe('apng');
  });

  // There is no Custom download any more: a missing or unknown format is refused, not converted some other way.
  test.each<[string, AddDownloadOptions]>([
    ['no format', {}],
    ['an unknown format', { ugoiraConvertType: 'custom' }]
  ])('%s is refused without adding a task, and the page gets the error name', async (_, options) => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    // Not undefined, which App.vue alerted as "Unknown error: undefined" (#461).
    await expect(send('download:addDownload', addUgoiraDownloadArgs(3, options))).resolves.toEqual({
      result: false,
      errorName: 'Error'
    });

    expect(manager().tasks.size).toBe(0);
    expect(error).toHaveBeenCalledWith(
      'Could not add the download',
      expect.objectContaining({ message: `Unknown ugoira convert type: ${options.ugoiraConvertType}` })
    );
  });
});

describe('download history', () => {
  const work = 'https://i.pximg.net/img/1_p0.png';
  const historyItem = () => Db.getDb().historyRepo().getItem({ uid: 'pixiv_illust:1' });

  beforeEach(() => {
    // The background's HistoryService answers history:itemDownload, as it does in the extension.
    BackgroundApplication.instance = undefined;
    HistoryService.instance = undefined;
    const backgroundApp = BackgroundApplication.createApp();
    browser.runtime.onMessage.addListener((message, sender, sendResponse) =>
      backgroundApp.onMessage(message, sender, sendResponse)
    );
    // The real background saves the files, so the fake mustn't answer them too.
    background.leaveSaves(() => true);
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  test('is recorded when the task completes, not when it is queued', async () => {
    const before = Math.floor(Date.now() / 1000);
    await send('download:addDownload', addDownloadArgs(1));
    await browser._fake.flush();
    expect(await historyItem()).toBeUndefined();

    background.request(work).complete();
    await vi.waitFor(() => expect(manager().getTask('pixiv_illust:1').isComplete()).toBe(true));
    await vi.waitFor(async () => expect(await historyItem()).toBeDefined());

    expect(await historyItem()).toMatchObject({
      uid: 'pixiv_illust:1',
      title: 'Work 1',
      url: 'https://www.pixiv.net/artworks/1'
    });
    expect((await historyItem())!.downloaded_at).toBeGreaterThanOrEqual(before);
  });

  test('a task that fails leaves no download history', async () => {
    await send('download:addDownload', addDownloadArgs(1));
    await browser._fake.flush();

    background.request(work).fail('HTTP 404');
    await vi.waitFor(() => expect(manager().getTask('pixiv_illust:1').isFailure()).toBe(true));
    await browser._fake.flush();

    expect(await historyItem()).toBeUndefined();
    expect(browser.runtime.sendMessage).not.toHaveBeenCalledWith(
      expect.objectContaining({ action: 'history:itemDownload' })
    );
  });

  test('a task deleted before it completes leaves no download history', async () => {
    await send('download:addDownload', addDownloadArgs(1));
    await browser._fake.flush();

    // The manager page calls the service directly.
    await app.getService('download').deleteDownload('pixiv_illust:1');
    await browser._fake.flush();

    expect(await historyItem()).toBeUndefined();
  });

  test('a redownload records the work again once it completes', async () => {
    await send('download:addDownload', addDownloadArgs(1));
    await browser._fake.flush();
    background.request(work).complete();
    await vi.waitFor(async () => expect(await historyItem()).toBeDefined());

    await send('download:addDownload', addDownloadArgs(1, { redownload: true }));
    await browser._fake.flush();
    background.request(work).complete();
    await vi.waitFor(() => expect(manager().getTask('pixiv_illust:1').isComplete()).toBe(true));
    await browser._fake.flush();

    expect(
      browser.runtime.sendMessage.mock.calls.filter(([message]) => message.action === 'history:itemDownload')
    ).toHaveLength(2);
  });
});

describe('updateDownloadedStat', () => {
  test.each([
    ['PIXIV_UGOIRA', 'statUgoiraDownloaded'],
    ['PIXIV_ILLUST', 'statIllustDownloaded'],
    ['PIXIV_MANGA', 'statMangaDownloaded'],
    ['PIXIV_NOVEL', 'statNovelDownloaded'],
    ['PIXIV_COMIC_EPISODE', 'statComicEpisodeDownloaded'],
    ['FANBOX_POST', 'statUnkownDownloaded']
  ])('counts a %s download under %s, from 1 when it has no count yet', async (type, key) => {
    const service = app.getService('download');
    await browser.storage.local.set({ [key]: 4 });

    service.updateDownloadedStat({ type });
    await vi.waitFor(async () => expect(await storedSetting(key)).toBe(5));

    await browser.storage.local.remove(key);
    service.updateDownloadedStat({ type });
    await vi.waitFor(async () => expect(await storedSetting(key)).toBe(1));
  });
});

describe('download:download', () => {
  test('saves a url under the filename asked for, without its leading slash, with saveAs as a boolean', async () => {
    const downloadId = await send('download:download', {
      saveAs: 1,
      filename: '/pixiv/1.zip',
      url: 'https://example.test/1.zip'
    });

    expect(browser._fake.lastDownload()).toEqual({
      id: downloadId,
      state: 'in_progress',
      saveAs: true,
      filename: 'pixiv/1.zip',
      url: 'https://example.test/1.zip'
    });
  });

  test('saves raw bytes as a blob typed from the filename', async () => {
    const createObjectURL = vi.spyOn(URL, 'createObjectURL');

    await send('download:download', { filename: 'notes.txt', data: [104, 105] });

    const blob = createObjectURL.mock.calls[0][0] as Blob;
    expect(blob.type).toBe('text/plain');
    expect(await blob.text()).toBe('hi');
    expect(browser._fake.lastDownload()).toMatchObject({
      saveAs: false,
      filename: 'notes.txt',
      url: createObjectURL.mock.results[0].value
    });
    createObjectURL.mockRestore();
  });
});

describe('what the background asks', () => {
  test('download:checkReady is true once the service has its manager', async () => {
    await expect(send('download:checkReady')).resolves.toBe(true);
  });

  test('download:checkIfDownloadManagerOpened reports whether this tab is the active manager, and where it is', async () => {
    browser._fake.setCurrentTab({ id: 5, windowId: 2 });
    window.__CURRENT_ACTIVE_DM__ = true;

    try {
      await expect(send('download:checkIfDownloadManagerOpened')).resolves.toEqual({
        result: true,
        data: { tabId: 5, windowId: 2 }
      });
    } finally {
      delete window.__CURRENT_ACTIVE_DM__;
    }
  });
});

describe('routing', () => {
  test("answers `to: 'op'` and a message with no `to`, and leaves `to: 'ws'` to the background", async () => {
    const forBackground = vi.fn();
    const answers: unknown[] = [];
    const answered = new Promise<void>(resolve => {
      const answer = (value: unknown) => answers.push(value) === 2 && resolve();
      // The background's message goes first, so a stray answer to it would land before the routed ones.
      expect(app.onMessage({ to: 'ws', action: 'download:checkReady' }, {}, forBackground)).toBeUndefined();
      expect(app.onMessage({ to: 'op', action: 'download:checkReady' }, {}, answer)).toBe(true);
      expect(app.onMessage({ action: 'download:checkReady' }, {}, answer)).toBe(true);
    });

    await answered;
    expect(answers).toEqual([true, true]);
    expect(forBackground).not.toHaveBeenCalled();
  });

  test('answers undefined for an unknown service, an unknown method or a method that throws', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(app.getService('download'), 'checkReady').mockImplementation(() => {
      throw new Error('broken');
    });

    try {
      for (const action of ['nope:x', 'download:nope', 'download:checkReady']) {
        expect(await send(action)).toBeUndefined();
        expect(consoleError).toHaveBeenLastCalledWith(expect.stringContaining(`"${action}"`), expect.any(Error));
      }
      expect(consoleError).toHaveBeenCalledTimes(3);
    } finally {
      vi.restoreAllMocks();
    }
  });

  test('leaves a message with no action unanswered', () => {
    const answer = vi.fn();

    expect(app.onMessage({ to: 'op' }, {}, answer)).toBeUndefined();
    expect(answer).not.toHaveBeenCalled();
  });
});

describe('service lookup', () => {
  test.each(Object.keys(services) as (keyof typeof services)[])(
    '%s is one instance, whichever case its name is asked for in',
    className => {
      const name = className.replace(/Service$/, '');
      const lower = name.charAt(0).toLowerCase() + name.substring(1);

      const service = app.getService(lower);

      expect(app.getService(name)).toBe(service);
      expect(services[className].getService()).toBe(service);
    }
  );

  test('throws a RuntimeError for a service that does not exist', () => {
    expect(() => ServiceProvider.createService('nope', app)).toThrow(RuntimeError);
  });
});

// DownloadManager.vue calls these on the service directly, with a bare id.
describe('what the manager page calls', () => {
  test('lists the tasks, flushes what changed, and pauses, stops and deletes a task by id', async () => {
    const service = app.getService('download');
    await send('download:addDownload', addDownloadArgs(1));
    await send('download:addDownload', addDownloadArgs(2));
    await browser._fake.flush();

    expect(service.getAvaliableDownloads().map(json => json.id)).toEqual(['pixiv_illust:1', 'pixiv_illust:2']);
    expect(service.flushChangedTasks().map(json => json.id)).toEqual(['pixiv_illust:1', 'pixiv_illust:2']);
    expect(service.flushChangedTasks()).toEqual([]);

    await service.pauseDownload('pixiv_illust:1');
    expect(manager().getTask('pixiv_illust:1').isPaused()).toBe(true);

    await service.stopDownload('pixiv_illust:2');
    await browser._fake.flush();
    expect(background.aborted).toEqual(['https://i.pximg.net/img/1_p0.png', 'https://i.pximg.net/img/2_p0.png']);

    await service.deleteDownload('pixiv_illust:2');
    expect(service.getAvaliableDownloads().map(json => json.id)).toEqual(['pixiv_illust:1']);
  });

  test('showInFolder reveals the saved file', () => {
    app.getService('download').showInFolder(7);

    expect(browser.downloads.show).toHaveBeenCalledWith(7);
  });
});
