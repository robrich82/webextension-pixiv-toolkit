/**
 * Two related MultiplePagesDownloadTask bugs, both covered here:
 *
 * 1. The shipped `fanboxPostRenameRule` default is `{id}_{title}/{pageNum}` -
 *    a `{pageNum}` path segment meant for the per-page "work folder" branch.
 *    Reusing that same rule to name the *whole* zipped post (which has no
 *    single page number) used to leave `{pageNum}` unresolved and, because
 *    the rule contains a `/`, split into a bogus `id_title/{pageNum}.zip`
 *    subfolder - exactly what a default-settings Fanbox download produced.
 *    See `formatPostName`.
 *
 * 2. A post whose sole page is already an archive - e.g. an artist-uploaded
 *    .zip attachment - shouldn't be re-zipped into an outer wrapper, nor
 *    dropped into a per-post work folder alongside a page-numbered copy. It
 *    should just be saved as `<post name>.<ext>` directly. See
 *    `isSingleArchivePage`.
 *
 * 3. Some zip attachment responses come back with no Content-Type header at
 *    all, so `mimeType` is null. `isSingleArchivePage` used to call
 *    `MimeType.getExtenstion(null)` unguarded, throwing before any save was
 *    attempted, so nothing was saved. See `resolveExtension`.
 */
import browser from './doubles/browser';
import { answerSaves } from './helpers/downloadFileBackground';
import MultipleDownloadTask from '../src/options_page/modules/DownloadTasks/MultiplePagesDownloadTask';
import type { PageArgs } from '../src/options_page/modules/DownloadTasks/MultiplePagesDownloadTask';
import type { StoredSettings } from '@/modules/GlobalSettings';
import type { ItemFinishData } from '@/modules/Net/Downloader';

const buildContext = () => ({
  id: '12148167',
  title: 'いろいろなえっち絵',
  totalPages: 1
});

/** Ends a page as the Downloader does, with only what the task reads. */
const finishItem = (task: MultipleDownloadTask, item: Pick<ItemFinishData, 'blob' | 'mimeType'> & { args: PageArgs }) =>
  task.onItemFinish(item as ItemFinishData);

const buildTask = (pages: string[], settingsOverrides: StoredSettings = {}) => {
  window.$app = {
    settings: Object.assign(
      {
        downloadSaveMode: 0,
        globalZipMultipleImages: 1,
        downloadTasksWhenDownloadingImages: 1,
        downloadRelativeLocation: '',
        enableDownloadMetadata: false,
        dontCreateWorkFolder: 0,
        combinWRRuleAndIRRuleWhenDontCreateWorkFolder: 0
      },
      settingsOverrides
    )
  };

  return new MultipleDownloadTask({
    id: 'fanbox_post:12148167',
    url: 'https://example.fanbox.cc/posts/12148167',
    pages,
    selectedIndexes: [],
    pageNumberStartWithOne: 1,
    pageNumberLength: -1,
    // The real shipped default (src/config/default.ts `fanboxPostRenameRule`).
    renameRule: '{id}_{title}/{pageNum}',
    renameImageRule: 'p{pageNum}',
    context: buildContext()
  });
};

/** The background's answer to every save, see answerSaves(). */
let saves: ReturnType<typeof answerSaves>['saves'];

beforeEach(() => {
  saves = answerSaves().saves;
  vi.stubGlobal(
    'JSZip',
    class FakeJSZip {
      file = vi.fn();

      generateAsync() {
        return Promise.resolve(new Blob(['zip contents']));
      }
    }
  );
});

afterEach(() => {
  delete window.$app;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('a single page that is already a zip is saved directly under the post name, without wrapping or a work folder', async () => {
  const task = buildTask(['https://example.fanbox.cc/files/archive.zip']);
  const blob = new Blob(['already a zip']);

  await finishItem(task, { blob, args: { index: 0 }, mimeType: 'application/zip' });
  await task.onFinish();

  const saveFileCalls = browser.runtime.sendMessage.mock.calls.filter(
    ([message]) => message.action === 'download:saveFile'
  );

  expect(saveFileCalls).toHaveLength(1);
  expect(saveFileCalls[0][0].args.filename).toBe('12148167_いろいろなえっち絵.zip');
  expect(task.isComplete()).toBe(true);
  // The point of isSingleArchivePage: the raw zip is sent as-is, never
  // added to `this.zip` for re-wrapping.
  expect(task.zip.file).not.toHaveBeenCalled();
});

test('a single zip page with no Content-Type header still saves as an archive, by falling back to the URL extension', async () => {
  // Signed CDN URL, as Fanbox actually serves attachment downloads - the
  // query string must be stripped before reading the extension, or the
  // fallback resolves to `zip?X-Amz-Signature=...` instead of `zip`, which
  // would misdetect this as a plain file and re-wrap it in an outer zip.
  const task = buildTask(['https://example.fanbox.cc/files/archive.zip?X-Amz-Signature=abc123']);
  const blob = new Blob(['already a zip']);

  await finishItem(task, { blob, args: { index: 0 }, mimeType: null });
  await task.onFinish();

  const saveFileCalls = browser.runtime.sendMessage.mock.calls.filter(
    ([message]) => message.action === 'download:saveFile'
  );

  expect(saveFileCalls).toHaveLength(1);
  expect(saveFileCalls[0][0].args.filename).toBe('12148167_いろいろなえっち絵.zip');
  expect(task.isComplete()).toBe(true);
  expect(task.zip.file).not.toHaveBeenCalled();
});

test('multiple image pages are still packed into one post-named zip as before', async () => {
  const task = buildTask(['https://example.fanbox.cc/images/1.png', 'https://example.fanbox.cc/images/2.png']);

  await finishItem(task, { blob: new Blob(['a']), args: { index: 0 }, mimeType: 'image/png' });
  await finishItem(task, { blob: new Blob(['b']), args: { index: 1 }, mimeType: 'image/png' });
  await task.onFinish();
  await browser._fake.flush();

  const saveFileCalls = browser.runtime.sendMessage.mock.calls.filter(
    ([message]) => message.action === 'download:saveFile'
  );

  expect(saveFileCalls).toHaveLength(1);
  expect(saveFileCalls[0][0].args.filename).toBe('12148167_いろいろなえっち絵.zip');
  expect(task.isComplete()).toBe(true);
});

test('a single image page (not an archive) still gets zipped as before', async () => {
  const task = buildTask(['https://example.fanbox.cc/images/1.png']);

  await finishItem(task, { blob: new Blob(['a']), args: { index: 0 }, mimeType: 'image/png' });
  await task.onFinish();
  await browser._fake.flush();

  const saveFileCalls = browser.runtime.sendMessage.mock.calls.filter(
    ([message]) => message.action === 'download:saveFile'
  );

  expect(saveFileCalls).toHaveLength(1);
  expect(saveFileCalls[0][0].args.filename).toBe('12148167_いろいろなえっち絵.zip');
  expect(task.isComplete()).toBe(true);
});

test.each([
  ['a page saved to a folder', 'https://example.fanbox.cc/images/1.png', 'image/png', { downloadSaveMode: 1 }],
  ['a single zip page', 'https://example.fanbox.cc/files/archive.zip', 'application/zip', {}]
])('%s keeps its blob url until its download finishes (#296)', async (_, page, mimeType, settings) => {
  vi.spyOn(URL, 'revokeObjectURL');
  const task = buildTask([page], settings);

  await finishItem(task, { blob: new Blob(['a']), args: { index: 0 }, mimeType });
  await browser._fake.flush();

  expect(saves).toHaveLength(1);
  expect(URL.revokeObjectURL).not.toHaveBeenCalledWith(saves[0].url);
  browser._fake.finishDownload(saves[0].downloadId!);
  await browser._fake.flush();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith(saves[0].url);
});

test('formatPostName drops the {pageNum} segment rather than leaving it unresolved', () => {
  const task = buildTask(['https://example.fanbox.cc/images/1.png']);

  // Before the fix this returned "12148167_いろいろなえっち絵/{pageNum}", which
  // - joined with a `.zip` extension - Chrome's downloads API splits into a
  // "12148167_いろいろなえっち絵" folder containing a literal "{pageNum}.zip".
  expect(task.formatPostName()).toBe('12148167_いろいろなえっち絵');
});
