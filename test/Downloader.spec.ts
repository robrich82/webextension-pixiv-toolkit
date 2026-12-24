// @vitest-environment jsdom
/**
 * Downloader against the real background end of its `DownloadFile` ports:
 * Application.onConnect → DownloadFileService → Download. The only stand-in is
 * the network under `fetch` (installFileServer). jsdom, because the background
 * reads each finished file with FileReader.
 */
import browser from './doubles/browser';
import type { FakePort } from './doubles/browser';
import { installFileServer } from './helpers/fileServer';
import Application from '@/background/Application';
import DownloadFileService from '@/background/services/DownloadFileService';
import Downloader, { type DownloaderEvents, type DownloaderOptions } from '@/modules/Net/Downloader';

type EventName = keyof DownloaderEvents;

type LoggedEvent = { [Name in EventName]: [name: Name, ...args: DownloaderEvents[Name]] }[EventName];

/** What an event passes its listeners: at most one argument. */
type Payload<Name extends EventName> = DownloaderEvents[Name] extends [infer First] ? First : undefined;

/** What createDownloader() queues each file with. */
interface FileArgs {
  n: number;
}

let server: ReturnType<typeof installFileServer>;
let downloader: Downloader;
let events: LoggedEvent[];

const file = (n: number) => `https://i.pximg.net/img/${n}.png`;

const createDownloader = (ns: number[], options: DownloaderOptions = {}) => {
  downloader = new Downloader({ processors: 1, ...options });
  ns.forEach(n => downloader.appendFile(file(n), { n }));

  // Per downloader, so a late event from an earlier test can't land in this one's log.
  const log: LoggedEvent[] = (events = []);
  (['start', 'progress', 'item-finish', 'item-error', 'finish', 'failure', 'pause'] as const).forEach(name => {
    downloader.addListener(name, (...args) => log.push([name, ...args] as LoggedEvent));
  });
};

const nextEvent = (name: EventName) => new Promise(resolve => downloader.addListener(name, (...args) => resolve(args)));

const named = <Name extends EventName>(name: Name) =>
  events.filter(([eventName]) => eventName === name).map(([, payload]) => payload as Payload<Name>);

const lastProgress = () => named('progress').pop()!;

/** The `index`th request to reach the network, once it has. */
const nthRequest = (index: number) =>
  vi.waitFor(
    () => {
      expect(server.requests.length).toBeGreaterThan(index);
      return server.requests[index];
    },
    { interval: 1 }
  );

const requestedUrls = () => server.requests.map(request => request.url);

beforeEach(() => {
  Application.instance = undefined;
  DownloadFileService.instance = undefined;
  const app = Application.createApp();
  browser.runtime.onConnect.addListener(port => app.onConnect(port as unknown as chrome.runtime.Port));

  server = installFileServer();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  server.uninstall();
  vi.restoreAllMocks();
});

test('downloads its files one at a time, handing each over with its args and type, then finishes', async () => {
  createDownloader([1, 2]);
  const finished = nextEvent('finish');

  downloader.download();
  const first = await nthRequest(0);
  await browser._fake.flush();
  expect(requestedUrls()).toEqual([file(1)]);

  first.respond('one', { type: 'image/png' });
  (await nthRequest(1)).respond('two', { type: 'image/jpeg' });
  await finished;

  const items = named('item-finish');
  expect(await Promise.all(items.map(item => item.blob!.text()))).toEqual(['one', 'two']);
  expect(items.map(item => [item.args, item.mimeType])).toEqual([
    [{ n: 1 }, 'image/png'],
    [{ n: 2 }, 'image/jpeg']
  ]);
  expect(requestedUrls()).toEqual([file(1), file(2)]);
  expect(named('failure')).toHaveLength(0);
});

test('reports progress across all files as each body arrives, counting a body of unknown length once it ends', async () => {
  createDownloader([1, 2]);
  const finished = nextEvent('finish');

  downloader.download();
  const first = await nthRequest(0);
  first.respond('abcd', { stall: true });
  await vi.waitFor(() => expect(lastProgress()).toEqual({ progress: 0.25, successCount: 0, failCount: 0 }), {
    interval: 1
  });

  first.finish!();
  (await nthRequest(1)).respond('xyz', { contentLength: false });
  await finished;

  expect(named('progress')).toEqual([
    { progress: 0.25, successCount: 0, failCount: 0 },
    { progress: 0.5, successCount: 0, failCount: 0 },
    { progress: 0.5, successCount: 1, failCount: 0 },
    { progress: 0.5, successCount: 1, failCount: 0 },
    { progress: 0.5, successCount: 1, failCount: 0 },
    { progress: 1, successCount: 2, failCount: 0 }
  ]);
});

test('a file that fails is reported and set aside, the rest still download, and the run ends in failure', async () => {
  createDownloader([1, 2]);
  const failed = nextEvent('failure');

  downloader.download();
  (await nthRequest(0)).fail();
  (await nthRequest(1)).respond('two');
  await failed;

  expect(named('item-error')).toEqual([new Error('Failed to fetch')]);
  expect(named('item-finish').map(item => item.args)).toEqual([{ n: 2 }]);
  expect(named('finish')).toHaveLength(0);
  expect(downloader.failedDownloadFiles.map(downloadFile => downloadFile.file)).toEqual([file(1)]);
});

test('a connection dropped mid-body fails the file rather than pausing it', async () => {
  createDownloader([1]);
  const failed = nextEvent('failure');

  downloader.download();
  const first = await nthRequest(0);
  first.respond('abcd', { stall: true });
  await vi.waitFor(() => expect(lastProgress().progress).toBe(0.5), { interval: 1 });
  first.drop();
  await failed;

  expect(named('item-error')).toEqual([new Error('network error')]);
  expect(named('pause')).toHaveLength(0);
  expect(lastProgress()).toEqual({ progress: 0, successCount: 0, failCount: 1 });
});

test('with no files, downloading finishes at once', () => {
  createDownloader([]);

  downloader.download();

  expect(events.map(([name]) => name)).toEqual(['finish']);
});

test('downloading again retries only the files that failed', async () => {
  createDownloader([1, 2]);
  const failed = nextEvent('failure');
  downloader.download();
  (await nthRequest(0)).fail();
  (await nthRequest(1)).respond('two');
  await failed;

  const finished = nextEvent('finish');
  downloader.download();
  (await nthRequest(2)).respond('one');
  await finished;

  expect(requestedUrls()).toEqual([file(1), file(2), file(1)]);
  expect(lastProgress()).toEqual({ progress: 1, successCount: 2, failCount: 0 });
});

test('an HTTP error status fails the file instead of saving the error page', async () => {
  createDownloader([1]);
  const failed = nextEvent('failure');

  downloader.download();
  (await nthRequest(0)).respond('Forbidden', { status: 403, statusText: 'Forbidden', type: 'text/html' });
  await failed;

  expect(named('item-error')).toEqual([new Error('HTTP 403 Forbidden')]);
  expect(named('item-finish')).toHaveLength(0);
});

test('a file whose afterItemDownload rejects counts as failed', async () => {
  createDownloader([1], { afterItemDownload: () => Promise.reject(new Error('could not decrypt')) });
  const failed = nextEvent('failure');

  downloader.download();
  (await nthRequest(0)).respond('one');
  await failed;

  expect(named('item-error')).toEqual([new Error('could not decrypt')]);
  expect(named('item-finish')).toHaveLength(0);
  expect(downloader.successCount).toBe(0);
});

test('a file whose afterItemDownload throws counts as failed', async () => {
  createDownloader([1], {
    afterItemDownload: () => {
      throw new Error('bad page key');
    }
  });
  const failed = nextEvent('failure');

  downloader.download();
  (await nthRequest(0)).respond('one');
  await failed;

  expect(named('item-error')).toEqual([new Error('bad page key')]);
});

test('a file still in afterItemDownload is in flight: resuming then does not finish without it, even once its port closes', async () => {
  const backgroundPorts: FakePort[] = [];
  browser.runtime.onConnect.addListener(port => backgroundPorts.push(port));
  let decrypted!: (value?: unknown) => void;
  createDownloader([1], {
    afterItemDownload: () =>
      new Promise(resolve => {
        decrypted = resolve;
      })
  });
  downloader.download();
  (await nthRequest(0)).respond('one');
  await vi.waitFor(() => expect(decrypted).toBeDefined(), { interval: 1 });
  backgroundPorts[0].disconnect();
  await browser._fake.flush();

  expect(() => downloader.pause()).not.toThrow();
  downloader.download();
  await browser._fake.flush();
  expect(named('finish')).toHaveLength(0);

  const finished = nextEvent('finish');
  decrypted();
  await finished;

  expect(events.map(([name]) => name).filter(name => name !== 'progress')).toEqual(['start', 'item-finish', 'finish']);
});

test('a file whose port closes before it ends counts as failed; a port closing after its file ended does not', async () => {
  const backgroundPorts: FakePort[] = [];
  browser.runtime.onConnect.addListener(port => backgroundPorts.push(port));
  createDownloader([1, 2]);
  const failed = nextEvent('failure');

  downloader.download();
  (await nthRequest(0)).respond('abcd', { stall: true });
  await vi.waitFor(() => expect(lastProgress().progress).toBe(0.25), { interval: 1 });
  backgroundPorts[0].disconnect();
  (await nthRequest(1)).respond('two');
  await failed;

  backgroundPorts[1].disconnect();
  await browser._fake.flush();

  expect(named('item-error')).toEqual([new Error('The background closed the download')]);
  expect(named('item-finish').map(item => item.args)).toEqual([{ n: 2 }]);
  expect(downloader.downloadFilePorts).toHaveLength(0);
});

test('pausing aborts the file in flight and puts it back; downloading again restarts it', async () => {
  createDownloader([1, 2]);
  downloader.download();
  const first = await nthRequest(0);
  first.respond('abcd', { stall: true });
  await vi.waitFor(() => expect(lastProgress().progress).toBe(0.25), { interval: 1 });

  const paused = nextEvent('pause');
  downloader.pause();
  await paused;

  expect(first.aborted).toBe(true);
  expect(named('item-error')).toHaveLength(0);
  expect(downloader.downloadFiles.map(downloadFile => downloadFile.file)).toEqual([file(1), file(2)]);

  const finished = nextEvent('finish');
  downloader.download();
  (await nthRequest(1)).respond('one');
  (await nthRequest(2)).respond('two');
  await finished;

  expect(requestedUrls()).toEqual([file(1), file(1), file(2)]);
  expect(named('item-finish').map(item => item.args)).toEqual([{ n: 1 }, { n: 2 }]);
});

test('pausing before the server answers is a pause too, not a failed file', async () => {
  createDownloader([1]);
  downloader.download();
  const first = await nthRequest(0);

  const paused = nextEvent('pause');
  downloader.pause();
  await paused;

  expect(first.aborted).toBe(true);
  expect(named('item-error')).toHaveLength(0);
  expect(downloader.failedDownloadFiles).toHaveLength(0);
});

test('downloading again before the abort comes back still downloads the file, instead of finishing empty', async () => {
  createDownloader([1]);
  downloader.download();
  const first = await nthRequest(0);
  first.respond('abcd', { stall: true });
  await vi.waitFor(() => expect(lastProgress().progress).toBe(0.5), { interval: 1 });

  const finished = nextEvent('finish');
  downloader.pause();
  downloader.download();
  expect(named('finish')).toHaveLength(0);

  (await nthRequest(1)).respond('one');
  await finished;

  expect(first.aborted).toBe(true);
  expect(named('item-finish').map(item => item.args)).toEqual([{ n: 1 }]);
  expect(named('pause')).toHaveLength(0);
});

test('with room for several files, all of them download at once', async () => {
  createDownloader([1, 2, 3, 4], { processors: 3 });
  const finished = nextEvent('finish');

  downloader.download();
  const started = await Promise.all([nthRequest(0), nthRequest(1), nthRequest(2)]);
  await browser._fake.flush();

  expect(requestedUrls()).toEqual([file(1), file(2), file(3)]);
  expect(downloader.downloadFilePorts).toHaveLength(3);

  // The fourth takes the first slot that frees up.
  started[1].respond('two');
  (await nthRequest(3)).respond('four');
  started[0].respond('one');
  started[2].respond('three');
  await finished;

  expect(
    named('item-finish')
      .map(item => (item.args as FileArgs).n)
      .sort()
  ).toEqual([1, 2, 3, 4]);
  expect(named('finish')).toHaveLength(1);
});

test.each([0, -1, NaN, undefined, 'x'])(
  'a processors setting of %s still downloads, one file at a time',
  async processors => {
    // What's stored isn't always a number.
    createDownloader([1, 2], { processors: processors as number });
    const finished = nextEvent('finish');

    downloader.download();
    const first = await nthRequest(0);
    await browser._fake.flush();
    expect(requestedUrls()).toEqual([file(1)]);

    first.respond('one');
    (await nthRequest(1)).respond('two');
    await finished;
  }
);

test('with room for several files, one started while an abort is on its way still finishes once, after both', async () => {
  createDownloader([1], { processors: 3 });
  downloader.download();
  const first = await nthRequest(0);
  first.respond('abcd', { stall: true });
  await vi.waitFor(() => expect(lastProgress().progress).toBe(0.5), { interval: 1 });

  // Queued after the first started, so it takes a free slot on the next download().
  downloader.appendFile(file(2), { n: 2 });
  downloader.pause();
  downloader.download();
  const [second, restarted] = await Promise.all([nthRequest(1), nthRequest(2)]);
  expect([second.url, restarted.url]).toEqual([file(2), file(1)]);

  second.respond('two');
  await vi.waitFor(() => expect(named('item-finish')).toHaveLength(1), { interval: 1 });
  expect(named('finish')).toHaveLength(0);

  const finished = nextEvent('finish');
  restarted.respond('one');
  await finished;
  await browser._fake.flush();

  expect(named('item-finish').map(item => item.args)).toEqual([{ n: 2 }, { n: 1 }]);
  expect(named('finish')).toHaveLength(1);
});

test('reset after a pause starts every file over', async () => {
  createDownloader([1, 2]);
  downloader.download();
  (await nthRequest(0)).respond('one');
  const second = await nthRequest(1);
  second.respond('abcd', { stall: true });
  await vi.waitFor(() => expect(lastProgress().progress).toBe(0.75), { interval: 1 });

  const paused = nextEvent('pause');
  downloader.pause();
  await paused;

  downloader.reset();
  const finished = nextEvent('finish');
  downloader.download();
  (await nthRequest(2)).respond('one');
  (await nthRequest(3)).respond('two');
  await finished;

  expect(requestedUrls()).toEqual([file(1), file(2), file(1), file(2)]);
  expect(downloader.files).toHaveLength(2);
  expect(downloader.successCount).toBe(2);
  expect(lastProgress().progress).toBe(1);
});

describe('port lifecycle', () => {
  /** The download manager's ends of every DownloadFile port opened so far. */
  const clientPorts = () => browser.runtime.ports.filter(port => port.name === 'DownloadFile');

  test('a port is closed once its file is saved, failed or aborted', async () => {
    createDownloader([1, 2, 3]);
    downloader.download();
    (await nthRequest(0)).respond('one');
    (await nthRequest(1)).respond('nope', { status: 404 });
    (await nthRequest(2)).respond('abcd', { stall: true });
    await vi.waitFor(() => expect(named('item-error')).toHaveLength(1), { interval: 1 });
    await vi.waitFor(() => expect(lastProgress().progress).toBeCloseTo(0.5), { interval: 1 });
    const paused = nextEvent('pause');
    downloader.pause();
    await paused;
    await browser._fake.flush();

    expect(clientPorts().map(port => port.disconnected)).toEqual([true, true, true]);
  });

  test('closing a port mid-download aborts the background fetch and posts nothing more', async () => {
    createDownloader([1]);
    downloader.download();
    const first = await nthRequest(0);
    first.respond('abcd', { stall: true });
    await vi.waitFor(() => expect(lastProgress().progress).toBe(0.5), { interval: 1 });
    const [port] = clientPorts();
    const posted = port.peer.postedMessages.length;

    // What the browser does to every port when the download manager page closes.
    port.disconnect();
    await vi.waitFor(() => expect(first.aborted).toBe(true), { interval: 1 });
    await browser._fake.flush();

    expect(port.peer.postedMessages).toHaveLength(posted);
  });

  test('a port that closes after its file was saved aborts nothing', async () => {
    createDownloader([1]);
    const finished = nextEvent('finish');
    downloader.download();
    const first = await nthRequest(0);
    first.respond('one');
    await finished;
    await browser._fake.flush();

    expect(clientPorts()[0].disconnected).toBe(true);
    expect(first.aborted).toBe(false);
  });
});

test('a file that ends after pause(), with no abort to answer, still pauses the run, once', async () => {
  let decrypted!: (value?: unknown) => void;
  // Holds only the first file.
  createDownloader([1, 2], {
    afterItemDownload: ({ downloadFile }) =>
      (downloadFile.args as FileArgs).n === 1 &&
      new Promise(resolve => {
        decrypted = resolve;
      })
  });
  downloader.download();
  (await nthRequest(0)).respond('one');
  await vi.waitFor(() => expect(decrypted).toBeDefined(), { interval: 1 });

  // The file's port has already ended, so there is nothing to abort.
  downloader.pause();
  await browser._fake.flush();
  expect(named('pause')).toHaveLength(0);

  const paused = nextEvent('pause');
  decrypted();
  await paused;
  await browser._fake.flush();

  expect(named('pause')).toHaveLength(1);
  expect(named('item-finish').map(item => item.args)).toEqual([{ n: 1 }]);
  expect(requestedUrls()).toEqual([file(1)]);

  const finished = nextEvent('finish');
  downloader.download();
  (await nthRequest(1)).respond('two');
  await finished;
  expect(requestedUrls()).toEqual([file(1), file(2)]);
});

test('a file is in flight until its item-finish handlers settle; one that rejects fails the file', async () => {
  createDownloader([1, 2]);
  let rejectSave!: (reason: Error) => void;
  downloader.addListener(
    'item-finish',
    ({ args }) =>
      (args as FileArgs).n === 1 &&
      new Promise((resolve, reject) => {
        rejectSave = reject;
      })
  );
  const failed = nextEvent('failure');

  downloader.download();
  (await nthRequest(0)).respond('one');
  await vi.waitFor(() => expect(rejectSave).toBeDefined(), { interval: 1 });
  await browser._fake.flush();
  // The handler still holds the only slot.
  expect(requestedUrls()).toEqual([file(1)]);

  rejectSave(new Error('Could not save "1.png"'));
  (await nthRequest(1)).respond('two');
  await failed;

  expect(named('item-error')).toEqual([new Error('Could not save "1.png"')]);
  expect(downloader.successCount).toBe(1);
  expect(downloader.failedDownloadFiles.map(downloadFile => downloadFile.args)).toEqual([{ n: 1 }]);
});
