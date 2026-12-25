import { flushPromises } from '@vue/test-utils';
import type { VueWrapper } from '@vue/test-utils';
import moment from 'moment';
import { reactive } from 'vue';
import { VTextField } from 'vuetify/components';
import type { Mock } from 'vite-plus/test';
import browser from '../doubles/browser';
import type { StoredSettings } from '@/modules/GlobalSettings';
import type { HistoryEntry } from '@/modules/HistoryItem';
import { shallowMountOption } from '../helpers/mountOptionComponent';
import History from '@/options_page/components/History.vue';

const mockRepo = {
  getItems: vi.fn(),
  searchItems: vi.fn()
};

vi.mock('@/modules/Db/Db', () => ({
  __esModule: true,
  default: { getDb: () => ({ historyRepo: () => mockRepo }) }
}));

const item = (id: number, overrides?: Partial<HistoryEntry>) => ({
  id,
  uid: `illust:${id}`,
  title: `Work ${id}`,
  url: `https://www.pixiv.net/artworks/${id}`,
  cover: `${id}.jpg`,
  type: 'pixiv_illust',
  r: false,
  visited_at: 1700000000,
  ...overrides
});

// Serves `pages` one call at a time, then empty pages.
const servePages = (fn: Mock, ...pages: object[][]) => fn.mockImplementation(async () => pages.shift() || []);

// Unmounted after each test: a live History keeps a window scroll listener
// that would otherwise page the shared mockRepo in later tests.
let mounted: VueWrapper[] = [];

const mountHistory = (browserItems: StoredSettings = {}, locale = 'en', i18n = { locale }) => {
  const wrapper = shallowMountOption(History, {
    browserItems: { enableSaveVisitHistory: true, ...browserItems },
    mocks: { $i18n: i18n },
    global: { stubs: { 'recycle-scroller': false, 'cacheable-image': false } }
  });

  mounted.push(wrapper);

  return wrapper;
};

const titles = (wrapper: VueWrapper) => wrapper.findAll('.history-item__info-entity--blod').map(e => e.text());
const dialogButton = (wrapper: VueWrapper, label: string) =>
  wrapper
    .find('v-dialog-stub')
    .findAll('v-btn-stub')
    .find(b => b.text() === label);
const scroll = () => window.dispatchEvent(new Event('scroll'));

describe('History', () => {
  afterEach(() => {
    mounted.forEach(wrapper => wrapper.unmount());
    mounted = [];
    vi.useRealTimers();
    vi.restoreAllMocks();
    mockRepo.getItems.mockReset();
    mockRepo.searchItems.mockReset();
  });

  test('loads the first page on creation', async () => {
    servePages(mockRepo.getItems, [item(1), item(2)]);

    const wrapper = mountHistory();
    await flushPromises();

    expect(mockRepo.getItems).toHaveBeenCalledWith({ page: 1 });
    expect(titles(wrapper)).toEqual(['Work 1', 'Work 2']);
    expect(wrapper.find('.history__status-notice').exists()).toBe(false);
  });

  // A label would show over the placeholder in Vuetify 4.
  test('the search field shows only the search placeholder', async () => {
    servePages(mockRepo.getItems);

    const search = mountHistory().findComponent(VTextField);

    expect(search.props('placeholder')).toBe('_search_history.message');
    expect(search.props('label')).toBeUndefined();
  });

  test('says so when there is no history, and warns when saving is off', async () => {
    servePages(mockRepo.getItems);

    const wrapper = mountHistory({ enableSaveVisitHistory: false });
    await flushPromises();

    expect(wrapper.find('.history__status-notice').text()).toBe('_there_is_no_any_history.message');
    expect(wrapper.text()).toContain('_save_visit_history_has_been_disabled.message');
  });

  test('scrolling near the bottom loads the next page until one comes back empty', async () => {
    servePages(mockRepo.getItems, [item(1)], [item(2)]);

    const wrapper = mountHistory();
    await flushPromises();

    for (let i = 0; i < 3; i++) {
      scroll();
      await flushPromises();
    }

    expect(mockRepo.getItems.mock.calls.map(([args]) => args.page)).toEqual([1, 2, 3]);
    expect(titles(wrapper)).toEqual(['Work 1', 'Work 2']);
    expect(wrapper.vm.allLoaded).toBe(true);
  });

  test('stops listening for scroll once unmounted', async () => {
    servePages(mockRepo.getItems, [item(1)]);

    const wrapper = mountHistory();
    await flushPromises();
    wrapper.unmount();
    mounted = [];

    scroll();
    await flushPromises();

    expect(mockRepo.getItems).toHaveBeenCalledTimes(1);
  });

  test('scrolling far from the bottom loads nothing', async () => {
    servePages(mockRepo.getItems, [item(1)], [item(2)]);
    vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(10000);

    mountHistory();
    await flushPromises();
    scroll();
    await flushPromises();

    expect(mockRepo.getItems).toHaveBeenCalledTimes(1);
  });

  test('a scroll while a page is still loading does not fetch it twice', async () => {
    servePages(mockRepo.getItems, [item(1)], [item(2)]);

    const wrapper = mountHistory();
    await flushPromises();
    scroll();
    scroll();
    await flushPromises();

    expect(mockRepo.getItems.mock.calls.map(([args]) => args.page)).toEqual([1, 2]);
    expect(titles(wrapper)).toEqual(['Work 1', 'Work 2']);
  });

  test('scrolling during a search pages the search, not the full history', async () => {
    vi.useFakeTimers();
    servePages(mockRepo.getItems, [item(1)]);
    servePages(mockRepo.searchItems, [item(2)], [item(3)]);

    const wrapper = mountHistory();
    await flushPromises();
    await wrapper.setData({ searchQuery: 'Work' });
    vi.advanceTimersByTime(600);
    await flushPromises();

    scroll();
    await flushPromises();

    expect(mockRepo.searchItems.mock.calls).toEqual([[{ page: 1, query: 'Work' }], [{ page: 2, query: 'Work' }]]);
    expect(mockRepo.getItems).toHaveBeenCalledTimes(1);
    expect(titles(wrapper)).toEqual(['Work 2', 'Work 3']);
  });

  test('a search query reloads from page 1 after a 600ms pause; clearing it lists everything again', async () => {
    vi.useFakeTimers();
    servePages(mockRepo.getItems, [item(1)], [item(1), item(2)]);
    servePages(mockRepo.searchItems, [item(2)]);

    const wrapper = mountHistory();
    await flushPromises();

    await wrapper.setData({ searchQuery: 'Wo' });
    await wrapper.setData({ searchQuery: 'Work 2' });
    vi.advanceTimersByTime(599);
    expect(mockRepo.searchItems).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    await flushPromises();

    expect(mockRepo.searchItems.mock.calls).toEqual([[{ page: 1, query: 'Work 2' }]]);
    expect(titles(wrapper)).toEqual(['Work 2']);

    await wrapper.setData({ searchQuery: '  ' });
    vi.advanceTimersByTime(600);
    await flushPromises();

    expect(mockRepo.getItems).toHaveBeenLastCalledWith({ page: 1 });
    expect(titles(wrapper)).toEqual(['Work 1', 'Work 2']);
  });

  test('a search typed while a page is loading runs at once and drops that stale page', async () => {
    vi.useFakeTimers();
    let resolveLoad!: (items: object[]) => void;
    mockRepo.getItems.mockReturnValueOnce(
      new Promise(resolve => {
        resolveLoad = resolve;
      })
    );
    servePages(mockRepo.searchItems, [item(2)]);

    const wrapper = mountHistory();
    await wrapper.setData({ searchQuery: 'Work 2' });
    vi.advanceTimersByTime(600);
    await flushPromises();

    expect(mockRepo.searchItems.mock.calls).toEqual([[{ page: 1, query: 'Work 2' }]]);

    resolveLoad([item(1)]);
    await flushPromises();

    expect(titles(wrapper)).toEqual(['Work 2']);
    expect(wrapper.vm.page).toBe(2);
    expect(wrapper.vm.loading).toBe(false);
  });

  test('confirming a delete after the list was reset leaves the new list alone', async () => {
    vi.useFakeTimers();
    servePages(mockRepo.getItems, [item(1)]);
    servePages(mockRepo.searchItems, [item(2), item(3)]);

    const wrapper = mountHistory();
    await flushPromises();
    await wrapper.find('.history-item__actions-btn').trigger('click');

    await wrapper.setData({ searchQuery: 'Work' });
    vi.advanceTimersByTime(600);
    await flushPromises();

    await dialogButton(wrapper, '_delete.message')!.trigger('click');
    await flushPromises();

    expect(titles(wrapper)).toEqual(['Work 2', 'Work 3']);
    expect(browser.runtime.sendMessage).toHaveBeenCalledWith({
      to: 'ws',
      action: 'history:deleteItem',
      args: { uid: 'illust:1' }
    });
  });

  test('deleting asks first, then drops the item and tells the background', async () => {
    servePages(mockRepo.getItems, [item(1), item(2), item(3)]);

    const wrapper = mountHistory();
    await flushPromises();

    await wrapper.findAll('.history-item__actions-btn')[1].trigger('click');
    expect(wrapper.vm.confirmDialog).toBe(true);

    await dialogButton(wrapper, '_delete.message')!.trigger('click');
    await flushPromises();

    expect(titles(wrapper)).toEqual(['Work 1', 'Work 3']);
    expect(browser.runtime.sendMessage).toHaveBeenCalledWith({
      to: 'ws',
      action: 'history:deleteItem',
      args: { uid: 'illust:2' }
    });
  });

  test('keeping the item closes the prompt without deleting', async () => {
    servePages(mockRepo.getItems, [item(1)]);

    const wrapper = mountHistory();
    await flushPromises();

    await wrapper.find('.history-item__actions-btn').trigger('click');
    await dialogButton(wrapper, '_keep.message')!.trigger('click');

    expect(wrapper.vm.confirmDialog).toBe(false);
    expect(titles(wrapper)).toEqual(['Work 1']);
    expect(browser.runtime.sendMessage).not.toHaveBeenCalled();
  });

  test('R-18 covers are blurred until the eye toggle is clicked', async () => {
    servePages(mockRepo.getItems, [item(1, { r: true }), item(2)]);

    const wrapper = mountHistory();
    await flushPromises();
    const blurred = () => wrapper.findAll('.history-item__thumb-body--blur').length;

    expect(blurred()).toBe(1);

    await wrapper.find('.history__header-action v-btn-stub').trigger('click');

    expect(blurred()).toBe(0);
  });

  test('the eye toggle is saved, and the next visit opens with it', async () => {
    servePages(mockRepo.getItems, [item(1, { r: true })], [item(1, { r: true })]);

    const first = mountHistory();
    await flushPromises();
    await first.find('.history__header-action v-btn-stub').trigger('click');

    expect(browser.storage.local.items.historyDisableBlurOnR).toBe(true);

    first.unmount();
    mounted = [];

    const second = mountHistory({ ...browser.storage.local.items });
    await flushPromises();

    expect(second.findAll('.history-item__thumb-body--blur')).toHaveLength(0);

    await second.find('.history__header-action v-btn-stub').trigger('click');

    expect(browser.storage.local.items.historyDisableBlurOnR).toBe(false);
    expect(second.findAll('.history-item__thumb-body--blur')).toHaveLength(1);
  });

  test('each thumbnail shows its cover, and an entry without one shows none', async () => {
    servePages(mockRepo.getItems, [item(1), item(2, { cover: undefined })]);

    const wrapper = mountHistory();
    await flushPromises();
    const covers = wrapper
      .findAll<HTMLElement>('.cacheable-image-bg')
      .map(cover => cover.element.style.backgroundImage);

    expect(covers[0]).toBe('url("1.jpg")');
    // A missing cover passed on as it is fails here too: the prop is required, and a Vue warning fails the test.
    expect(covers[1]).toBe('url("")');
  });

  test('clicking a cover opens the work in a new tab', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    servePages(mockRepo.getItems, [item(1)]);

    const wrapper = mountHistory();
    await flushPromises();
    await wrapper.find('.history-item__thumb').trigger('click');

    expect(open).toHaveBeenCalledWith('https://www.pixiv.net/artworks/1', '_blank');
  });

  test.each([
    [1, { width: 100, height: 80 }],
    [2, { width: 137, height: 110 }],
    [3, { width: 187, height: 150 }],
    [undefined, { width: 187, height: 150 }]
  ])('cover size setting %s gives a %o thumbnail in a row 10px taller', async (workCoverSize, size) => {
    servePages(mockRepo.getItems, [item(1)]);

    const wrapper = mountHistory({ workCoverSize });
    await flushPromises();

    expect(wrapper.find<HTMLElement>('.history-item__thumb').element.style).toMatchObject({
      width: `${size.width}px`,
      height: `${size.height}px`
    });
    expect(wrapper.find('.scroller').attributes('item-size')).toBe(String(size.height + 10));
  });

  test('labels each work type and downloaded items when asked to', async () => {
    servePages(mockRepo.getItems, [item(1, { downloaded_at: 1 }), item(2, { type: 'mystery' })]);

    const wrapper = mountHistory({ displayWorkTypeLabel: true });
    await flushPromises();

    expect(wrapper.findAll('.history-item__info-tag').map(t => t.text())).toEqual([
      'Pixiv Illust',
      '_downloaded.message',
      'uncatelogued'
    ]);
  });

  test.each([
    ['en', 'h:mmA'],
    ['zh_CN', 'A h:mm']
  ])('visit times use the %s time format', async (locale, format) => {
    servePages(mockRepo.getItems, [item(1)]);

    const wrapper = mountHistory({}, locale);
    await flushPromises();

    expect(wrapper.findAll('.history-item__info-entity--sub')[1].text()).toBe(moment.unix(1700000000).format(format));
  });

  test('visit times follow a language change while the page is open', async () => {
    servePages(mockRepo.getItems, [item(1)]);
    const i18n = reactive({ locale: 'en' });

    const wrapper = mountHistory({}, undefined, i18n);
    await flushPromises();
    i18n.locale = 'zh_CN';
    await wrapper.vm.$nextTick();

    expect(wrapper.findAll('.history-item__info-entity--sub')[1].text()).toBe(moment.unix(1700000000).format('A h:mm'));
  });
});
