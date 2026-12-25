import type { VueWrapper } from '@vue/test-utils';
import type { DownloadTaskJson } from '@/options_page/modules/DownloadTasks/AbstractDownloadTask';
import { shallowMountOption } from '../helpers/mountOptionComponent';
import DownloadManager from '@/options_page/components/DownloadManager.vue';

const mockDownloadService = {
  changed: [] as Partial<DownloadTaskJson>[],
  available: [] as Partial<DownloadTaskJson>[],
  flushChangedTasks: vi.fn(() => mockDownloadService.changed.splice(0)),
  getAvaliableDownloads: vi.fn(() => mockDownloadService.available),
  deleteDownload: vi.fn(),
  showInFolder: vi.fn()
};

vi.mock('@/options_page/DownloadsApplication', () => ({
  app: () => ({ getService: () => mockDownloadService })
}));

// Real task ids are strings such as 'pixiv_illust:123' (each resource's getUid).
const task = (n: number, overrides?: Partial<DownloadTaskJson>) => ({
  id: `task:${n}`,
  title: `Task ${n}`,
  url: 'u',
  progress: 0,
  state: 1,
  type: 'PIXIV_ILLUST',
  ...overrides
});

describe('DownloadManager', () => {
  let wrapper: VueWrapper<any>;

  beforeEach(() => {
    vi.useFakeTimers();
    mockDownloadService.changed = [];
    mockDownloadService.available = [];
    wrapper = shallowMountOption(DownloadManager, {
      global: { stubs: { 'recycle-scroller': false, DownloadTask: false } }
    });
  });

  afterEach(() => {
    if (!wrapper.vm.$.isUnmounted) {
      wrapper.unmount();
    }
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  const poll = async (...tasks: Partial<DownloadTaskJson>[]) => {
    mockDownloadService.changed.push(...tasks);
    vi.advanceTimersByTime(600);
    await wrapper.vm.$nextTick();
  };

  const titles = () => wrapper.findAll('.download-task__title').map(t => t.text());
  const dialogButton = (label: string) =>
    wrapper
      .find('v-dialog-stub')
      .findAll('v-btn-stub')
      .find(b => b.text() === label);

  test('shows the empty notice until tasks arrive', async () => {
    expect(wrapper.find('.dataset-empty-notice').exists()).toBe(true);

    await poll(task(1));

    expect(wrapper.find('.dataset-empty-notice').exists()).toBe(false);
    expect(titles()).toEqual(['Task 1']);
  });

  test('polls every 600ms', () => {
    vi.advanceTimersByTime(599);
    expect(mockDownloadService.flushChangedTasks).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(mockDownloadService.flushChangedTasks).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(600);
    expect(mockDownloadService.flushChangedTasks).toHaveBeenCalledTimes(2);
  });

  test('updates known tasks in place and appends new ones', async () => {
    await poll(task(1), task(2));
    await poll(task(2, { title: 'Task 2 renamed' }), task(3));

    expect(titles()).toEqual(['Task 1', 'Task 2 renamed', 'Task 3']);
  });

  test('a task that fails shows why once the update arrives', async () => {
    await poll(task(1, { state: 2 }));
    await poll(task(1, { state: -1, error: 'HTTP 404' }));

    expect(wrapper.find('.download-task__state').text()).toBe('Failure: HTTP 404');
  });

  test.each([
    [{ type: 'PIXIV_UGOIRA', convertType: 'gif' }, 'Pixiv Ugoira GIF'],
    [{ type: 'PIXIV_UGOIRA', convertType: 'zip' }, 'Pixiv Ugoira ZIP'],
    [{ type: 'PIXIV_UGOIRA', convertType: 'mp4', fallbackCodec: null }, 'Pixiv Ugoira MP4'],
    [{ type: 'PIXIV_UGOIRA', convertType: 'mp4', fallbackCodec: 'vp9' }, 'Pixiv Ugoira MP4 · VP9'],
    [{ type: 'PIXIV_UGOIRA', convertType: 'mkv', fallbackCodec: 'avc' }, 'Pixiv Ugoira MKV · H.264 (AVC)'],
    [{ type: 'PIXIV_ILLUST' }, 'Pixiv Illust'],
    [{ type: 'PIXIV_MANGA' }, 'Pixiv Manga'],
    [{ type: 'PIXIV_NOVEL' }, 'Pixiv Novel'],
    [{ type: 'PIXIV_COMIC_EPISODE' }, 'Pixiv Comic Episode'],
    [{ type: 'FANBOX_POST' }, 'Fanbox Post']
  ])('tags %o as %s', (download, tag) => {
    expect(wrapper.vm.getDownloadTaskTag(download)).toBe(tag);
  });

  test("a task's tag names the codec once a poll brings its fallback", async () => {
    const tag = () => wrapper.find('.download-task__type-tag').text();
    await poll(task(1, { type: 'PIXIV_UGOIRA', convertType: 'mp4', fallbackCodec: null }));
    expect(tag()).toBe('Pixiv Ugoira MP4');

    await poll(task(1, { type: 'PIXIV_UGOIRA', convertType: 'mp4', fallbackCodec: 'vp9' }));

    expect(tag()).toBe('Pixiv Ugoira MP4 · VP9');
  });

  test('rejects an unknown download type', () => {
    expect(() => wrapper.vm.getDownloadTaskTag({ type: 'NOPE' })).toThrow('Invalid download type');
  });

  test('delete asks first, then removes the task from the service and the list', async () => {
    await poll(task(1), task(2), task(3));

    await wrapper.findAll('.download-task__action--delete')[1].trigger('click');
    expect(wrapper.vm.confirmDialog).toBe(true);
    expect(mockDownloadService.deleteDownload).not.toHaveBeenCalled();

    await dialogButton('_delete.message')!.trigger('click');

    expect(mockDownloadService.deleteDownload).toHaveBeenCalledWith('task:2');
    expect(wrapper.vm.confirmDialog).toBe(false);
    expect(titles()).toEqual(['Task 1', 'Task 3']);
  });

  test('cancelling the delete keeps the task', async () => {
    await poll(task(1));

    await wrapper.find('.download-task__action--delete').trigger('click');
    await dialogButton('_cancel.message')!.trigger('click');

    expect(wrapper.vm.confirmDialog).toBe(false);
    expect(mockDownloadService.deleteDownload).not.toHaveBeenCalled();
    expect(titles()).toEqual(['Task 1']);
  });

  test('show in folder is offered only once the browser download exists', async () => {
    await poll(task(1), task(2, { downloadId: 42 }));

    const actions = wrapper.findAll('.download-task__actions');
    expect(actions[0].text()).not.toContain('_show_in_folder');

    await actions[1].find('.download-task__action').trigger('click');

    expect(mockDownloadService.showInFolder).toHaveBeenCalledWith(42);
  });

  const closeTab = () => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event;
  };

  // States: 1 pending, 2 downloading, 3 paused, 99 processing, 4 complete, -1 failure.
  test.each([1, 2, 3, 99])('warns before the tab closes while a task is in state %s', state => {
    mockDownloadService.available = [task(1, { state: 4 }), task(2, { state })];

    expect(closeTab().defaultPrevented).toBe(true);
  });

  test.each([
    ['no tasks', []],
    ['only complete and failed tasks', [task(1, { state: 4 }), task(2, { state: -1 })]]
  ])('closes without a warning with %s', (_, tasks) => {
    mockDownloadService.available = tasks;

    expect(closeTab().defaultPrevented).toBe(false);
    // A returned string is the legacy way to ask, so it must not return one either.
    expect(window.onbeforeunload!(new Event('beforeunload', { cancelable: true }))).toBeUndefined();
  });

  // The list only catches up on the next poll; a task added just before closing still counts.
  test('asks the service, not the polled list, at close time', () => {
    mockDownloadService.available = [task(1, { state: 1 })];

    expect(wrapper.findAll('.download-task__title')).toHaveLength(0);
    expect(closeTab().defaultPrevented).toBe(true);
  });

  test('unmounting stops polling and the close-tab warning', () => {
    vi.advanceTimersByTime(600);
    wrapper.unmount();
    vi.advanceTimersByTime(1200);

    expect(mockDownloadService.flushChangedTasks).toHaveBeenCalledTimes(1);
    expect(window.onbeforeunload).toBeNull();
  });
});
