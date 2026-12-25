import { flushPromises } from '@vue/test-utils';
import type { VueWrapper } from '@vue/test-utils';
import browser from '../doubles/browser';
import { mountOption } from '../helpers/mountOptionComponent';
import PopupApp from '@/popup_page/App.vue';
import manifest from '@/statics/manifest.json';

const FORK = 'https://github.com/robrich82/webextension-pixiv-toolkit';

describe('popup App', () => {
  let wrapper: VueWrapper;

  beforeEach(async () => {
    // The popup asks for the active tab on mount; a non-pixiv one keeps it from connecting.
    browser._fake.addTab({ active: true, currentWindow: true, url: 'https://example.com/' });
    wrapper = mountOption(PopupApp, { browserItems: {} });
    await flushPromises();
  });

  const click = async (label: string) => {
    const link = wrapper.findAll('a').find(a => a.text().includes(label))!;
    await link.trigger('click');
  };

  test('"Star it" opens this fork on GitHub', async () => {
    await click('_star_it');

    expect(browser.tabs.create).toHaveBeenLastCalledWith({ url: FORK });
  });

  test("Report issue opens this fork's issue tracker", async () => {
    await click('_report_issue');

    expect(browser.tabs.create).toHaveBeenLastCalledWith({ url: `${FORK}/issues` });
  });

  test.each([
    [0, 'works'],
    [1, 'work'],
    [2, 'works']
  ])('%i downloaded reads as "%s"', async (downloaded, noun) => {
    const counted = mountOption(PopupApp, {
      browserItems: {
        statIllustDownloaded: downloaded,
        statUgoiraDownloaded: 0,
        statMangaDownloaded: 0,
        statNovelDownloaded: 0
      }
    });
    await flushPromises();

    expect(counted.vm.totalDownloaded).toBe(`<strong>${downloaded}</strong> ${noun}.message`);
  });

  test('counts every kind of download', async () => {
    const counted = mountOption(PopupApp, {
      browserItems: {
        statIllustDownloaded: 1,
        statUgoiraDownloaded: 2,
        statMangaDownloaded: 4,
        statNovelDownloaded: 8,
        statComicEpisodeDownloaded: 16,
        statUnkownDownloaded: 32
      }
    });
    await flushPromises();

    expect(counted.find('.card').text()).toBe('63 works.message');
  });

  test("shows the current work's details, without tags, from a pixiv tab", async () => {
    browser._fake.reset();
    const tab = browser._fake.addTab({
      active: true,
      currentWindow: true,
      url: 'https://www.pixiv.net/artworks/1'
    });
    let answer!: (message: object) => void;
    const port = {
      onMessage: { addListener: (listener: typeof answer) => (answer = listener) },
      postMessage: vi.fn()
    };
    // The fake has no tabs.connect.
    const tabs: typeof browser.tabs & { connect?: () => typeof port } = browser.tabs;
    tabs.connect = vi.fn(() => port);

    try {
      const mounted = mountOption(PopupApp, { browserItems: {} });
      await flushPromises();

      expect(tabs.connect).toHaveBeenCalledWith(tab.id, { name: 'popup' });
      expect(port.postMessage).toHaveBeenCalledWith({ type: 'fetch-info' });
      expect(mounted.find('.work-info').exists()).toBe(false);

      answer({ info: { id: '1', title: '<b>Title</b>', likeCount: 0 } });
      await flushPromises();

      expect(mounted.findAll('.work-info__proerty-value').map(value => value.text())).toEqual(['1', 'Title', '0']);
    } finally {
      delete tabs.connect;
    }
  });

  describe('site access notice', () => {
    const notice = (mounted: VueWrapper) => mounted.find('.host-permissions-notice');

    const mountWithOrigins = async (origins: string[]) => {
      browser._fake.setManifest(manifest);
      browser._fake.state.grantedPermissions.origins = origins;
      const mounted = mountOption(PopupApp, { browserItems: {} });
      await flushPromises();

      return mounted;
    };

    test('Grant asks for the manifest origins, and the notice goes once they are granted', async () => {
      const mounted = await mountWithOrigins([]);

      expect(notice(mounted).text()).toContain('_host_permissions_missing.message');

      await notice(mounted).find('a').trigger('click');
      await flushPromises();

      expect(browser.permissions.request).toHaveBeenCalledWith({ origins: manifest.host_permissions });
      expect(notice(mounted).exists()).toBe(false);
    });

    test('is not shown when every origin is granted', async () => {
      const mounted = await mountWithOrigins(manifest.host_permissions.slice());

      expect(notice(mounted).exists()).toBe(false);
    });
  });
});
