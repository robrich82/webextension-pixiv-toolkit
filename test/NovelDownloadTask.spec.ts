/**
 * NovelDownloadTask builds the book in the page and saves it through the
 * background's `download:saveFile`.
 */
import browser from './doubles/browser';
import NovelDownloadTask from '@/options_page/modules/DownloadTasks/Pixiv/NovelDownloadTask';
import type { NovelResourceContext } from '@/modules/PageResource/Pixiv/NovelResource';
import type { NovelDownloadTaskOptions } from '@/options_page/modules/DownloadTasks/Pixiv/NovelDownloadTask';

let saved: { url: string; filename: string; blob: Blob }[];
let saveResponse: (args: { url: string; filename: string }) => unknown;

const createTask = (options: Partial<NovelDownloadTaskOptions> = {}) =>
  NovelDownloadTask.create({
    id: 'pixiv:illust:555',
    url: 'https://www.pixiv.net/novel/show.php?id=555',
    renameRule: '{id}_{title}',
    includeDescription: false,
    context: {
      id: '555',
      title: 'A Novel',
      userName: 'Author',
      url: 'https://www.pixiv.net/novel/show.php?id=555',
      coverUrl: 'https://i.pximg.net/c/cover.jpg',
      description: 'About<br />it',
      sections: ['First<br />page ', 'Second page']
    } as NovelResourceContext,
    ...options
  });

const events = (task: NovelDownloadTask) => {
  const fired: [string, number][] = [];

  for (const name of ['start', 'complete', 'failure'] as const) {
    task.addListener(name, () => fired.push([name, task.state]));
  }

  return fired;
};

beforeEach(() => {
  window.$app = { settings: { downloadRelativeLocation: 'novels' } };
  saved = [];
  saveResponse = args => browser.downloads.download(args);
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'debug').mockImplementation(() => {});

  // Read each saved blob while its object url is still alive.
  const createObjectURL = URL.createObjectURL;
  const blobs = new Map<string, Blob>();
  vi.spyOn(URL, 'createObjectURL').mockImplementation(blob => {
    const url = createObjectURL(blob);
    blobs.set(url, blob as Blob);
    return url;
  });
  vi.spyOn(URL, 'revokeObjectURL');
  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.to === 'ws' && message.action === 'download:saveFile') {
      const { url, filename } = message.args;
      saved.push({ url, filename, blob: blobs.get(url)! });
      Promise.resolve(saveResponse(message.args)).then(sendResponse);
      return true;
    }
  });
});

afterEach(() => {
  delete window.$app;
  vi.restoreAllMocks();
});

test('saves the novel as text, one part per paragraph block, under the rename rule', async () => {
  const task = createTask();
  const fired = events(task);

  await task.start();

  expect(saved.map(file => file.filename)).toEqual(['novels/555_A Novel.txt']);
  expect(await saved[0].blob.text()).toBe(
    ['https://www.pixiv.net/novel/show.php?id=555', 'Author', 'A Novel', 'First\r\npage', 'Second page'].join(
      '\r\n\r\n'
    )
  );
  expect(saved[0].blob.type).toBe('text/plain');
  expect(fired).toEqual([
    ['start', task.DOWNLOADING_STATE],
    ['complete', task.COMPLETE_STATE]
  ]);
  expect(task.toJson()).toMatchObject({ type: 'PIXIV_NOVEL', state: task.COMPLETE_STATE, progress: 1, downloadId: 1 });
  expect(URL.revokeObjectURL).not.toHaveBeenCalledWith(saved[0].url);
  browser._fake.finishDownload(1);
  await browser._fake.flush();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith(saved[0].url);
});

test('puts the description after the title when asked to', async () => {
  const task = createTask({ includeDescription: true });

  await task.start();

  expect((await saved[0].blob.text()).split('\r\n\r\n')[3]).toBe('About\r\nit');
});

test('falls back to id_title when the rename rule is empty', async () => {
  const task = createTask({ renameRule: '' });

  await task.start();

  expect(saved.map(file => file.filename)).toEqual(['novels/555_A Novel.txt']);
});

test('sanitises the id_title fallback, so a "/" in the title is not a folder', async () => {
  const task = createTask({ renameRule: '' });
  task.context.title = task.title = 'A/B: C?';

  await task.start();

  expect(saved.map(file => file.filename)).toEqual(['novels/555_A_B_ C_.txt']);
});

test('a save the background could not make fails the task', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  // Application.onMessage answers a failed handler with undefined.
  saveResponse = () => undefined;
  const task = createTask();
  const fired = events(task);

  await task.start();

  expect(task.isFailure()).toBe(true);
  expect(task.lastError).toEqual(new Error('Could not save "novels/555_A Novel.txt"'));
  expect(fired).toEqual([
    ['start', task.DOWNLOADING_STATE],
    ['failure', task.FAILURE_STATE]
  ]);
  expect(console.error).toHaveBeenCalledWith('Could not save novel pixiv:illust:555', task.lastError);
  expect(URL.revokeObjectURL).toHaveBeenCalledWith(saved[0].url);
});

test('start while the book is being saved does not save it twice', async () => {
  const task = createTask();

  await Promise.all([task.start(), task.start()]);
  await task.start();

  expect(saved).toHaveLength(1);
  expect(task.isComplete()).toBe(true);
});

test('pause and stop leave a running book alone', async () => {
  const task = createTask();
  const running = task.start();

  task.pause();
  task.stop();
  await running;

  expect(task.isComplete()).toBe(true);
  expect(saved).toHaveLength(1);
});
